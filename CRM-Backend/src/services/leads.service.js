import { ErrorMessages, isEtapaPosVenda } from '../config/constants.js'
import prisma from '../lib/prisma.js'
import { TransactionOptions } from '../lib/transaction.js'
import { parseDateInput, toDateOnlyInstant } from '../utils/date.js'
import { parseUsuarioIdFilter } from '../utils/usuarioFilter.js'
import {
  leadIncludeDetail,
  leadIncludeUsuario,
  mapLeadDetailToResponse,
  mapLeadToResponse,
} from '../utils/leadMapper.js'
import {
  buildTarefaResumo,
  collectLeadPendingDates,
  sortByPendingTasks,
} from '../utils/tarefaResumo.js'
import {
  registrarResponsavelLead,
  registrarResponsaveisLead,
  sincronizarResponsavelLead,
  sincronizarResponsaveisLead,
} from './responsavelHistorico.service.js'
import {
  registrarEntradaEtapaLead,
  registrarMudancaEtapaLead,
  corrigirHistoricoEtapaLead,
} from './leadEtapaHistorico.service.js'
import { normalizeString} from "../utils/stringNormalize.js"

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

const buildLeadData = async (body, excludeId = null) => {
  const nome = body.nome?.trim()
  if (!nome) {
    const error = new Error(ErrorMessages.nomeRequired)
    error.statusCode = 400
    throw error
  }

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
    const error = new Error(ErrorMessages.responsaveisRequired || 'Pelo menos um responsável deve ser informado')
    error.statusCode = 400
    throw error
  }

  const usuariosCount = await prisma.usuario.count({
    where: { id: { in: responsaveisIds } },
  })
  if (usuariosCount !== responsaveisIds.length) {
    const error = new Error(ErrorMessages.responsaveisNotFound || 'Um ou mais responsáveis informados não foram encontrados')
    error.statusCode = 400
    throw error
  }

  const usuarioId = responsaveisIds[0]

  const status = body.status === 'Inativo' ? 'Inativo' : 'Ativo'

  // Valida CNPJ duplicado
  const cnpj = body.cnpj?.trim() || null
  if (cnpj) {
    const where = { cnpj }
    if (excludeId) where.NOT = { id: excludeId }
    const existing = await prisma.lead.findFirst({ where })
    if (existing) {
      const error = new Error(ErrorMessages.cnpjInUse)
      error.statusCode = 409
      throw error
    }
  }

  return {
    nome,
    cnpj,
    email: body.email?.trim() || null,
    telefone: body.telefone?.trim() || null,
    empresa: body.empresa?.trim() || null,
    cidade: body.cidade?.trim() || null,
    nicho: body.nicho?.trim() || null,
    observacoes: body.observacoes?.trim() || null,
    status,
    dataCadastro,
    usuarioId,
    responsaveisIds,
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
  const nicho = normalizeString(query.nicho)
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
    where.OR = [
      { responsaveis: { some: { id: usuarioId } } },
      { usuarioId: usuarioId },
    ]
  }

  if (nome) {
    where.nome = { contains: nome, mode: 'insensitive' }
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

  if (dataInicio || dataFim) {
    where.dataCadastro = {}
    if (dataInicio) {
      where.dataCadastro.gte = dataInicio
    }
    if (dataFim) {
      where.dataCadastro.lte = dataFim
    }
  }

  if (status) {
    where.status = status
  }

  if (nicho) {
    where.nicho = { contains: nicho, mode: 'insensitive' }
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
    include: leadIncludeDetail,
  })

  if (!lead) {
    const error = new Error(ErrorMessages.leadNotFound)
    error.statusCode = 404
    throw error
  }

  return mapLeadDetailToResponse(lead)
}

export const createLead = async (body) => {
  const { responsaveisIds, ...data } = await buildLeadData(body)
  const etapaInicial = await prisma.etapaFunil.findFirst({ orderBy: { ordem: 'asc' } })
  const etapaFunilId = etapaInicial ? etapaInicial.id : 1

  const lead = await prisma.$transaction(async (tx) => {
    const created = await tx.lead.create({
      data: {
        ...data,
        etapaFunilId,
        responsaveis: {
          connect: responsaveisIds.map((id) => ({ id })),
        },
      },
      include: leadIncludeUsuario,
    })
    await registrarResponsaveisLead(
      tx,
      created.id,
      responsaveisIds,
      toDateOnlyInstant(created.dataCadastro)
    )
    await registrarEntradaEtapaLead(tx, created.id, etapaFunilId, created.createdAt)
    return created
  }, TransactionOptions)
  return mapLeadToResponse(lead)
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
        where: { motivoPerdaId: null },
        include: { etapaFunil: true },
      },
    },
  })
  if (!existing) {
    const error = new Error(ErrorMessages.leadNotFound)
    error.statusCode = 404
    throw error
  }

  const candidateId =
    parseUsuarioId(body.interacao?.usuarioId) ||
    parseUsuarioId(body.usuarioId) ||
    parseUsuarioId(usuarioIdParam)

  const solicitante = candidateId
    ? await prisma.usuario.findUnique({ where: { id: candidateId }, select: { id: true } })
    : null

  let usuarioId = solicitante?.id

  if (!usuarioId) {
    const leadOwnerId = existing.usuarioId || existing.responsaveis?.[0]?.id
    const leadOwner = leadOwnerId
      ? await prisma.usuario.findUnique({ where: { id: leadOwnerId }, select: { id: true } })
      : null
    usuarioId = leadOwner?.id
  }

  if (!usuarioId) {
    const fallbackUser = await prisma.usuario.findFirst({
      where: { ativo: true },
      select: { id: true },
      orderBy: { id: 'asc' },
    })
    usuarioId = fallbackUser?.id
  }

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
        },
        include: leadIncludeUsuario,
      })

      await tx.interacao.create({
        data: {
          tipo: 'Registro',
          descricao: `Lead desqualificado no funil. Motivo: ${motivo.nome}`,
          dataInteracao: new Date(),
          leadId: id,
          usuarioId,
        },
      })

      return leadUpdated
    }, TransactionOptions)

    return mapLeadToResponse(updated)
  }

  // Mudança normal de etapa (1, 2, 3)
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

  if (etapa.ordem >= 4) {
    const error = new Error(ErrorMessages.leadEtapaPropostaRequiresNegocio)
    error.statusCode = 400
    throw error
  }

  const updated = await prisma.$transaction(async (tx) => {
    if (body.registrarHistoricoEtapa === false) {
      await corrigirHistoricoEtapaLead(tx, id, etapaFunilId, existing.createdAt)
    } else {
      await registrarMudancaEtapaLead(tx, id, etapaFunilId)
    }

    const leadUpdated = await tx.lead.update({
      where: { id },
      data: {
        etapaFunilId,
        ...(existing.status === 'Inativo' || existing.motivoPerdaId
          ? { status: 'Ativo', motivoPerdaId: null }
          : {}),
      },
      include: leadIncludeUsuario,
    })

    const descricaoInteracao = body.interacao?.descricao
      ? body.interacao.descricao.trim()
      : existing.status === 'Inativo'
        ? `Lead reativado e movido para a etapa "${etapa.nome}".`
        : `Lead movido para a etapa "${etapa.nome}".`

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

export const updateLead = async (idParam, body) => {
  const id = parseLeadId(idParam)
  if (!id) {
    const error = new Error(ErrorMessages.invalidLeadId)
    error.statusCode = 400
    throw error
  }

  const existing = await prisma.lead.findUnique({
    where: { id },
    include: { responsaveis: { select: { id: true } } },
  })
  if (!existing) {
    const error = new Error(ErrorMessages.leadNotFound)
    error.statusCode = 404
    throw error
  }

  const { responsaveisIds, ...data } = await buildLeadData(body, id)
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
  if (etapaAlterada) {
    const etapa = await prisma.etapaFunil.findUnique({ where: { id: etapaFunilId } })
    if (!etapa) {
      const error = new Error(ErrorMessages.invalidEtapaFunilId)
      error.statusCode = 400
      throw error
    }
    if (etapa.ordem >= 4) {
      const error = new Error(ErrorMessages.leadEtapaPropostaRequiresNegocio)
      error.statusCode = 400
      throw error
    }
  }

  const lead = await prisma.$transaction(async (tx) => {
    if (etapaAlterada) {
      if (body.registrarHistoricoEtapa === false) {
        await corrigirHistoricoEtapaLead(tx, id, etapaFunilId, existing.createdAt)
      } else {
        await registrarMudancaEtapaLead(tx, id, etapaFunilId)
      }
    }

    await sincronizarResponsaveisLead(tx, id, responsaveisIds)
    const updated = await tx.lead.update({
      where: { id },
      data: {
        ...data,
        ...(etapaAlterada ? { etapaFunilId } : {}),
        responsaveis: {
          set: responsaveisIds.map((id) => ({ id })),
        },
      },
      include: leadIncludeUsuario,
    })
    return updated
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
