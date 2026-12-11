import { ErrorMessages } from '../config/constants.js'
import prisma from '../lib/prisma.js'
import { parseDateInput, toDateOnlyInstant } from '../utils/date.js'
import { buildLeadsImportTemplateBuffer, parseSpreadsheetRows } from '../utils/spreadsheet.js'
import { registrarResponsavelLead } from './responsavelHistorico.service.js'
import { resolveActiveNichoForLead } from './nichos.service.js'
import { resolveCidadeEstado } from './localidades.service.js'

const ImportRules = {
  upsert: 'upsert',
  create_only: 'create_only',
  update_only: 'update_only',
}

const parseImportRule = (value) => {
  const rule = String(value ?? '').trim()
  if (Object.values(ImportRules).includes(rule)) return rule
  return null
}

const parseStatus = (value) => {
  const normalized = String(value ?? '').trim().toLowerCase()
  if (normalized === 'inativo') return 'Inativo'
  return 'Ativo'
}

const parseDataCadastro = (value) => {
  if (!value) return new Date()
  const iso = parseDateInput(value)
  if (iso) return iso
  const brMatch = String(value).match(/^(\d{2})\/(\d{2})\/(\d{4})$/)
  if (brMatch) {
    return new Date(`${brMatch[3]}-${brMatch[2]}-${brMatch[1]}T00:00:00`)
  }
  return null
}

const buildUsuarioLookup = (usuarios) => {
  const byEmail = new Map()
  const byNome = new Map()

  for (const usuario of usuarios) {
    byEmail.set(usuario.email.toLowerCase(), usuario.id)
    byNome.set(usuario.nome.trim().toLowerCase(), usuario.id)
  }

  return { byEmail, byNome }
}

const resolveUsuarioId = (row, lookup, defaultUsuarioId) => {
  const responsavel = row.responsavel?.trim()
  if (!responsavel) return defaultUsuarioId

  const lower = responsavel.toLowerCase()
  if (lookup.byEmail.has(lower)) return lookup.byEmail.get(lower)
  if (lookup.byNome.has(lower)) return lookup.byNome.get(lower)

  return null
}

const findExistingLead = async (row) => {
  const email = row.email?.trim()
  if (email) {
    const byEmail = await prisma.lead.findFirst({ where: { email } })
    if (byEmail) return byEmail
  }

  const nome = row.nome?.trim()
  const empresa = row.empresa?.trim()
  if (nome && empresa) {
    const byNomeEmpresa = await prisma.lead.findFirst({ where: { nome, empresa } })
    if (byNomeEmpresa) return byNomeEmpresa
  }

  if (nome) {
    return prisma.lead.findFirst({ where: { nome, empresa: null } })
  }

  return null
}

const mapRowToLeadData = async (row, usuarioId) => {
  const nome = row.nome?.trim()
  if (!nome) {
    return { error: 'Nome é obrigatório' }
  }

  const dataCadastro = parseDataCadastro(row.data_cadastro)
  if (!dataCadastro) {
    return { error: 'Data de cadastro inválida' }
  }

  let cidade = row.cidade?.trim() || null
  let estado = row.estado?.trim().toUpperCase() || null
  if (cidade && estado) {
    try {
      const resolved = resolveCidadeEstado(cidade, estado)
      cidade = resolved.cidade
      estado = resolved.estado
    } catch (err) {
      return { error: err.message }
    }
  }

  let nicho = row.nicho?.trim() || null
  let nichoId = null
  if (nicho) {
    try {
      const nichoRecord = await resolveActiveNichoForLead({ nicho })
      nicho = nichoRecord.nome
      nichoId = nichoRecord.id
    } catch (err) {
      return { error: err.message }
    }
  }

  const anosMercado = row.anos_mercado?.trim() ? Number(row.anos_mercado) : null
  const notaRaw = row.avaliacao_google_nota?.trim()
  const avaliacaoGoogleNota = notaRaw ? Number(String(notaRaw).replace(',', '.')) : null
  const horarioTexto = row.horario_funcionamento?.trim() || null
  const horarioNaoEncontrado = horarioTexto?.toLowerCase() === 'não encontrado' || horarioTexto?.toLowerCase() === 'nao encontrado'

  return {
    data: {
      nome,
      email: row.email?.trim() || null,
      telefone: row.telefone?.trim() || null,
      empresa: row.empresa?.trim() || null,
      cidade,
      estado,
      origemMapeamento: row.origem_mapeamento?.trim() || null,
      nicho,
      nichoId,
      googleMapsUrl: row.google_maps_url?.trim() || null,
      anosMercado: Number.isInteger(anosMercado) && anosMercado >= 0 ? anosMercado : null,
      avaliacaoGoogleNota:
        Number.isFinite(avaliacaoGoogleNota) && avaliacaoGoogleNota >= 0 && avaliacaoGoogleNota <= 5
          ? Number(avaliacaoGoogleNota.toFixed(1))
          : null,
      avaliacaoGoogleDestaque: row.avaliacao_google_destaque?.trim() || null,
      horarioFuncionamento: horarioNaoEncontrado ? null : horarioTexto,
      horarioNaoEncontrado,
      observacoes: row.observacoes?.trim() || null,
      status: parseStatus(row.status),
      dataCadastro,
      usuarioId,
    },
    siteInstagram: row.site_instagram?.trim() || null,
  }
}

export const getImportTemplate = async () => {
  return buildLeadsImportTemplateBuffer()
}

export const importLeadsFromFile = async (file, ruleParam) => {
  if (!file?.buffer) {
    const error = new Error(ErrorMessages.importFileRequired)
    error.statusCode = 400
    throw error
  }

  const rule = parseImportRule(ruleParam)
  if (!rule) {
    const error = new Error(ErrorMessages.importRuleInvalid)
    error.statusCode = 400
    throw error
  }

  const { headers, rows } = await parseSpreadsheetRows(file.buffer, file.originalname)

  if (!headers.nome) {
    const error = new Error(ErrorMessages.importColumnNomeRequired)
    error.statusCode = 400
    throw error
  }

  if (rows.length === 0) {
    const error = new Error(ErrorMessages.importSheetEmpty)
    error.statusCode = 400
    throw error
  }

  const usuarios = await prisma.usuario.findMany({ select: { id: true, nome: true, email: true } })
  if (usuarios.length === 0) {
    const error = new Error(ErrorMessages.usuarioNotFound)
    error.statusCode = 400
    throw error
  }

  const usuarioLookup = buildUsuarioLookup(usuarios)
  const defaultUsuarioId = usuarios[0].id

  const summary = {
    created: 0,
    updated: 0,
    duplicated: 0,
    errors: 0,
    details: [],
  }

  for (const { line, data: row } of rows) {
    const usuarioId = resolveUsuarioId(row, usuarioLookup, defaultUsuarioId)
    if (!usuarioId) {
      summary.errors += 1
      summary.details.push({ line, message: 'Responsável não encontrado' })
      continue
    }

    const mapped = await mapRowToLeadData(row, usuarioId)
    if (mapped.error) {
      summary.errors += 1
      summary.details.push({ line, message: mapped.error })
      continue
    }

    try {
      const existing = await findExistingLead(row)

      if (existing) {
        if (rule === ImportRules.create_only) {
          summary.duplicated += 1
          continue
        }
        await prisma.lead.update({ where: { id: existing.id }, data: mapped.data })
        summary.updated += 1
        continue
      }

      if (rule === ImportRules.update_only) {
        summary.errors += 1
        summary.details.push({ line, message: 'Lead não encontrado para atualização' })
        continue
      }

      const etapaInicial = await prisma.etapaFunil.findFirst({ orderBy: { ordem: 'asc' } })
      const etapaFunilId = etapaInicial ? etapaInicial.id : 1

      const created = await prisma.lead.create({
        data: {
          ...mapped.data,
          etapaFunilId,
          responsaveis: {
            connect: [{ id: usuarioId }],
          },
          contatos: {
            create: {
              nome: mapped.data.nome,
              email: mapped.data.email,
              principal: true,
              ...(mapped.data.telefone
                ? {
                    canais: {
                      create: {
                        tipo: 'WhatsApp',
                        valor: mapped.data.telefone,
                        principal: true,
                      },
                    },
                  }
                : {}),
            },
          },
          ...(mapped.siteInstagram
            ? {
                links: {
                  create: {
                    tipo: mapped.siteInstagram.startsWith('@') ? 'Instagram' : 'Site',
                    valor: mapped.siteInstagram,
                  },
                },
              }
            : {}),
        },
      })
      await registrarResponsavelLead(
        prisma,
        created.id,
        usuarioId,
        toDateOnlyInstant(created.dataCadastro)
      )
      await prisma.leadEtapaHistorico.create({
        data: {
          leadId: created.id,
          etapaFunilId,
          entradaEm: new Date(),
        },
      })
      summary.created += 1
    } catch (importError) {
      summary.errors += 1
      summary.details.push({
        line,
        message: importError.message ?? 'Erro ao processar linha',
      })
    }
  }

  return summary
}
