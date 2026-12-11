import {
  ErrorMessages,
  LEAD_DESQUALIFICADO_INTERACAO_PREFIX,
  NEGOCIO_PERDIDO_INTERACAO_PREFIX,
} from '../config/constants.js'
import prisma from '../lib/prisma.js'
import { formatCurrencyBr } from '../utils/currency.js'
import { parseDateInput, parseDateTimeInput } from '../utils/date.js'
import { buildRelatorioExcelBuffer } from '../utils/relatorioExcel.js'
import { buildRelatorioPdfBuffer } from '../utils/relatorioPdf.js'
import { buildLeadUsuarioWhere } from '../utils/usuarioFilter.js'
import { getEtapasPosVendaIds } from './etapas.service.js'
import { calcularAnaliseGargalosPorEtapa } from './negocioEtapaHistorico.service.js'
import { getMetasDashboardStats, normalizeTipoMeta } from './metas.service.js'
import { getTermometroMej } from './dashboard.service.js'

const TipoMetaLabels = {
  LEADS: 'Meta de Leads Mapeados',
  ENTRADAS_CONTATO: 'Meta de Entradas de Contato',
  DIAGNOSTICOS: 'Meta de Diagnósticos Marcados',
}

const SaoPauloDateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Sao_Paulo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

const getDateKeyInSaoPaulo = (date) => {
  const parts = Object.fromEntries(
    SaoPauloDateFormatter.formatToParts(date).map(({ type, value }) => [type, value])
  )
  return `${parts.year}-${parts.month}-${parts.day}`
}

const formatDateKeyBr = (dateKey) => dateKey.split('-').reverse().join('/')

const getLossPeriodBuckets = (dataInicio, dataFim) => {
  const start = new Date(`${dataInicio}T12:00:00Z`)
  const end = new Date(`${dataFim}T12:00:00Z`)
  const dayCount = Math.floor((end.getTime() - start.getTime()) / 86400000) + 1

  if (dayCount <= 31) {
    return {
      agrupamento: 'dia',
      buckets: Array.from({ length: dayCount }, (_unused, index) => {
        const date = new Date(start)
        date.setUTCDate(date.getUTCDate() + index)
        const key = date.toISOString().slice(0, 10)
        return { chave: key, periodo: formatDateKeyBr(key), quantidade: 0 }
      }),
    }
  }

  const buckets = []
  const cursor = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), 1, 12))
  const lastMonth = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), 1, 12))
  const formatter = new Intl.DateTimeFormat('pt-BR', {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  })

  while (cursor <= lastMonth) {
    const key = cursor.toISOString().slice(0, 7)
    buckets.push({
      chave: key,
      periodo: formatter.format(cursor),
      quantidade: 0,
    })
    cursor.setUTCMonth(cursor.getUTCMonth() + 1)
  }

  return { agrupamento: 'mes', buckets }
}

const toRatePercent = (count, total) =>
  total > 0 ? Number(((count / total) * 100).toFixed(1)) : 0

const formatCanalProspeccaoLabel = (forma, canalMensagem) => {
  const f = String(forma ?? '').trim()
  const c = String(canalMensagem ?? '').trim()
  if (!f) return 'Não informado'
  return c ? `${f} (${c})` : f
}

const resolveStageAtTimestamp = (historico = [], fallbackEtapaId, timestamp, etapasPorId) => {
  const targetMs = timestamp.getTime()
  const match = [...historico]
    .filter(
      (record) =>
        record.entradaEm.getTime() <= targetMs &&
        (!record.saidaEm || record.saidaEm.getTime() >= targetMs - 10_000)
    )
    .sort((a, b) => b.entradaEm - a.entradaEm)[0]

  const etapa = etapasPorId.get(match?.etapaFunilId ?? fallbackEtapaId)
  return {
    etapa: etapa?.nome ?? 'Não identificada',
    ordem: etapa?.ordem ?? 99,
  }
}

const extractMotivoFromDescricao = (descricao, prefix, fallbackMotivo) => {
  if (typeof descricao === 'string' && descricao.startsWith(prefix)) {
    const parsed = descricao.slice(prefix.length).trim()
    if (parsed) return parsed
  }
  return fallbackMotivo?.trim() || 'Motivo não informado'
}

const getTopCounterEntry = (counterMap) => {
  let topName = null
  let topCount = 0
  for (const [name, count] of counterMap.entries()) {
    if (count > topCount || (count === topCount && topName && name.localeCompare(topName, 'pt-BR') < 0)) {
      topName = name
      topCount = count
    }
  }
  return topName ? { nome: topName, quantidade: topCount } : null
}

const buildLossAndDisqualificationStats = (
  historicoPerdasNegocio,
  historicoDesqualificacoesLead,
  filters,
  etapasPorId
) => {
  const { agrupamento, buckets } = getLossPeriodBuckets(filters.dataInicioStr, filters.dataFimStr)
  const bucketByKey = new Map(
    buckets.map((bucket) => [
      bucket.chave,
      { ...bucket, negocios: 0, leads: 0, quantidade: 0 },
    ])
  )

  const ultimaPerdaPorNegocio = new Map()
  for (const registro of historicoPerdasNegocio) {
    if (registro.negocioId === null || registro.negocioId === undefined) continue
    const atual = ultimaPerdaPorNegocio.get(registro.negocioId)
    if (!atual || registro.dataInteracao >= atual.dataInteracao) {
      ultimaPerdaPorNegocio.set(registro.negocioId, registro)
    }
  }

  const ultimaDesqualificacaoPorLead = new Map()
  for (const registro of historicoDesqualificacoesLead) {
    if (registro.leadId === null || registro.leadId === undefined) continue
    const atual = ultimaDesqualificacaoPorLead.get(registro.leadId)
    if (!atual || registro.dataInteracao >= atual.dataInteracao) {
      ultimaDesqualificacaoPorLead.set(registro.leadId, registro)
    }
  }

  const perdasNegocio = [...ultimaPerdaPorNegocio.values()]
  const desqualificacoesLead = [...ultimaDesqualificacaoPorLead.values()]
  const totalPerdasGerais = perdasNegocio.length + desqualificacoesLead.length

  const motivosMap = new Map()
  const motivosLeadsMap = new Map()
  const motivosNegociosMap = new Map()
  const etapasMap = new Map()

  const ensureMotivoEntry = (motivo) => {
    if (!motivosMap.has(motivo)) {
      motivosMap.set(motivo, {
        motivo,
        leads: 0,
        negocios: 0,
        quantidade: 0,
        etapasCounts: new Map(),
      })
    }
    return motivosMap.get(motivo)
  }

  const ensureEtapaEntry = (etapa, ordem) => {
    if (!etapasMap.has(etapa)) {
      etapasMap.set(etapa, {
        etapa,
        ordem,
        leads: 0,
        negocios: 0,
        total: 0,
        motivosCounts: new Map(),
      })
    }
    return etapasMap.get(etapa)
  }

  const recordLossEvent = ({ tipo, motivo, etapaInfo, dataInteracao }) => {
    const dataKey = getDateKeyInSaoPaulo(dataInteracao)
    const chave = agrupamento === 'dia' ? dataKey : dataKey.slice(0, 7)
    const bucket = bucketByKey.get(chave)
    if (bucket) {
      bucket.quantidade += 1
      if (tipo === 'lead') bucket.leads += 1
      else bucket.negocios += 1
    }

    const motivoEntry = ensureMotivoEntry(motivo)
    motivoEntry.quantidade += 1
    if (tipo === 'lead') {
      motivoEntry.leads += 1
      motivosLeadsMap.set(motivo, (motivosLeadsMap.get(motivo) ?? 0) + 1)
    } else {
      motivoEntry.negocios += 1
      motivosNegociosMap.set(motivo, (motivosNegociosMap.get(motivo) ?? 0) + 1)
    }
    motivoEntry.etapasCounts.set(
      etapaInfo.etapa,
      (motivoEntry.etapasCounts.get(etapaInfo.etapa) ?? 0) + 1
    )

    const etapaEntry = ensureEtapaEntry(etapaInfo.etapa, etapaInfo.ordem)
    etapaEntry.total += 1
    if (tipo === 'lead') etapaEntry.leads += 1
    else etapaEntry.negocios += 1
    etapaEntry.motivosCounts.set(motivo, (etapaEntry.motivosCounts.get(motivo) ?? 0) + 1)
  }

  let valorPerdidoEstimado = 0
  for (const registro of perdasNegocio) {
    const motivo = extractMotivoFromDescricao(
      registro.descricao,
      NEGOCIO_PERDIDO_INTERACAO_PREFIX,
      registro.negocio?.motivoPerda?.nome ?? registro.negocio?.motivoPerdaNome
    )
    const etapaInfo = resolveStageAtTimestamp(
      registro.negocio?.historicoEtapas ?? [],
      registro.negocio?.etapaFunilId,
      registro.dataInteracao,
      etapasPorId
    )
    valorPerdidoEstimado += Number(registro.negocio?.valorEstimado ?? 0)
    recordLossEvent({
      tipo: 'negocio',
      motivo,
      etapaInfo,
      dataInteracao: registro.dataInteracao,
    })
  }

  for (const registro of desqualificacoesLead) {
    const motivo = extractMotivoFromDescricao(
      registro.descricao,
      LEAD_DESQUALIFICADO_INTERACAO_PREFIX,
      registro.lead?.motivoPerda?.nome ?? registro.lead?.motivoPerdaNome
    )
    const etapaInfo = resolveStageAtTimestamp(
      registro.lead?.historicoEtapas ?? [],
      registro.lead?.etapaFunilId,
      registro.dataInteracao,
      etapasPorId
    )
    recordLossEvent({
      tipo: 'lead',
      motivo,
      etapaInfo,
      dataInteracao: registro.dataInteracao,
    })
  }

  const perdasPorMotivo = [...motivosMap.values()]
    .sort((a, b) => b.quantidade - a.quantidade || a.motivo.localeCompare(b.motivo, 'pt-BR'))
    .map((item) => {
      const topEtapa = getTopCounterEntry(item.etapasCounts)
      return {
        motivo: item.motivo,
        leads: item.leads,
        negocios: item.negocios,
        quantidade: item.quantidade,
        percentual: toRatePercent(item.quantidade, totalPerdasGerais),
        etapaPrincipal: topEtapa?.nome ?? null,
      }
    })

  const porEtapa = [...etapasMap.values()]
    .sort((a, b) => b.total - a.total || a.ordem - b.ordem)
    .map((item) => {
      const topMotivo = getTopCounterEntry(item.motivosCounts)
      return {
        etapa: item.etapa,
        ordem: item.ordem,
        leads: item.leads,
        negocios: item.negocios,
        total: item.total,
        percentual: toRatePercent(item.total, totalPerdasGerais),
        principalMotivo: topMotivo?.nome ?? null,
      }
    })

  const topMotivoLeads = getTopCounterEntry(motivosLeadsMap)
  const topMotivoNegocios = getTopCounterEntry(motivosNegociosMap)
  const topMotivoGeral = perdasPorMotivo[0] ?? null
  const etapaCritica = porEtapa[0] ?? null

  return {
    perdasNoPeriodo: perdasNegocio.length,
    desqualificacoesNoPeriodo: desqualificacoesLead.length,
    totalPerdasGerais,
    agrupamentoPerdas: agrupamento,
    perdasPorPeriodo: [...bucketByKey.values()]
      .filter((item) => item.quantidade > 0)
      .map(({ periodo, leads, negocios, quantidade }) => ({
        periodo,
        leads,
        negocios,
        quantidade,
      })),
    perdasPorMotivo,
    analiseDesqualificacoes: {
      total: totalPerdasGerais,
      totalLeads: desqualificacoesLead.length,
      totalNegocios: perdasNegocio.length,
      percentualLeads: toRatePercent(desqualificacoesLead.length, totalPerdasGerais),
      percentualNegocios: toRatePercent(perdasNegocio.length, totalPerdasGerais),
      valorPerdidoEstimado,
      valorPerdidoEstimadoFormatado: formatCurrencyBr(valorPerdidoEstimado),
      principalMotivoGeral: topMotivoGeral
        ? {
            motivo: topMotivoGeral.motivo,
            quantidade: topMotivoGeral.quantidade,
            percentual: topMotivoGeral.percentual,
          }
        : null,
      principalMotivoLeads: topMotivoLeads
        ? {
            motivo: topMotivoLeads.nome,
            quantidade: topMotivoLeads.quantidade,
            percentual: toRatePercent(topMotivoLeads.quantidade, desqualificacoesLead.length),
          }
        : null,
      principalMotivoNegocios: topMotivoNegocios
        ? {
            motivo: topMotivoNegocios.nome,
            quantidade: topMotivoNegocios.quantidade,
            percentual: toRatePercent(topMotivoNegocios.quantidade, perdasNegocio.length),
          }
        : null,
      etapaCritica: etapaCritica
        ? {
            etapa: etapaCritica.etapa,
            total: etapaCritica.total,
            percentual: etapaCritica.percentual,
            principalMotivo: etapaCritica.principalMotivo,
          }
        : null,
      porEtapa,
    },
  }
}

const evaluateLeadConversionOutcomes = (lead, etapasPosVendaSet) => {
  const maxStageFromHistory = (lead.historicoEtapas ?? []).reduce(
    (max, item) => Math.max(max, item.etapaFunil?.ordem ?? 1),
    1
  )
  const currentOrdem = lead.etapaFunil?.ordem ?? 1
  const negocios = lead.negocios ?? []
  const viraramNegocio = negocios.length > 0
  const chegaramDiagnostico =
    Math.max(currentOrdem, maxStageFromHistory) >= 3 || viraramNegocio
  const fechado = negocios.some(
    (negocio) => !negocio.perdida && !negocio.motivoPerdaId && etapasPosVendaSet.has(negocio.etapaFunilId)
  )
  const perdidoDesqualificado =
    lead.status === 'Inativo' ||
    lead.motivoPerdaId !== null ||
    Boolean(lead.motivoPerdaNome) ||
    (!fechado && viraramNegocio && negocios.every((negocio) => negocio.perdida || negocio.motivoPerdaId !== null))

  return {
    chegaramDiagnostico,
    viraramNegocio,
    fechado,
    perdidoDesqualificado,
  }
}

const buildConversaoPorOrigem = (leadsPeriodo, etapasPosVendaSet) => {
  const groups = new Map()

  for (const lead of leadsPeriodo) {
    const origem = lead.origemMapeamento?.trim() || 'Não informada'
    if (!groups.has(origem)) {
      groups.set(origem, {
        origem,
        totalLeads: 0,
        chegaramDiagnostico: 0,
        viraramNegocio: 0,
        fechados: 0,
        perdidosDesqualificados: 0,
      })
    }
    const entry = groups.get(origem)
    const outcomes = evaluateLeadConversionOutcomes(lead, etapasPosVendaSet)
    entry.totalLeads += 1
    if (outcomes.chegaramDiagnostico) entry.chegaramDiagnostico += 1
    if (outcomes.viraramNegocio) entry.viraramNegocio += 1
    if (outcomes.fechado) entry.fechados += 1
    if (outcomes.perdidoDesqualificado) entry.perdidosDesqualificados += 1
  }

  return [...groups.values()]
    .map((entry) => ({
      ...entry,
      taxaDiagnostico: toRatePercent(entry.chegaramDiagnostico, entry.totalLeads),
      taxaNegocio: toRatePercent(entry.viraramNegocio, entry.totalLeads),
      taxaConversao: toRatePercent(entry.fechados, entry.totalLeads),
    }))
    .sort(
      (a, b) =>
        b.totalLeads - a.totalLeads ||
        b.taxaConversao - a.taxaConversao ||
        a.origem.localeCompare(b.origem, 'pt-BR')
    )
}

const buildConversaoPorCanalProspeccao = (
  leadsCanais,
  filters,
  entradaStageIds,
  diagnosticoStageIds,
  etapasPosVendaSet
) => {
  const entradaGroups = new Map()
  const diagnosticoGroups = new Map()

  const ensureCanalGroup = (map, canal) => {
    if (!map.has(canal)) {
      map.set(canal, {
        canal,
        total: 0,
        semRetorno: 0,
        avancaramDiagnostico: 0,
        viraramNegocio: 0,
        fechados: 0,
        perdidosDesqualificados: 0,
      })
    }
    return map.get(canal)
  }

  for (const lead of leadsCanais) {
    const registeredInPeriod =
      lead.dataCadastro >= filters.dataInicio && lead.dataCadastro <= filters.dataFim
    const histInPeriod = (lead.historicoEtapas ?? []).filter(
      (h) => h.entradaEm >= filters.dataInicioPerdas && h.entradaEm <= filters.dataFimPerdas
    )

    const entrouEmEntradaNoPeriodo =
      histInPeriod.some((h) => entradaStageIds.has(h.etapaFunilId)) ||
      (registeredInPeriod && Boolean(lead.formaContatoEntrada))

    const entrouEmDiagnosticoNoPeriodo =
      histInPeriod.some((h) => diagnosticoStageIds.has(h.etapaFunilId)) ||
      (registeredInPeriod && Boolean(lead.diagnosticoFormaProspeccao))

    if (!entrouEmEntradaNoPeriodo && !entrouEmDiagnosticoNoPeriodo) continue

    const outcomes = evaluateLeadConversionOutcomes(lead, etapasPosVendaSet)

    if (entrouEmEntradaNoPeriodo) {
      const ultimaEntradaHistorico = histInPeriod
        .filter((h) => entradaStageIds.has(h.etapaFunilId) && h.formaContato)
        .sort((a, b) => b.entradaEm - a.entradaEm)[0]

      const canalEntrada = formatCanalProspeccaoLabel(
        ultimaEntradaHistorico?.formaContato ?? lead.formaContatoEntrada,
        ultimaEntradaHistorico?.formaContato
          ? ultimaEntradaHistorico.canalMensagem
          : lead.canalMensagemEntrada
      )

      const entry = ensureCanalGroup(entradaGroups, canalEntrada)
      entry.total += 1
      if (lead.semRetornoContato) entry.semRetorno += 1
      if (outcomes.chegaramDiagnostico) entry.avancaramDiagnostico += 1
      if (outcomes.viraramNegocio) entry.viraramNegocio += 1
      if (outcomes.fechado) entry.fechados += 1
      if (outcomes.perdidoDesqualificado) entry.perdidosDesqualificados += 1
    }

    if (entrouEmDiagnosticoNoPeriodo) {
      const ultimaDiagHistorico = histInPeriod
        .filter((h) => diagnosticoStageIds.has(h.etapaFunilId) && h.formaContato)
        .sort((a, b) => b.entradaEm - a.entradaEm)[0]

      const canalDiag = formatCanalProspeccaoLabel(
        ultimaDiagHistorico?.formaContato ?? lead.diagnosticoFormaProspeccao,
        ultimaDiagHistorico?.formaContato
          ? ultimaDiagHistorico.canalMensagem
          : lead.diagnosticoCanalMensagem
      )

      const entry = ensureCanalGroup(diagnosticoGroups, canalDiag)
      entry.total += 1
      if (outcomes.viraramNegocio) entry.viraramNegocio += 1
      if (outcomes.fechado) entry.fechados += 1
      if (outcomes.perdidoDesqualificado) {
        entry.perdidosDesqualificados += 1
      }
    }
  }

  const porEntradaContato = [...entradaGroups.values()]
    .map((entry) => ({
      canal: entry.canal,
      total: entry.total,
      semRetorno: entry.semRetorno,
      avancaramDiagnostico: entry.avancaramDiagnostico,
      taxaDiagnostico: toRatePercent(entry.avancaramDiagnostico, entry.total),
      viraramNegocio: entry.viraramNegocio,
      taxaNegocio: toRatePercent(entry.viraramNegocio, entry.total),
      fechados: entry.fechados,
      taxaConversao: toRatePercent(entry.fechados, entry.total),
      perdidosDesqualificados: entry.perdidosDesqualificados,
    }))
    .sort((a, b) => b.total - a.total || b.taxaConversao - a.taxaConversao || a.canal.localeCompare(b.canal, 'pt-BR'))

  const porDiagnostico = [...diagnosticoGroups.values()]
    .map((entry) => ({
      canal: entry.canal,
      total: entry.total,
      viraramNegocio: entry.viraramNegocio,
      taxaNegocio: toRatePercent(entry.viraramNegocio, entry.total),
      fechados: entry.fechados,
      taxaConversao: toRatePercent(entry.fechados, entry.total),
      perdidosDesqualificados: entry.perdidosDesqualificados,
    }))
    .sort((a, b) => b.total - a.total || b.taxaConversao - a.taxaConversao || a.canal.localeCompare(b.canal, 'pt-BR'))

  return {
    porEntradaContato,
    porDiagnostico,
  }
}

const parseRelatorioFilters = (query) => {
  const dataInicio = parseDateInput(query.dataInicio)
  const dataFim = parseDateInput(query.dataFim)

  if (!dataInicio) {
    const error = new Error(
      query.dataInicio ? ErrorMessages.relatorioDatasInvalidas : ErrorMessages.relatorioDataInicioRequired
    )
    error.statusCode = 400
    throw error
  }

  if (!dataFim) {
    const error = new Error(
      query.dataFim ? ErrorMessages.relatorioDatasInvalidas : ErrorMessages.relatorioDataFimRequired
    )
    error.statusCode = 400
    throw error
  }

  if (dataInicio > dataFim) {
    const error = new Error(ErrorMessages.relatorioPeriodoInvalido)
    error.statusCode = 400
    throw error
  }

  const fimDoDia = new Date(dataFim)
  fimDoDia.setHours(23, 59, 59, 999)

  const dataInicioPerdas = parseDateTimeInput(`${query.dataInicio.trim()}T00:00`)
  const dataFimPerdas = parseDateTimeInput(`${query.dataFim.trim()}T23:59:59`)
  dataFimPerdas?.setMilliseconds(999)

  let usuarioId = null
  if (query.usuarioId && query.usuarioId !== 'todos') {
    const parsed = Number(query.usuarioId)
    if (!Number.isNaN(parsed) && parsed > 0) {
      usuarioId = parsed
    }
  }

  return {
    dataInicio,
    dataFim: fimDoDia,
    dataInicioPerdas,
    dataFimPerdas,
    dataInicioStr: query.dataInicio.trim(),
    dataFimStr: query.dataFim.trim(),
    usuarioId,
    tipoMeta: normalizeTipoMeta(query.tipoMeta),
    nomeLead: query.nomeLead?.trim() || null,
    empresa: query.empresa?.trim() || null,
    cidade: query.cidade?.trim() || null,
    nicho: query.nicho?.trim() || null,
    status: ['Ativo', 'Inativo'].includes(query.status) ? query.status : null,
    visualizacaoPerdas: ['apenas_perdas', 'sem_perdas'].includes(query.visualizacaoPerdas)
      ? query.visualizacaoPerdas
      : 'tudo',
    incluirTermometro:
      query.incluirTermometro === 'true' ||
      query.incluirTermometro === '1' ||
      query.incluirTermometro === true,
  }
}

const resolveResponsavelLabel = async (usuarioId) => {
  if (!usuarioId) {
    return 'Todos os responsáveis'
  }

  const usuario = await prisma.usuario.findUnique({
    where: { id: usuarioId },
    select: { nome: true },
  })

  return usuario?.nome ?? 'Responsável não encontrado'
}

const buildLeadReportFilterWhere = (filters) => ({
  ...buildLeadUsuarioWhere(filters.usuarioId),
  ...buildLeadAttributeWhere(filters),
})

const buildLeadWhere = (filters) => ({
  dataCadastro: {
    gte: filters.dataInicio,
    lte: filters.dataFim,
  },
  ...buildLeadReportFilterWhere(filters),
})

const buildLeadAttributeWhere = (filters, { includeStatus = true } = {}) => ({
  ...(filters.nomeLead ? { nome: { contains: filters.nomeLead, mode: 'insensitive' } } : {}),
  ...(filters.empresa ? { empresa: filters.empresa } : {}),
  ...(filters.cidade ? { cidade: filters.cidade } : {}),
  ...(filters.nicho ? { nicho: filters.nicho } : {}),
  ...(includeStatus && filters.status ? { status: filters.status } : {}),
})

const buildNegocioReportFilterWhere = (filters) => ({
  ...(filters.usuarioId ? { responsaveis: { some: { id: filters.usuarioId } } } : {}),
  ...(Object.keys(buildLeadAttributeWhere(filters)).length > 0
    ? { lead: { is: buildLeadAttributeWhere(filters) } }
    : {}),
})

const buildNegocioWhere = (filters) => ({
  dataCriacao: {
    gte: filters.dataInicio,
    lte: filters.dataFim,
  },
  ...buildNegocioReportFilterWhere(filters),
})

const buildInteracoesPerdasWhere = (filters) => ({
  tipo: 'Registro',
  descricao: { startsWith: NEGOCIO_PERDIDO_INTERACAO_PREFIX },
  dataInteracao: {
    gte: filters.dataInicioPerdas,
    lte: filters.dataFimPerdas,
  },
  negocio: {
    is: {
      ...(filters.usuarioId ? { responsaveis: { some: { id: filters.usuarioId } } } : {}),
      ...(Object.keys(buildLeadAttributeWhere(filters)).length > 0
        ? { lead: { is: buildLeadAttributeWhere(filters) } }
        : {}),
    },
  },
})

const buildInteracoesDesqualificacaoWhere = (filters) => ({
  tipo: 'Registro',
  descricao: { startsWith: LEAD_DESQUALIFICADO_INTERACAO_PREFIX },
  dataInteracao: {
    gte: filters.dataInicioPerdas,
    lte: filters.dataFimPerdas,
  },
  lead: {
    is: buildLeadReportFilterWhere(filters),
  },
})

const buildCurrentLeadWhere = (filters) => ({
  ...buildLeadAttributeWhere(filters, { includeStatus: false }),
  status: filters.status ?? 'Ativo',
  etapaFunil: { ordem: { lt: 4 } },
  ...buildLeadUsuarioWhere(filters.usuarioId),
  negocios: {
    none: {
      perdida: false,
      etapaFunil: { ordem: { gte: 4, lte: 6 } },
    },
  },
})

const buildCurrentNegocioWhere = (filters) => ({
  perdida: false,
  ...buildNegocioReportFilterWhere(filters),
})

const buildAnaliseGargalosPorEtapa = (filters) => calcularAnaliseGargalosPorEtapa({
  leadWhere: buildLeadReportFilterWhere(filters),
  negocioWhere: buildNegocioReportFilterWhere(filters),
  currentLeadWhere: buildCurrentLeadWhere(filters),
  currentNegocioWhere: buildCurrentNegocioWhere(filters),
  // Use as mesmas bordas no fuso de São Paulo usadas para filtrar as perdas.
  // dataInicio/dataFim são usadas por consultas de datas de calendário e podem
  // ser interpretadas no fuso do container (geralmente UTC).
  periodStart: filters.dataInicioPerdas,
  periodEnd: filters.dataFimPerdas,
  limiteAlertaDias: 7,
})

export const gerarRelatorio = async (query) => {
  const filters = parseRelatorioFilters(query)
  const leadWhere = buildLeadWhere(filters)
  const negocioWhere = buildNegocioWhere(filters)
  const leadFilterWhere = buildLeadReportFilterWhere(filters)

  const [excludedEtapaIds, etapas] = await Promise.all([
    getEtapasPosVendaIds(),
    prisma.etapaFunil.findMany({
      select: { id: true, nome: true, ordem: true },
      orderBy: { ordem: 'asc' },
    }),
  ])

  const etapasPorId = new Map(etapas.map((etapa) => [etapa.id, etapa]))
  const etapasPosVendaSet = new Set(excludedEtapaIds)
  const entradaStageIds = new Set(etapas.filter((e) => e.ordem === 2).map((e) => e.id))
  const diagnosticoStageIds = new Set(etapas.filter((e) => e.ordem === 3).map((e) => e.id))

  const [
    leadsPeriodoDetalhes,
    leadsCanaisDetalhes,
    negociosNoPeriodo,
    negociosAbertas,
    negociosFechadas,
    interacoesPerdas,
    interacoesDesqualificacao,
    analiseGargalos,
    metasResult,
    termometroMej,
  ] = await Promise.all([
    prisma.lead.findMany({
      where: leadWhere,
      select: {
        id: true,
        origemMapeamento: true,
        status: true,
        motivoPerdaId: true,
        motivoPerdaNome: true,
        etapaFunilId: true,
        etapaFunil: { select: { ordem: true } },
        historicoEtapas: {
          select: { etapaFunil: { select: { ordem: true } } },
        },
        negocios: {
          select: { id: true, etapaFunilId: true, perdida: true, motivoPerdaId: true },
        },
      },
    }),
    prisma.lead.findMany({
      where: {
        AND: [
          leadFilterWhere,
          {
            OR: [
              {
                dataCadastro: {
                  gte: filters.dataInicio,
                  lte: filters.dataFim,
                },
              },
              {
                historicoEtapas: {
                  some: {
                    etapaFunilId: { in: [...entradaStageIds, ...diagnosticoStageIds] },
                    entradaEm: { gte: filters.dataInicioPerdas, lte: filters.dataFimPerdas },
                  },
                },
              },
            ],
          },
        ],
      },
      select: {
        id: true,
        dataCadastro: true,
        status: true,
        motivoPerdaId: true,
        motivoPerdaNome: true,
        formaContatoEntrada: true,
        canalMensagemEntrada: true,
        semRetornoContato: true,
        diagnosticoFormaProspeccao: true,
        diagnosticoCanalMensagem: true,
        etapaFunilId: true,
        etapaFunil: { select: { ordem: true } },
        historicoEtapas: {
          select: {
            etapaFunilId: true,
            entradaEm: true,
            formaContato: true,
            canalMensagem: true,
            etapaFunil: { select: { ordem: true } },
          },
          orderBy: { entradaEm: 'asc' },
        },
        negocios: {
          select: { id: true, etapaFunilId: true, perdida: true, motivoPerdaId: true },
        },
      },
    }),
    prisma.negocio.findMany({
      where: negocioWhere,
      select: {
        id: true,
        etapaFunilId: true,
      },
    }),
    prisma.negocio.count({
      where: {
        ...negocioWhere,
        perdida: false,
        ...(excludedEtapaIds.length > 0 ? { etapaFunilId: { notIn: excludedEtapaIds } } : {}),
      },
    }),
    excludedEtapaIds.length > 0
      ? prisma.negocio.count({
        where: {
          ...negocioWhere,
          perdida: false,
          etapaFunilId: { in: excludedEtapaIds },
        },
      })
      : Promise.resolve(0),
    prisma.interacao.findMany({
      where: buildInteracoesPerdasWhere(filters),
      select: {
        negocioId: true,
        dataInteracao: true,
        descricao: true,
        negocio: {
          select: {
            valorEstimado: true,
            etapaFunilId: true,
            motivoPerdaNome: true,
            motivoPerda: { select: { nome: true } },
            historicoEtapas: {
              select: { etapaFunilId: true, entradaEm: true, saidaEm: true },
              orderBy: { entradaEm: 'asc' },
            },
          },
        },
      },
      orderBy: [{ dataInteracao: 'asc' }, { id: 'asc' }],
    }),
    prisma.interacao.findMany({
      where: buildInteracoesDesqualificacaoWhere(filters),
      select: {
        leadId: true,
        dataInteracao: true,
        descricao: true,
        lead: {
          select: {
            etapaFunilId: true,
            motivoPerdaNome: true,
            motivoPerda: { select: { nome: true } },
            historicoEtapas: {
              select: { etapaFunilId: true, entradaEm: true, saidaEm: true },
              orderBy: { entradaEm: 'asc' },
            },
          },
        },
      },
      orderBy: [{ dataInteracao: 'asc' }, { id: 'asc' }],
    }),
    buildAnaliseGargalosPorEtapa(filters),
    getMetasDashboardStats({
      dataInicio: filters.dataInicioStr,
      dataFim: filters.dataFimStr,
      usuarioId: filters.usuarioId || undefined,
      tipoMeta: filters.tipoMeta,
    }).catch(() => null),
    filters.incluirTermometro ? getTermometroMej().catch(() => null) : Promise.resolve(null),
  ])

  const leadsNoPeriodo = leadsPeriodoDetalhes.length
  const totalNegocios = negociosNoPeriodo.length
  const taxaConversao =
    totalNegocios > 0 ? Math.round((negociosFechadas / totalNegocios) * 100) : 0

  const responsavel = await resolveResponsavelLabel(filters.usuarioId)
  const lossStats = buildLossAndDisqualificationStats(
    interacoesPerdas,
    interacoesDesqualificacao,
    filters,
    etapasPorId
  )
  const conversaoPorOrigem = buildConversaoPorOrigem(leadsPeriodoDetalhes, etapasPosVendaSet)
  const conversaoPorCanalProspeccao = buildConversaoPorCanalProspeccao(
    leadsCanaisDetalhes,
    filters,
    entradaStageIds,
    diagnosticoStageIds,
    etapasPosVendaSet
  )
  const visualizacaoPerdasLabels = {
    tudo: 'Tudo junto',
    apenas_perdas: 'Apenas estatísticas de perdas',
    sem_perdas: 'Sem estatísticas de perdas',
  }

  return {
    periodo: {
      dataInicio: filters.dataInicioStr,
      dataFim: filters.dataFimStr,
    },
    responsavel,
    usuarioId: filters.usuarioId,
    filtros: {
      tipoMeta: filters.tipoMeta !== 'TODOS' ? TipoMetaLabels[filters.tipoMeta] ?? null : null,
      nomeLead: filters.nomeLead,
      empresa: filters.empresa,
      cidade: filters.cidade,
      nicho: filters.nicho,
      status: filters.status,
      visualizacaoPerdas: visualizacaoPerdasLabels[filters.visualizacaoPerdas],
    },
    visualizacaoPerdas: filters.visualizacaoPerdas,
    leadsNoPeriodo,
    negociosAbertas,
    negociosCriadas: totalNegocios,
    negociosFechadas,
    oportunidadesCriadas: totalNegocios,
    oportunidadesAbertas: negociosAbertas,
    oportunidadesFechadas: negociosFechadas,
    taxaConversao,
    ...lossStats,
    conversaoPorOrigem,
    conversaoPorCanalProspeccao,
    ...analiseGargalos,
    metas: metasResult,
    termometroMej,
  }
}

export const exportarRelatorioPdf = async (query) => {
  const relatorio = await gerarRelatorio(query)
  return buildRelatorioPdfBuffer(relatorio)
}

export const exportarRelatorioExcel = async (query) => {
  const relatorio = await gerarRelatorio(query)
  return buildRelatorioExcelBuffer(relatorio)
}

export const obterOpcoesRelatorio = async () => {
  const [nomes, empresas, cidades, nichos] = await Promise.all([
    prisma.lead.findMany({ select: { nome: true }, distinct: ['nome'], orderBy: { nome: 'asc' } }),
    prisma.lead.findMany({ where: { empresa: { not: null } }, select: { empresa: true }, distinct: ['empresa'], orderBy: { empresa: 'asc' } }),
    prisma.lead.findMany({ where: { cidade: { not: null } }, select: { cidade: true }, distinct: ['cidade'], orderBy: { cidade: 'asc' } }),
    prisma.lead.findMany({ where: { nicho: { not: null } }, select: { nicho: true }, distinct: ['nicho'], orderBy: { nicho: 'asc' } }),
  ])

  return {
    nomes: nomes.map(({ nome }) => nome).filter(Boolean),
    empresas: empresas.map(({ empresa }) => empresa).filter(Boolean),
    cidades: cidades.map(({ cidade }) => cidade).filter(Boolean),
    nichos: nichos.map(({ nicho }) => nicho).filter(Boolean),
    status: ['Ativo', 'Inativo'],
  }
}
