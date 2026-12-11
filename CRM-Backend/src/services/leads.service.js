import {
  ErrorMessages,
  LEAD_DESQUALIFICADO_INTERACAO_PREFIX,
  isEtapaPosVenda,
} from '../config/constants.js'
import prisma from '../lib/prisma.js'
import { TransactionOptions } from '../lib/transaction.js'
import { parseDateInput, toDateOnlyInstant } from '../utils/date.js'
import { buildLeadUsuarioWhere, parseUsuarioIdFilter } from '../utils/usuarioFilter.js'
import {
  leadIncludeUsuario,
  mapLeadToResponse,
} from '../utils/leadMapper.js'
import { mapNegocioToResponse, negocioInclude } from '../utils/negocioMapper.js'
import {
  buildTarefaResumo,
  collectLeadPendingDates,
  sortByPendingTasks,
} from '../utils/tarefaResumo.js'
import {
  registrarResponsaveisLead,
  sincronizarResponsaveisLead,
} from './responsavelHistorico.service.js'
import {
  registrarEntradaEtapaLead,
  registrarMudancaEtapaLead,
  corrigirHistoricoEtapaLead,
} from './leadEtapaHistorico.service.js'
import { resolveActiveNichoForLead } from './nichos.service.js'
import { isValidGoogleMapsUrl, resolveCidadeEstado } from './localidades.service.js'
import { normalizeString } from '../utils/stringNormalize.js'

const VALID_CANAL_TIPOS = new Set(['Telefone', 'WhatsApp', 'Ambos'])
const VALID_LINK_TIPOS = new Set(['Site', 'Instagram', 'Outro'])

const parseLeadId = (id) => {
  const parsed = Number(id)
  if (!id || Number.isNaN(parsed) || parsed < 1) return null
  return parsed
}

const parseUsuarioId = (usuarioId) => {
  const parsed = Number(usuarioId)
  if (!usuarioId || Number.isNaN(parsed) || parsed < 1) return null
  return parsed
}

const parseRelationIds = (value) => {
  if (!value) return []
  const list = Array.isArray(value) ? value : [value]
  const parsed = list
    .map((item) => Number(item))
    .filter((id) => !Number.isNaN(id) && id > 0)
  return [...new Set(parsed)]
}

const parseStatusFilter = (query) => {
  if (query.status === 'Ativo' || query.status === 'Inativo') {
    return query.status
  }
  return null
}

const parseOptionalInt = (value) => {
  if (value === undefined || value === null || value === '') return null
  const num = Number(value)
  if (!Number.isInteger(num) || num < 0) {
    const error = new Error('Anos de mercado deve ser um número inteiro válido')
    error.statusCode = 400
    throw error
  }
  return num
}

const parseOptionalAvaliacaoNota = (value) => {
  if (value === undefined || value === null || value === '') return null
  const normalized = String(value).replace(',', '.').trim()
  if (!normalized) return null
  const num = Number(normalized)
  if (!Number.isFinite(num) || num < 0 || num > 5) {
    const error = new Error(ErrorMessages.avaliacaoNotaInvalid)
    error.statusCode = 400
    throw error
  }
  return Number(num.toFixed(1))
}

const parseContatosInput = (body) => {
  const rawContatos = Array.isArray(body.contatos) ? body.contatos : null

  if (!rawContatos) {
    const nome = body.nome?.trim()
    const telefone = body.telefone?.trim()
    if (!nome || !telefone) {
      const error = new Error(ErrorMessages.contatosRequired)
      error.statusCode = 400
      throw error
    }
    return [
      {
        id: null,
        nome,
        cargo: body.cargo?.trim() || null,
        email: body.email?.trim() || null,
        principal: true,
        canais: [{ tipo: 'WhatsApp', valor: telefone, principal: true }],
      },
    ]
  }

  if (rawContatos.length === 0) {
    const error = new Error(ErrorMessages.contatosRequired)
    error.statusCode = 400
    throw error
  }

  const normalized = rawContatos.map((contato, idx) => {
    const nome = contato?.nome?.trim()
    if (!nome) {
      const error = new Error(ErrorMessages.contatoNomeRequired)
      error.statusCode = 400
      throw error
    }

    const rawCanais = Array.isArray(contato.canais) ? contato.canais : []
    const validCanais = rawCanais
      .map((canal) => ({
        tipo: VALID_CANAL_TIPOS.has(canal?.tipo) ? canal.tipo : 'WhatsApp',
        valor: String(canal?.valor ?? '').trim(),
        principal: Boolean(canal?.principal),
      }))
      .filter((canal) => Boolean(canal.valor))

    if (validCanais.length === 0) {
      const fallbackTel = String(contato?.telefone ?? '').trim()
      if (fallbackTel) {
        validCanais.push({ tipo: 'WhatsApp', valor: fallbackTel, principal: true })
      }
    }

    if (validCanais.length === 0) {
      const error = new Error(ErrorMessages.contatoCanalRequired)
      error.statusCode = 400
      throw error
    }

    if (!validCanais.some((canal) => canal.principal)) {
      validCanais[0].principal = true
    }

    const parsedContatoId = Number(contato?.id)
    return {
      id: Number.isInteger(parsedContatoId) && parsedContatoId > 0 ? parsedContatoId : null,
      nome,
      cargo: contato?.cargo?.trim() || null,
      email: contato?.email?.trim() || null,
      principal: Boolean(contato?.principal) || idx === 0,
      canais: validCanais,
    }
  })

  const firstPrincipalIdx = normalized.findIndex((item) => item.principal)
  normalized.forEach((item, idx) => {
    item.principal = idx === (firstPrincipalIdx >= 0 ? firstPrincipalIdx : 0)
  })

  return normalized
}

const parseLinksInput = (rawLinks) => {
  if (!Array.isArray(rawLinks)) return []
  const cleaned = []
  for (const link of rawLinks) {
    const valor = String(link?.valor ?? '').trim()
    const descricao = String(link?.descricao ?? '').trim()
    if (!valor && !descricao) continue
    if (!valor) {
      const error = new Error('Informe o link ou @ para cada item de site/rede social adicionado')
      error.statusCode = 400
      throw error
    }
    cleaned.push({
      tipo: VALID_LINK_TIPOS.has(link?.tipo) ? link.tipo : 'Site',
      valor,
      descricao: descricao || null,
    })
  }
  return cleaned
}

const buildLeadData = async (body, existing = null) => {
  const empresa = body.empresa?.trim()
  if (!empresa) {
    const error = new Error(ErrorMessages.empresaRequired)
    error.statusCode = 400
    throw error
  }

  const { cidade, estado } = resolveCidadeEstado(body.cidade, body.estado)

  const origemMapeamento = body.origemMapeamento?.trim()
  if (!origemMapeamento) {
    const error = new Error(ErrorMessages.origemMapeamentoRequired)
    error.statusCode = 400
    throw error
  }

  const nichoRecord = await resolveActiveNichoForLead(
    { nichoId: body.nichoId, nicho: body.nicho },
    existing?.nichoId ?? null,
    existing?.nicho ?? null
  )

  const googleMapsUrl = body.googleMapsUrl?.trim() || null
  if (googleMapsUrl && !isValidGoogleMapsUrl(googleMapsUrl)) {
    const error = new Error(ErrorMessages.googleMapsUrlInvalid)
    error.statusCode = 400
    throw error
  }

  const contatos = parseContatosInput(body)
  const links = parseLinksInput(body.links)
  const contatoPrincipal = contatos.find((c) => c.principal) || contatos[0]
  const canalPrincipal =
    contatoPrincipal.canais.find((c) => c.principal) || contatoPrincipal.canais[0]

  const dataCadastro = parseDateInput(body.dataCadastro)
  if (!dataCadastro) {
    const error = new Error(
      body.dataCadastro ? ErrorMessages.invalidDataCadastro : ErrorMessages.dataCadastroRequired
    )
    error.statusCode = 400
    throw error
  }

  const responsaveisIds = parseRelationIds(
    body.responsaveisIds ?? body.usuarioIds ?? body.usuarioId
  )
  if (responsaveisIds.length === 0) {
    const error = new Error(ErrorMessages.responsaveisRequired)
    error.statusCode = 400
    throw error
  }

  const usuariosCount = await prisma.usuario.count({
    where: { id: { in: responsaveisIds } },
  })
  if (usuariosCount !== responsaveisIds.length) {
    const error = new Error(ErrorMessages.responsaveisNotFound)
    error.statusCode = 400
    throw error
  }

  const usuarioId = responsaveisIds[0]
  const status = body.status === 'Inativo' ? 'Inativo' : 'Ativo'

  const cnpj = body.cnpj?.trim() || null
  if (cnpj) {
    const where = { cnpj }
    if (existing?.id) where.NOT = { id: existing.id }
    const duplicateCnpj = await prisma.lead.findFirst({ where })
    if (duplicateCnpj) {
      const error = new Error(ErrorMessages.cnpjInUse)
      error.statusCode = 409
      throw error
    }
  }

  const anosMercado = parseOptionalInt(body.anosMercado)
  const avaliacaoGoogleNota = parseOptionalAvaliacaoNota(body.avaliacaoGoogleNota)
  const avaliacaoGoogleDestaque = body.avaliacaoGoogleDestaque?.trim() || null
  const horarioNaoEncontrado = Boolean(body.horarioNaoEncontrado)
  const horarioFuncionamento = horarioNaoEncontrado
    ? null
    : body.horarioFuncionamento?.trim() || null

  return {
    leadData: {
      nome: contatoPrincipal.nome.slice(0, 120),
      cnpj,
      email: body.email?.trim() || contatoPrincipal.email || null,
      telefone: canalPrincipal.valor.slice(0, 40),
      empresa,
      cidade,
      estado,
      origemMapeamento,
      nicho: nichoRecord.nome,
      nichoId: nichoRecord.id,
      googleMapsUrl,
      anosMercado,
      avaliacaoGoogleNota,
      avaliacaoGoogleDestaque,
      horarioFuncionamento,
      horarioNaoEncontrado,
      observacoes: body.observacoes?.trim() || null,
      status,
      dataCadastro,
      usuarioId,
    },
    responsaveisIds,
    contatos,
    links,
  }
}

const syncLeadContatosAndLinks = async (tx, leadId, contatos, links) => {
  const existingContatos = await tx.leadContato.findMany({
    where: { leadId },
    select: { id: true },
  })
  const existingIds = new Set(existingContatos.map((item) => item.id))
  const keepIds = new Set()

  for (const contato of contatos) {
    if (contato.id && existingIds.has(contato.id)) {
      keepIds.add(contato.id)
      await tx.leadContato.update({
        where: { id: contato.id },
        data: {
          nome: contato.nome,
          cargo: contato.cargo,
          email: contato.email,
          principal: contato.principal,
        },
      })
      await tx.leadContatoCanal.deleteMany({ where: { leadContatoId: contato.id } })
      await tx.leadContatoCanal.createMany({
        data: contato.canais.map((canal) => ({
          leadContatoId: contato.id,
          tipo: canal.tipo,
          valor: canal.valor,
          principal: canal.principal,
        })),
      })
    } else {
      const createdContato = await tx.leadContato.create({
        data: {
          leadId,
          nome: contato.nome,
          cargo: contato.cargo,
          email: contato.email,
          principal: contato.principal,
          canais: {
            create: contato.canais.map((canal) => ({
              tipo: canal.tipo,
              valor: canal.valor,
              principal: canal.principal,
            })),
          },
        },
      })
      keepIds.add(createdContato.id)
    }
  }

  const removeIds = [...existingIds].filter((id) => !keepIds.has(id))
  if (removeIds.length > 0) {
    await tx.leadContato.deleteMany({ where: { id: { in: removeIds } } })
  }

  await tx.leadLink.deleteMany({ where: { leadId } })
  if (links.length > 0) {
    await tx.leadLink.createMany({
      data: links.map((link) => ({
        leadId,
        tipo: link.tipo,
        valor: link.valor,
        descricao: link.descricao,
      })),
    })
  }
}

const leadListInclude = {
  ...leadIncludeUsuario,
  tarefas: {
    where: { status: 'Pendente', negocioId: null },
    select: { dataPrazo: true },
  },
}

export const listLeads = async (query = {}) => {
  const usuarioId = parseUsuarioIdFilter(query)
  const status = parseStatusFilter(query)
  const nome = normalizeString(query.nome)
  const cnpj = normalizeString(query.cnpj)
  const empresa = normalizeString(query.empresa)
  const cidade = normalizeString(query.cidade)
  const estado = query.estado?.trim().toUpperCase() || null
  const nicho = normalizeString(query.nicho)
  const nichoId = query.nichoId ? Number(query.nichoId) : null
  const semRetorno = query.semRetorno === 'true' || query.semRetorno === '1'
  const dataInicio = parseDateInput(query.dataInicio)
  const dataFim = parseDateInput(query.dataFim)
  if (query.dataInicio && !dataInicio) {
    const error = new Error(ErrorMessages.invalidDataInicio)
    error.statusCode = 400
    throw error
  }
  if (query.dataFim && !dataFim) {
    const error = new Error(ErrorMessages.invalidDataFim)
    error.statusCode = 400
    throw error
  }
  if (dataInicio && dataFim && dataInicio > dataFim) {
    const error = new Error(ErrorMessages.invalidDataRange)
    error.statusCode = 400
    throw error
  }

  const where = {}

  if (usuarioId) {
    Object.assign(where, buildLeadUsuarioWhere(usuarioId))
  }

  if (nome) {
    where.OR = [
      { nome: { contains: nome, mode: 'insensitive' } },
      { contatos: { some: { nome: { contains: nome, mode: 'insensitive' } } } },
    ]
  }

  if (cnpj) {
    where.cnpj = { contains: cnpj, mode: 'insensitive' }
  }

  if (empresa) {
    where.empresa = { contains: empresa, mode: 'insensitive' }
  }

  if (cidade) {
    where.cidade = { contains: cidade, mode: 'insensitive' }
  }

  if (estado) {
    where.estado = estado
  }

  if (dataInicio || dataFim) {
    where.dataCadastro = {}
    if (dataInicio) where.dataCadastro.gte = dataInicio
    if (dataFim) where.dataCadastro.lte = dataFim
  }

  if (status) {
    where.status = status
  }

  if (Number.isInteger(nichoId) && nichoId > 0) {
    where.nichoId = nichoId
  } else if (nicho) {
    where.nicho = { contains: nicho, mode: 'insensitive' }
  }

  if (semRetorno) {
    where.semRetornoContato = true
  }

  const leads = await prisma.lead.findMany({
    where,
    include: leadListInclude,
    orderBy: { dataCadastro: 'desc' },
  })

  const mapped = leads.map((lead) => {
    const resumo = buildTarefaResumo(collectLeadPendingDates(lead))
    return {
      ...mapLeadToResponse(lead),
      ...resumo,
      dataCadastroMs: lead.dataCadastro.getTime(),
    }
  })

  return sortByPendingTasks(mapped, (item) => item.dataCadastroMs).map(
    ({ prazoMaisProximoMs, dataCadastroMs, ...item }) => item
  )
}

export const getLeadById = async (idParam) => {
  const id = parseLeadId(idParam)
  if (!id) {
    const error = new Error(ErrorMessages.invalidLeadId)
    error.statusCode = 400
    throw error
  }

  const lead = await prisma.lead.findUnique({
    where: { id },
    include: {
      ...leadIncludeUsuario,
      negocios: {
        include: negocioInclude,
        orderBy: { dataCriacao: 'desc' },
      },
    },
  })

  if (!lead) {
    const error = new Error(ErrorMessages.leadNotFound)
    error.statusCode = 404
    throw error
  }

  return {
    ...mapLeadToResponse(lead),
    negocios: (lead.negocios ?? []).map(mapNegocioToResponse),
  }
}

export const createLead = async (body) => {
  const { leadData, responsaveisIds, contatos, links } = await buildLeadData(body)
  const etapaInicial = await prisma.etapaFunil.findFirst({ orderBy: { ordem: 'asc' } })
  const etapaFunilId = etapaInicial ? etapaInicial.id : 1

  const lead = await prisma.$transaction(async (tx) => {
    const created = await tx.lead.create({
      data: {
        ...leadData,
        etapaFunilId,
        responsaveis: {
          connect: responsaveisIds.map((id) => ({ id })),
        },
      },
    })

    await syncLeadContatosAndLinks(tx, created.id, contatos, links)
    await registrarResponsaveisLead(
      tx,
      created.id,
      responsaveisIds,
      toDateOnlyInstant(created.dataCadastro)
    )
    await registrarEntradaEtapaLead(tx, created.id, etapaFunilId, created.createdAt)

    return tx.lead.findUnique({
      where: { id: created.id },
      include: leadIncludeUsuario,
    })
  }, TransactionOptions)

  return mapLeadToResponse(lead)
}

const resolveTransitionUsuarioId = async (existing, body, usuarioIdParam) => {
  const candidateId =
    parseUsuarioId(body.interacao?.usuarioId) ||
    parseUsuarioId(body.usuarioId) ||
    parseUsuarioId(usuarioIdParam)

  if (candidateId) {
    const solicitante = await prisma.usuario.findUnique({
      where: { id: candidateId },
      select: { id: true },
    })
    if (solicitante) return solicitante.id
  }

  const leadOwnerId = existing.usuarioId || existing.responsaveis?.[0]?.id
  if (leadOwnerId) {
    const leadOwner = await prisma.usuario.findUnique({
      where: { id: leadOwnerId },
      select: { id: true },
    })
    if (leadOwner) return leadOwner.id
  }

  const fallbackUser = await prisma.usuario.findFirst({
    where: { ativo: true },
    select: { id: true },
    orderBy: { id: 'asc' },
  })
  return fallbackUser?.id ?? null
}

const buildStageTransitionPlan = async (existing, targetEtapa, body) => {
  const origemOrdem = existing.etapaFunil?.ordem ?? 1
  const destinoOrdem = targetEtapa.ordem
  const transicao = body.transicao ?? body

  if (destinoOrdem >= 4) {
    const error = new Error(ErrorMessages.leadEtapaPropostaRequiresNegocio)
    error.statusCode = 400
    throw error
  }

  if (origemOrdem === 2 && destinoOrdem !== 1 && destinoOrdem !== 3) {
    const error = new Error(ErrorMessages.transicaoEntradaContatoRestrita)
    error.statusCode = 400
    throw error
  }

  // Retorno de Entrada de Contato -> Mapeamento
  if (origemOrdem === 2 && destinoOrdem === 1) {
    const motivoRetorno = String(transicao.motivoRetorno ?? '').trim()
    if (!motivoRetorno) {
      const error = new Error(ErrorMessages.motivoRetornoRequired)
      error.statusCode = 400
      throw error
    }
    return {
      leadUpdate: {
        semRetornoContato: false,
        semRetornoMarcadoEm: null,
        semRetornoPorId: null,
      },
      historicoExtra: { motivoRetorno },
      autoDescricao: `Lead retornou de "${existing.etapaFunil.nome}" para "${targetEtapa.nome}". Motivo: ${motivoRetorno}`,
    }
  }

  // Avanço para Entrada de Contato (ordem 2)
  if (destinoOrdem === 2) {
    const formaContato = String(transicao.formaContato ?? '').trim()
    if (!formaContato) {
      const error = new Error(ErrorMessages.formaContatoEntradaRequired)
      error.statusCode = 400
      throw error
    }
    const isMensagem = normalizeString(formaContato) === 'mensagem'
    const canalMensagem = isMensagem ? String(transicao.canalMensagem ?? '').trim() : null
    if (isMensagem && !canalMensagem) {
      const error = new Error(ErrorMessages.canalMensagemRequired)
      error.statusCode = 400
      throw error
    }
    const canalLabel = canalMensagem ? ` (${canalMensagem})` : ''
    return {
      leadUpdate: {
        formaContatoEntrada: formaContato,
        canalMensagemEntrada: canalMensagem,
      },
      historicoExtra: { formaContato, canalMensagem },
      autoDescricao: `Lead movido para "${targetEtapa.nome}" via ${formaContato}${canalLabel}.`,
    }
  }

  // Avanço para Diagnóstico (ordem 3)
  if (destinoOrdem === 3) {
    const diag = body.diagnostico ?? transicao
    const contatosIdsSelecionados = parseRelationIds(diag.contatosIds)
    if (contatosIdsSelecionados.length === 0) {
      const error = new Error(ErrorMessages.diagnosticoContatosRequired)
      error.statusCode = 400
      throw error
    }

    const validCount = await prisma.leadContato.count({
      where: { leadId: existing.id, id: { in: contatosIdsSelecionados } },
    })
    if (validCount !== contatosIdsSelecionados.length) {
      const error = new Error('Um ou mais contatos selecionados não pertencem a este lead.')
      error.statusCode = 400
      throw error
    }

    const formaProspeccao = String(diag.formaProspeccao ?? '').trim()
    if (!formaProspeccao) {
      const error = new Error(ErrorMessages.diagnosticoProspeccaoRequired)
      error.statusCode = 400
      throw error
    }
    const isMensagem = normalizeString(formaProspeccao) === 'mensagem'
    const canalMensagem = isMensagem ? String(diag.canalMensagem ?? '').trim() : null
    if (isMensagem && !canalMensagem) {
      const error = new Error(ErrorMessages.canalMensagemRequired)
      error.statusCode = 400
      throw error
    }

    const contatoConfirmacao = String(diag.contatoConfirmacao ?? '').trim()
    if (!contatoConfirmacao) {
      const error = new Error(ErrorMessages.diagnosticoContatoConfirmacaoRequired)
      error.statusCode = 400
      throw error
    }

    const formatoConfirmacao = String(diag.formatoConfirmacao ?? '').trim()
    if (!formatoConfirmacao) {
      const error = new Error(ErrorMessages.diagnosticoFormatoConfirmacaoRequired)
      error.statusCode = 400
      throw error
    }

    const cenarioEmpresa = String(diag.cenarioEmpresa ?? '').trim()
    if (!cenarioEmpresa) {
      const error = new Error(ErrorMessages.diagnosticoCenarioRequired)
      error.statusCode = 400
      throw error
    }

    const cargosPorContato =
      diag.cargosPorContato && typeof diag.cargosPorContato === 'object'
        ? diag.cargosPorContato
        : {}

    const canalLabel = canalMensagem ? ` (${canalMensagem})` : ''
    return {
      diagnosticoPlan: {
        contatosIdsSelecionados,
        cargosPorContato,
      },
      leadUpdate: {
        diagnosticoFormaProspeccao: formaProspeccao,
        diagnosticoCanalMensagem: canalMensagem,
        diagnosticoContatoConfirmacao: contatoConfirmacao,
        diagnosticoFormatoConfirmacao: formatoConfirmacao,
        diagnosticoCenarioEmpresa: cenarioEmpresa,
        semRetornoContato: false,
        semRetornoMarcadoEm: null,
        semRetornoPorId: null,
      },
      historicoExtra: {
        formaContato: formaProspeccao,
        canalMensagem,
      },
      autoDescricao: `Lead avançou para "${targetEtapa.nome}" (${formaProspeccao}${canalLabel} · Confirmação: ${formatoConfirmacao} em ${contatoConfirmacao}).`,
    }
  }

  return {
    leadUpdate: {},
    historicoExtra: {},
    autoDescricao: `Lead movido para a etapa "${targetEtapa.nome}".`,
  }
}

export const mudarEtapaLead = async (idParam, body, usuarioIdParam) => {
  const id = parseLeadId(idParam)
  if (!id) {
    const error = new Error(ErrorMessages.invalidLeadId)
    error.statusCode = 400
    throw error
  }

  const existing = await prisma.lead.findUnique({
    where: { id },
    include: {
      etapaFunil: true,
      responsaveis: { select: { id: true } },
      negocios: {
        where: { perdida: false },
        include: { etapaFunil: true },
      },
    },
  })
  if (!existing) {
    const error = new Error(ErrorMessages.leadNotFound)
    error.statusCode = 404
    throw error
  }

  const usuarioId = await resolveTransitionUsuarioId(existing, body, usuarioIdParam)
  if (!usuarioId) {
    const error = new Error('Nenhum usuário válido encontrado para registrar a interação.')
    error.statusCode = 400
    throw error
  }

  // Se for marcar como perdido / inativo (desqualificação no funil):
  if (body.motivoPerdaId || body.status === 'Inativo') {
    const emPosVenda =
      isEtapaPosVenda(existing.etapaFunil) ||
      (existing.negocios ?? []).some((negocio) => isEtapaPosVenda(negocio.etapaFunil))
    if (emPosVenda) {
      const error = new Error(ErrorMessages.leadPosVendaNaoPodeSerPerdido)
      error.statusCode = 400
      throw error
    }

    const motivoPerdaId = Number(body.motivoPerdaId)
    if (!motivoPerdaId) {
      const error = new Error('Motivo de perda é obrigatório para desqualificar o lead.')
      error.statusCode = 400
      throw error
    }
    const motivo = await prisma.motivoPerda.findUnique({ where: { id: motivoPerdaId } })
    if (!motivo) {
      const error = new Error('Motivo de perda não encontrado.')
      error.statusCode = 400
      throw error
    }

    const updated = await prisma.$transaction(async (tx) => {
      const etapaAberta = await tx.leadEtapaHistorico.findFirst({
        where: { leadId: id, saidaEm: null },
        orderBy: { entradaEm: 'desc' },
      })
      if (etapaAberta) {
        await tx.leadEtapaHistorico.update({
          where: { id: etapaAberta.id },
          data: { saidaEm: new Date() },
        })
      }

      const leadUpdated = await tx.lead.update({
        where: { id },
        data: {
          status: 'Inativo',
          motivoPerdaId,
          motivoPerdaNome: motivo.nome,
        },
        include: leadIncludeUsuario,
      })

      await tx.interacao.create({
        data: {
          tipo: 'Registro',
          descricao: `${LEAD_DESQUALIFICADO_INTERACAO_PREFIX}${motivo.nome}`,
          dataInteracao: new Date(),
          leadId: id,
          usuarioId,
        },
      })

      return leadUpdated
    }, TransactionOptions)

    return mapLeadToResponse(updated)
  }

  const etapaFunilId = Number(body.etapaFunilId)
  if (!etapaFunilId) {
    const error = new Error('Etapa de destino inválida.')
    error.statusCode = 400
    throw error
  }

  const etapa = await prisma.etapaFunil.findUnique({ where: { id: etapaFunilId } })
  if (!etapa) {
    const error = new Error('Etapa não encontrada.')
    error.statusCode = 400
    throw error
  }

  const plan = await buildStageTransitionPlan(existing, etapa, body)

  const updated = await prisma.$transaction(async (tx) => {
    const finalDiagContatosIds = [...(plan.diagnosticoPlan?.contatosIdsSelecionados ?? [])]

    if (plan.diagnosticoPlan) {
      for (const [cid, cargoVal] of Object.entries(plan.diagnosticoPlan.cargosPorContato)) {
        const contatoId = Number(cid)
        if (!Number.isInteger(contatoId) || contatoId < 1) continue
        await tx.leadContato.updateMany({
          where: { id: contatoId, leadId: id },
          data: { cargo: String(cargoVal ?? '').trim() || null },
        })
      }
    }

    const historicoMeta = { ...plan.historicoExtra, usuarioId }
    if (body.registrarHistoricoEtapa === false) {
      await corrigirHistoricoEtapaLead(tx, id, etapaFunilId, existing.createdAt, historicoMeta)
    } else {
      await registrarMudancaEtapaLead(tx, id, etapaFunilId, new Date(), historicoMeta)
    }

    const leadUpdated = await tx.lead.update({
      where: { id },
      data: {
        etapaFunilId,
        ...plan.leadUpdate,
        ...(plan.diagnosticoPlan ? { diagnosticoContatosIds: [...new Set(finalDiagContatosIds)] } : {}),
        ...(existing.status === 'Inativo' || existing.motivoPerdaId || existing.motivoPerdaNome
          ? { status: 'Ativo', motivoPerdaId: null, motivoPerdaNome: null }
          : {}),
      },
      include: leadIncludeUsuario,
    })

    const descricaoInteracao = body.interacao?.descricao?.trim()
      ? body.interacao.descricao.trim()
      : existing.status === 'Inativo'
        ? `Lead reativado e movido para a etapa "${etapa.nome}".`
        : plan.autoDescricao

    await tx.interacao.create({
      data: {
        tipo: body.interacao?.tipo || 'Registro',
        descricao: descricaoInteracao,
        dataInteracao: body.interacao?.dataInteracao ? new Date(body.interacao.dataInteracao) : new Date(),
        leadId: id,
        usuarioId,
      },
    })

    return leadUpdated
  }, TransactionOptions)

  return mapLeadToResponse(updated)
}

export const toggleSemRetornoLead = async (idParam, body = {}, usuarioIdParam = null) => {
  const id = parseLeadId(idParam)
  if (!id) {
    const error = new Error(ErrorMessages.invalidLeadId)
    error.statusCode = 400
    throw error
  }

  const existing = await prisma.lead.findUnique({
    where: { id },
    include: { etapaFunil: true, responsaveis: { select: { id: true } } },
  })
  if (!existing) {
    const error = new Error(ErrorMessages.leadNotFound)
    error.statusCode = 404
    throw error
  }
  if (existing.status !== 'Ativo' || existing.etapaFunil?.ordem !== 2) {
    const error = new Error(
      'A tag "Sem retorno" só pode ser marcada para leads ativos na etapa Entrada de Contato.'
    )
    error.statusCode = 400
    throw error
  }

  const usuarioId = await resolveTransitionUsuarioId(existing, body, usuarioIdParam)
  const nextFlag =
    body.semRetornoContato !== undefined
      ? Boolean(body.semRetornoContato)
      : !existing.semRetornoContato

  const updated = await prisma.$transaction(async (tx) => {
    const leadUpdated = await tx.lead.update({
      where: { id },
      data: {
        semRetornoContato: nextFlag,
        semRetornoMarcadoEm: nextFlag ? new Date() : null,
        semRetornoPorId: nextFlag ? usuarioId : null,
      },
      include: leadIncludeUsuario,
    })

    if (usuarioId) {
      await tx.interacao.create({
        data: {
          tipo: 'Registro',
          descricao: nextFlag
            ? 'Tag "Sem retorno (disponível para prospecção)" adicionada na etapa Entrada de Contato.'
            : 'Tag "Sem retorno (disponível para prospecção)" removida.',
          dataInteracao: new Date(),
          leadId: id,
          usuarioId,
        },
      })
    }

    return leadUpdated
  }, TransactionOptions)

  return mapLeadToResponse(updated)
}

export const updateLead = async (idParam, body, usuarioIdParam = null) => {
  const id = parseLeadId(idParam)
  if (!id) {
    const error = new Error(ErrorMessages.invalidLeadId)
    error.statusCode = 400
    throw error
  }

  const existing = await prisma.lead.findUnique({
    where: { id },
    include: {
      etapaFunil: true,
      responsaveis: { select: { id: true } },
    },
  })
  if (!existing) {
    const error = new Error(ErrorMessages.leadNotFound)
    error.statusCode = 404
    throw error
  }

  const { leadData, responsaveisIds, contatos, links } = await buildLeadData(body, existing)

  const requestedEtapaFunilId = Number(body.etapaFunilId)
  const etapaFunilId = body.etapaFunilId === undefined
    ? existing.etapaFunilId
    : Number.isInteger(requestedEtapaFunilId) && requestedEtapaFunilId > 0
      ? requestedEtapaFunilId
      : null
  if (!etapaFunilId) {
    const error = new Error(ErrorMessages.invalidEtapaFunilId)
    error.statusCode = 400
    throw error
  }

  const etapaAlterada = etapaFunilId !== existing.etapaFunilId
  let transitionPlan = null
  let transitionUserId = null
  if (etapaAlterada) {
    const etapa = await prisma.etapaFunil.findUnique({ where: { id: etapaFunilId } })
    if (!etapa) {
      const error = new Error(ErrorMessages.invalidEtapaFunilId)
      error.statusCode = 400
      throw error
    }
    transitionPlan = await buildStageTransitionPlan(existing, etapa, body)
    transitionUserId = await resolveTransitionUsuarioId(existing, body, usuarioIdParam)
  }

  const lead = await prisma.$transaction(async (tx) => {
    await syncLeadContatosAndLinks(tx, id, contatos, links)

    if (etapaAlterada) {
      const historicoMeta = { ...transitionPlan.historicoExtra, usuarioId: transitionUserId }
      if (body.registrarHistoricoEtapa === false) {
        await corrigirHistoricoEtapaLead(tx, id, etapaFunilId, existing.createdAt, historicoMeta)
      } else {
        await registrarMudancaEtapaLead(tx, id, etapaFunilId, new Date(), historicoMeta)
      }
    }

    await sincronizarResponsaveisLead(tx, id, responsaveisIds)
    await tx.lead.update({
      where: { id },
      data: {
        ...leadData,
        ...(etapaAlterada ? { etapaFunilId, ...transitionPlan.leadUpdate } : {}),
        responsaveis: {
          set: responsaveisIds.map((respId) => ({ id: respId })),
        },
      },
    })

    return tx.lead.findUnique({
      where: { id },
      include: leadIncludeUsuario,
    })
  }, TransactionOptions)

  return mapLeadToResponse(lead)
}

export const deleteLead = async (idParam) => {
  const id = parseLeadId(idParam)
  if (!id) {
    const error = new Error(ErrorMessages.invalidLeadId)
    error.statusCode = 400
    throw error
  }

  const existing = await prisma.lead.findUnique({
    where: { id },
    include: { negocios: { select: { id: true }, take: 1 } },
  })

  if (!existing) {
    const error = new Error(ErrorMessages.leadNotFound)
    error.statusCode = 404
    throw error
  }

  if (existing.negocios.length > 0) {
    const error = new Error(ErrorMessages.leadHasNegocios)
    error.statusCode = 409
    throw error
  }

  await prisma.lead.delete({ where: { id } })
}
