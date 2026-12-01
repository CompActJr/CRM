import { NEGOCIO_PERDIDO_INTERACAO_PREFIX } from '../config/constants.js'
import prisma from '../lib/prisma.js'
import { buildLeadUsuarioWhere, parseUsuarioIdFilter } from '../utils/usuarioFilter.js'

const MS_PER_DAY = 1000 * 60 * 60 * 24
const MS_PER_HOUR = 1000 * 60 * 60
const LEAD_DESQUALIFICADO_PREFIX = 'Lead desqualificado no funil.'

export const registrarEntradaEtapa = async (tx, negocioId, etapaFunilId, entradaEm = new Date()) => {
  return tx.negocioEtapaHistorico.create({
    data: {
      negocioId,
      etapaFunilId,
      entradaEm,
    },
  })
}

export const registrarMudancaEtapa = async (
  tx,
  negocioId,
  novaEtapaFunilId,
  momento = new Date()
) => {
  const etapaAberta = await tx.negocioEtapaHistorico.findFirst({
    where: { negocioId, saidaEm: null },
    orderBy: { entradaEm: 'desc' },
  })

  if (etapaAberta) {
    if (etapaAberta.etapaFunilId === novaEtapaFunilId) return
    await tx.negocioEtapaHistorico.update({
      where: { id: etapaAberta.id },
      data: { saidaEm: momento },
    })
  }

  await registrarEntradaEtapa(tx, negocioId, novaEtapaFunilId, momento)
}

export const registrarSaidaEtapa = async (tx, negocioId, momento = new Date()) => {
  const etapaAberta = await tx.negocioEtapaHistorico.findFirst({
    where: { negocioId, saidaEm: null },
    orderBy: { entradaEm: 'desc' },
  })

  if (!etapaAberta) return null

  return tx.negocioEtapaHistorico.update({
    where: { id: etapaAberta.id },
    data: { saidaEm: momento },
  })
}

const roundedDays = (milliseconds) => Number((milliseconds / MS_PER_DAY).toFixed(1))

const formatDuration = (milliseconds) => {
  if (milliseconds === null || milliseconds === undefined) return '—'
  if (milliseconds < MS_PER_DAY) {
    return `${Math.round(milliseconds / MS_PER_HOUR).toLocaleString('pt-BR')} h`
  }
  return `${roundedDays(milliseconds).toLocaleString('pt-BR', { minimumFractionDigits: 1 })} dias`
}

const median = (values) => {
  if (values.length === 0) return null
  const ordered = [...values].sort((a, b) => a - b)
  const middle = Math.floor(ordered.length / 2)
  return ordered.length % 2 === 0
    ? (ordered[middle - 1] + ordered[middle]) / 2
    : ordered[middle]
}

const medianDays = (values) => {
  const value = median(values)
  return value === null ? null : Number(value.toFixed(1))
}

const meanDays = (values) => values.length === 0
  ? null
  : Number((values.reduce((total, value) => total + value, 0) / values.length).toFixed(1))

const normalizedName = (value) => value
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLowerCase()
  .replace(/[^a-z0-9]/g, '')

const isLossStage = (stage) => normalizedName(stage.nome).includes('perdid')
const isSuccessStage = (stage) => {
  const name = normalizedName(stage.nome)
  return ['fechado', 'posvenda', 'ganho', 'vendido'].some((term) => name.includes(term))
}

const getDurationMs = (record, now) => {
  const end = record.saidaEm?.getTime() ?? now
  return Math.max(0, end - record.entradaEm.getTime())
}

const toHistoryRecord = (record, entityType, entityId, leadId) => ({
  entityType,
  entityId,
  leadId,
  stageId: record.etapaFunilId,
  stageName: record.etapaFunil.nome,
  entradaEm: record.entradaEm,
  saidaEm: record.saidaEm,
})

const isInPeriod = (date, periodStart, periodEnd) =>
  Boolean(date) && (!periodStart || date >= periodStart) && (!periodEnd || date <= periodEnd)

const markPeriodEvents = (record, periodStart, periodEnd) => {
  const entradaNoPeriodo = isInPeriod(record.entradaEm, periodStart, periodEnd)
  const saidaNoPeriodo = isInPeriod(record.saidaEm, periodStart, periodEnd)
  return { ...record, entradaNoPeriodo, saidaNoPeriodo, ocorreuNoPeriodo: entradaNoPeriodo || saidaNoPeriodo }
}

const createEntityStageGroups = (records, now, stages) => {
  const groupsByStage = new Map(stages.map((stage) => [stage.id, new Map()]))

  for (const record of records) {
    const stageGroups = groupsByStage.get(record.stageId)
    if (!stageGroups) continue
    const key = `${record.entityType}:${record.entityId}`
    let group = stageGroups.get(key)
    if (!group) {
      group = {
        entityType: record.entityType,
        entityId: record.entityId,
        leadId: record.leadId,
        lostAtStage: null,
        closedDurations: [],
      }
      stageGroups.set(key, group)
    }

    const durationMs = getDurationMs(record, now)
    if (record.saidaEm && record.saidaNoPeriodo) group.closedDurations.push(durationMs)
  }

  return groupsByStage
}

const percent = (count, total) => total > 0 ? Number(((count / total) * 100).toFixed(1)) : null

const summarizeStage = ({ stage, groups, currentStageItems, records, nextStage, cohortLeadIds, alertDays }) => {
  const items = [...groups.values()]
  const completedItems = items.filter((item) => item.closedDurations.length > 0)
  const completedMs = completedItems.map((item) =>
    item.closedDurations.reduce((sum, duration) => sum + duration, 0))
  const currentItems = currentStageItems
  const isTerminal = isLossStage(stage) || isSuccessStage(stage)
  const stalledItems = isTerminal ? [] : currentItems
  const completedDays = completedMs.map((duration) => duration / MS_PER_DAY)
  const currentMs = stalledItems.map((item) => item.currentDurationMs)
  const periodIds = new Set(items.map((item) => `${item.entityType}:${item.entityId}`))
  const volume = completedMs.length + currentItems.length
  const advancedIds = new Set()
  if (nextStage && !isLossStage(nextStage)) {
    for (const record of records) {
      if (record.stageId !== nextStage.id || !record.entradaNoPeriodo) continue
      if (stage.ordem <= 3) {
        if (cohortLeadIds.has(record.leadId)) advancedIds.add(`Lead:${record.leadId}`)
      } else {
        advancedIds.add(`Negócio:${record.entityId}`)
      }
    }
  }
  const advancedCount = [...advancedIds].filter((id) => periodIds.has(id)).length
  const lostCount = items.filter((item) => item.lostAtStage === stage.id).length
  const averageMs = completedMs.length > 0
    ? completedMs.reduce((sum, duration) => sum + duration, 0) / completedMs.length
    : null
  const medianMs = median(completedMs)
  const maxMs = completedMs.length > 0 ? Math.max(...completedMs) : null
  const medianCurrentMs = median(currentMs)
  const averageCurrentMs = currentMs.length > 0
    ? currentMs.reduce((sum, duration) => sum + duration, 0) / currentMs.length
    : null
  const maxCurrentMs = currentMs.length > 0 ? Math.max(...currentMs) : null

  return {
    etapa: stage.nome,
    etapaId: stage.id,
    ordem: stage.ordem,
    terminal: isTerminal,
    volume,
    concluidas: completedMs.length,
    permanecemNelaHoje: currentItems.length,
    parados: stalledItems.length,
    estagnados: stalledItems.filter((item) => item.currentDurationMs >= alertDays * MS_PER_DAY).length,
    limiteAlertaDias: alertDays,
    diasMedio: meanDays(completedDays),
    diasMediano: medianDays(completedDays),
    diasMaximo: completedMs.length > 0 ? roundedDays(Math.max(...completedMs)) : null,
    diasMedioParado: averageCurrentMs === null ? null : roundedDays(averageCurrentMs),
    diasMedianoParado: medianCurrentMs === null ? null : roundedDays(medianCurrentMs),
    diasMaximoParado: maxCurrentMs === null ? null : roundedDays(maxCurrentMs),
    tempoMedioFormatado: formatDuration(averageMs),
    tempoMedianoFormatado: formatDuration(medianMs),
    tempoMaximoFormatado: formatDuration(maxMs),
    tempoMedioParadoFormatado: formatDuration(averageCurrentMs),
    tempoMedianoParadoFormatado: formatDuration(medianCurrentMs),
    tempoMaximoParadoFormatado: formatDuration(maxCurrentMs),
    avancaram: advancedCount,
    taxaAvanco: percent(advancedCount, volume),
    perdidos: lostCount,
    taxaPerda: percent(lostCount, volume),
    gargaloScore: 0,
    gargalo: false,
  }
}

const buildDetail = ({ entity, entityType, leadHistory, negocioHistory, stages, now, alertDays, isCurrentItem }) => {
  const histories = entityType === 'Lead'
    ? leadHistory
    : [...leadHistory, ...negocioHistory]
  const currentStageDefinition = stages.find((stage) => stage.id === entity.etapaFunilId)
  const hasOpenCurrentStageHistory = histories.some((record) => (
    record.stageId === entity.etapaFunilId && !record.saidaEm
  ))
  if (isCurrentItem && currentStageDefinition
    && !isLossStage(currentStageDefinition) && !isSuccessStage(currentStageDefinition)
    && !hasOpenCurrentStageHistory) {
    const fallbackEntry = entityType === 'Lead'
      ? entity.createdAt ?? entity.dataCadastro
      : entity.dataCriacao ?? entity.createdAt
    if (fallbackEntry) {
      histories.push({
        stageId: entity.etapaFunilId,
        stageName: entity.etapaFunil.nome,
        entradaEm: fallbackEntry,
        saidaEm: null,
      })
    }
  }
  const hasHistory = histories.length > 0
  const porEtapa = {}
  let totalMs = 0
  let currentMs = null
  let currentStage = null

  for (const stage of stages) {
    const stageRecords = histories.filter((record) => record.stageId === stage.id)
    if (stageRecords.length === 0) continue
    const stageMs = stageRecords.reduce((sum, record) => sum + getDurationMs(record, now), 0)
    totalMs += stageMs
    const latestOpen = stageRecords
      .filter((record) => !record.saidaEm)
      .sort((a, b) => b.entradaEm - a.entradaEm)[0]
    const isCurrentStage = latestOpen && entity.etapaFunilId === stage.id
    const activeMs = isCurrentStage && !isLossStage(stage) && !isSuccessStage(stage)
      ? getDurationMs(latestOpen, now)
      : null
    if (activeMs !== null && activeMs > (currentMs ?? -1)) {
      currentMs = activeMs
      currentStage = stage.nome
    }
    porEtapa[stage.nome] = {
      dias: roundedDays(stageMs),
      formatado: formatDuration(stageMs),
      atual: Boolean(isCurrentStage),
    }
  }

  const nome = entityType === 'Lead' ? entity.nome : entity.titulo
  return {
    id: entity.id,
    tipo: entityType,
    nome,
    empresa: entity.empresa ?? entity.lead?.empresa ?? null,
    leadId: entityType === 'Lead' ? entity.id : entity.leadId,
    leadNome: entityType === 'Lead' ? entity.nome : entity.lead?.nome ?? null,
    etapaAtual: entity.etapaFunil.nome,
    dataCriacao: (entity.dataCriacao ?? entity.dataCadastro).toISOString(),
    porEtapa,
    totalDias: hasHistory ? roundedDays(totalMs) : null,
    totalFormatado: hasHistory ? formatDuration(totalMs) : '—',
    paradoDias: currentMs === null ? null : roundedDays(currentMs),
    paradoFormatado: currentMs === null ? '—' : formatDuration(currentMs),
    etapaParada: currentStage,
    estagnado: currentMs !== null && currentMs >= alertDays * MS_PER_DAY,
  }
}

const getWhereClauses = (query) => {
  if (query.leadWhere || query.negocioWhere) {
    return { leadWhere: query.leadWhere ?? {}, negocioWhere: query.negocioWhere ?? {} }
  }

  const usuarioId = parseUsuarioIdFilter(query)
  const leadAttributes = query.lead?.is ?? query.lead ?? {}
  const leadWhere = {
    ...buildLeadUsuarioWhere(usuarioId),
    ...leadAttributes,
  }
  const negocioWhere = {
    ...(usuarioId ? { responsaveis: { some: { id: usuarioId } } } : {}),
    ...(Object.keys(leadAttributes).length > 0 ? { lead: { is: leadAttributes } } : {}),
  }
  return { leadWhere, negocioWhere }
}

export const calcularAnaliseGargalosPorEtapa = async (query = {}) => {
  const alertDays = Number(query.limiteAlertaDias) > 0 ? Number(query.limiteAlertaDias) : 7
  const { leadWhere, negocioWhere } = getWhereClauses(query)
  const currentLeadWhere = query.currentLeadWhere ?? leadWhere
  const currentNegocioWhere = query.currentNegocioWhere ?? negocioWhere
  const periodStart = query.periodStart ?? query.dataInicio ?? null
  const periodEnd = query.periodEnd ?? query.dataFim ?? null
  const [stages, leads, negocios, currentLeads, currentNegocios, lossInteractions] = await Promise.all([
    prisma.etapaFunil.findMany({ orderBy: { ordem: 'asc' } }),
    prisma.lead.findMany({
      where: leadWhere,
      include: {
        etapaFunil: { select: { id: true, nome: true, ordem: true } },
        historicoEtapas: {
          include: { etapaFunil: { select: { nome: true } } },
          orderBy: { entradaEm: 'asc' },
        },
      },
    }),
    prisma.negocio.findMany({
      where: negocioWhere,
      include: {
        etapaFunil: { select: { id: true, nome: true, ordem: true } },
        historicoEtapas: {
          include: { etapaFunil: { select: { nome: true } } },
          orderBy: { entradaEm: 'asc' },
        },
        lead: {
          include: {
            etapaFunil: { select: { id: true, nome: true, ordem: true } },
            historicoEtapas: {
              include: { etapaFunil: { select: { nome: true } } },
              orderBy: { entradaEm: 'asc' },
            },
          },
        },
      },
    }),
    prisma.lead.findMany({
      where: currentLeadWhere,
      select: {
        id: true,
        etapaFunilId: true,
        createdAt: true,
        historicoEtapas: {
          where: { saidaEm: null },
          orderBy: { entradaEm: 'desc' },
          take: 1,
          select: { entradaEm: true },
        },
      },
    }),
    prisma.negocio.findMany({
      where: currentNegocioWhere,
      select: {
        id: true,
        etapaFunilId: true,
        dataCriacao: true,
        historicoEtapas: {
          where: { saidaEm: null },
          orderBy: { entradaEm: 'desc' },
          take: 1,
          select: { entradaEm: true },
        },
      },
    }),
    prisma.interacao.findMany({
      where: {
        tipo: 'Registro',
        dataInteracao: {
          ...(periodStart ? { gte: periodStart } : {}),
          ...(periodEnd ? { lte: periodEnd } : {}),
        },
        OR: [
          { descricao: { startsWith: LEAD_DESQUALIFICADO_PREFIX }, lead: { is: leadWhere } },
          { descricao: { startsWith: NEGOCIO_PERDIDO_INTERACAO_PREFIX }, negocio: { is: negocioWhere } },
        ],
      },
      select: {
        leadId: true,
        negocioId: true,
        dataInteracao: true,
        descricao: true,
      },
    }),
  ])
  const now = Date.now()
  const leadStageIds = new Set(stages.filter((stage) => stage.ordem <= 3).map((stage) => stage.id))
  const negocioStageIds = new Set(stages.filter((stage) => stage.ordem >= 4).map((stage) => stage.id))
  const leadHistoryById = new Map()
  const relatedLeadsById = new Map(leads.map((lead) => [lead.id, lead]))
  for (const lead of leads) {
    leadHistoryById.set(lead.id, lead.historicoEtapas.filter((record) => leadStageIds.has(record.etapaFunilId)))
  }
  for (const negocio of negocios) {
    if (!relatedLeadsById.has(negocio.lead.id)) relatedLeadsById.set(negocio.lead.id, negocio.lead)
    if (!leadHistoryById.has(negocio.lead.id)) {
      leadHistoryById.set(
        negocio.lead.id,
        negocio.lead.historicoEtapas.filter((record) => leadStageIds.has(record.etapaFunilId))
      )
    }
  }
  const cohortLeadIds = new Set(leadHistoryById.keys())

  const allLeadRecords = [...leadHistoryById.entries()].flatMap(([leadId, history]) => history.map((record) =>
    toHistoryRecord(record, 'Lead', leadId, leadId)))
  const allNegocioRecords = negocios.flatMap((negocio) => negocio.historicoEtapas
    .filter((record) => negocioStageIds.has(record.etapaFunilId))
    .map((record) => toHistoryRecord(record, 'Negócio', negocio.id, negocio.leadId)))
  const allRecords = [...allLeadRecords, ...allNegocioRecords]
  const records = allRecords
    .filter((record) => isInPeriod(record.entradaEm, periodStart, periodEnd)
      || isInPeriod(record.saidaEm, periodStart, periodEnd))
    .map((record) => markPeriodEvents(record, periodStart, periodEnd))
  const groupsByStage = createEntityStageGroups(records, now, stages)
  const historyByEntity = new Map()
  for (const record of allRecords) {
    const key = `${record.entityType}:${record.entityId}`
    const history = historyByEntity.get(key) ?? []
    history.push(record)
    historyByEntity.set(key, history)
  }
  const lossStageKeys = new Set()
  const lossEntityKeys = new Set()
  const historicalEntitiesByKey = new Map([
    ...[...relatedLeadsById.entries()].map(([leadId, lead]) => [`Lead:${leadId}`, lead]),
    ...negocios.map((negocio) => [`Negócio:${negocio.id}`, negocio]),
  ])
  for (const interaction of lossInteractions) {
    const isLeadLoss = interaction.descricao.startsWith(LEAD_DESQUALIFICADO_PREFIX)
    const isBusinessLoss = interaction.descricao.startsWith(NEGOCIO_PERDIDO_INTERACAO_PREFIX)
    const entityType = isLeadLoss ? 'Lead' : isBusinessLoss ? 'Negócio' : null
    const entityId = isLeadLoss ? interaction.leadId : isBusinessLoss ? interaction.negocioId : null
    if (!entityType || entityId === null) continue

    const key = `${entityType}:${entityId}`
    const interactionTime = interaction.dataInteracao.getTime()
    const stageAtLoss = (historyByEntity.get(key) ?? [])
      .filter((record) => record.entradaEm.getTime() <= interactionTime
        && (!record.saidaEm || record.saidaEm.getTime() >= interactionTime - 10_000))
      .sort((a, b) => b.entradaEm - a.entradaEm)[0]
    const stageIdAtLoss = stageAtLoss?.stageId ?? historicalEntitiesByKey.get(key)?.etapaFunilId
    if (!stageIdAtLoss) continue
    lossStageKeys.add(`${key}:${stageIdAtLoss}`)
    lossEntityKeys.add(key)
  }
  const currentItemsByStage = new Map(stages.map((stage) => [stage.id, []]))
  const addCurrentItems = (entities, entityType, allowedStageIds, createdAtField) => {
    for (const entity of entities) {
      if (!allowedStageIds.has(entity.etapaFunilId)) continue
      const entry = entity.historicoEtapas?.[0]?.entradaEm ?? entity[createdAtField]
      const currentDurationMs = Math.max(0, now - entry.getTime())
      currentItemsByStage.get(entity.etapaFunilId).push({
        entityType,
        entityId: entity.id,
        currentDurationMs,
      })
    }
  }
  addCurrentItems(currentLeads, 'Lead', leadStageIds, 'createdAt')
  addCurrentItems(
    currentNegocios.filter((negocio) => {
      const stage = stages.find((item) => item.id === negocio.etapaFunilId)
      return stage && !isLossStage(stage)
    }),
    'Negócio',
    negocioStageIds,
    'dataCriacao'
  )

  const nextStageById = new Map(stages.map((stage) => [
    stage.id,
    stages.find((candidate) => candidate.ordem === stage.ordem + 1) ?? null,
  ]))
  const stageStats = stages.map((stage) => {
    const groups = groupsByStage.get(stage.id) ?? new Map()
    for (const item of groups.values()) {
      const key = `${item.entityType}:${item.entityId}`
      if (lossStageKeys.has(`${key}:${stage.id}`)) item.lostAtStage = stage.id
    }
    return summarizeStage({
      stage,
      groups,
      currentStageItems: currentItemsByStage.get(stage.id) ?? [],
      records,
      nextStage: nextStageById.get(stage.id),
      cohortLeadIds,
      alertDays,
    })
  })

  const activeStages = stageStats.filter((item) => !item.terminal && (item.volume > 0 || item.parados > 0))
  const maxTime = Math.max(0, ...activeStages.map((item) => Math.max(item.diasMedio ?? 0, item.diasMedioParado ?? 0)))
  const maxStalled = Math.max(0, ...activeStages.map((item) => item.parados))
  const maxLossRate = Math.max(0, ...activeStages.map((item) => item.taxaPerda ?? 0))
  for (const stage of stageStats) {
    if (stage.terminal || (stage.volume === 0 && stage.parados === 0)) continue
    const timeScore = maxTime > 0 ? Math.max(stage.diasMedio ?? 0, stage.diasMedioParado ?? 0) / maxTime : 0
    const accumulationScore = maxStalled > 0 ? stage.parados / maxStalled : 0
    const lossScore = maxLossRate > 0 ? (stage.taxaPerda ?? 0) / maxLossRate : 0
    stage.gargaloScore = Number((((timeScore + accumulationScore + lossScore) / 3) * 100).toFixed(1))
  }
  const highestScore = Math.max(0, ...activeStages.map((item) => item.gargaloScore))
  if (highestScore > 0) {
    for (const stage of activeStages) stage.gargalo = stage.gargaloScore === highestScore
  }

  const currentLeadIds = new Set(currentLeads.map((lead) => lead.id))
  const currentNegocioIds = new Set(currentNegocios.map((negocio) => negocio.id))
  const detailLeadIds = new Set([
    ...currentLeadIds,
    ...records.filter((record) => record.entityType === 'Lead').map((record) => record.entityId),
    ...[...lossEntityKeys]
      .filter((key) => key.startsWith('Lead:'))
      .map((key) => Number(key.slice('Lead:'.length))),
  ])
  const detailNegocioIds = new Set([
    ...currentNegocioIds,
    ...records.filter((record) => record.entityType === 'Negócio').map((record) => record.entityId),
    ...[...lossEntityKeys]
      .filter((key) => key.startsWith('Negócio:'))
      .map((key) => Number(key.slice('Negócio:'.length))),
  ])
  const detalhes = [
    ...leads.filter((lead) => detailLeadIds.has(lead.id)).map((lead) => buildDetail({
      entity: lead,
      entityType: 'Lead',
      leadHistory: (leadHistoryById.get(lead.id) ?? []).map((record) => toHistoryRecord(record, 'Lead', lead.id, lead.id)),
      negocioHistory: [],
      stages,
      now,
      alertDays,
      isCurrentItem: currentLeadIds.has(lead.id),
    })),
    ...negocios.filter((negocio) => detailNegocioIds.has(negocio.id)).map((negocio) => buildDetail({
      entity: negocio,
      entityType: 'Negócio',
      leadHistory: (leadHistoryById.get(negocio.lead.id) ?? []).map((record) => toHistoryRecord(record, 'Lead', negocio.lead.id, negocio.lead.id)),
      negocioHistory: negocio.historicoEtapas
        .filter((record) => negocioStageIds.has(record.etapaFunilId))
        .map((record) => toHistoryRecord(record, 'Negócio', negocio.id, negocio.leadId)),
      stages,
      now,
      alertDays,
      isCurrentItem: currentNegocioIds.has(negocio.id),
    })),
  ].sort((a, b) => Number(b.estagnado) - Number(a.estagnado)
    || (b.paradoDias ?? -1) - (a.paradoDias ?? -1)
    || b.totalDias - a.totalDias)

  return {
    tempoMedioPorEtapa: stageStats,
    etapaGargalo: stageStats.find((stage) => stage.gargalo)?.etapa ?? null,
    detalhesPorItem: detalhes,
    limiteAlertaDias: alertDays,
  }
}

export const calcularTempoMedioPorEtapa = async (query = {}) => {
  const analise = await calcularAnaliseGargalosPorEtapa(query)
  return Object.fromEntries(analise.tempoMedioPorEtapa.map((stage) => [stage.etapa, stage.diasMedio]))
}
