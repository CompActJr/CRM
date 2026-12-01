import { Config, isEtapaPosVenda } from '../config/constants.js'
import prisma from '../lib/prisma.js'

const TIME_ZONE = 'America/Sao_Paulo'
const MS_PER_DAY = 24 * 60 * 60 * 1000

const getDateKey = (date) => new Intl.DateTimeFormat('en-CA', {
  timeZone: TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
}).format(new Date(date))

const getDateOnlyKey = (date) =>
    new Date(date).toISOString().slice(0, 10)

const getDayBounds = (date) => {
    const dateKey = getDateKey(date)
    const [year, month, day] = dateKey.split('-').map(Number)
    const inicio = new Date(Date.UTC(year, month - 1, day, 3))
    const dataPrazoHoje = new Date(Date.UTC(year, month - 1, day))
    return {
        dateKey,
        inicio,
        fim: new Date(inicio.getTime() + MS_PER_DAY - 1),
        dataPrazoHoje,
    }
}

const getDiasNaEtapa = (entradaNaEtapa, now) => {
  if (entradaNaEtapa === null || entradaNaEtapa === undefined) {
    return null
  }
  const entrada = new Date(entradaNaEtapa).getTime()
  if (!Number.isFinite(entrada)) return null
  return Math.max(
      0,
      Math.floor((new Date(now).getTime() - entrada) / MS_PER_DAY)
  )
}
const getTemperatura = (days) => {
  if (days >= 7) return 'Frio'
  if (days >= 5) return 'Morno'
  return 'Quente'
}

const getTemperaturaTransicao = (item, desde, now) => {
  if (!item.entradaNaEtapa) return null
  const entrada = new Date(item.entradaNaEtapa).getTime()
  if (!Number.isFinite(entrada)) return null
  const mornoEm = new Date(entrada + 5 * MS_PER_DAY)
  const frioEm = new Date(entrada + 7 * MS_PER_DAY)
  let temperatura
  let temperaturaAnterior
  let transicaoEm
  if (frioEm > desde && frioEm <= now) {
    temperaturaAnterior = 'Morno'
    temperatura = 'Frio'
    transicaoEm = frioEm
  } else if (mornoEm > desde && mornoEm <= now) {
    temperaturaAnterior = 'Quente'
    temperatura = 'Morno'
    transicaoEm = mornoEm
  } else {
    return null
  }
  return {
    ...item,
    temperaturaAnterior,
    temperatura,
    transicaoEm: transicaoEm.toISOString(),
  }
}

const buildEntityLink = (baseUrl, { negocioId, leadId }) => {
  const hashPath = negocioId ? `/#/negocios/${negocioId}` : `/#/leads/${leadId}`
  if (!baseUrl) return hashPath
  return `${String(baseUrl).replace(/\/$/, '')}${hashPath}`
}

const mapStageItem = (item, tipo, now, baseUrl) => {
  const entradaNaEtapa = item.historicoEtapas?.[0]?.entradaEm || item.createdAt || item.dataCriacao
  const entradaDate = entradaNaEtapa ? new Date(entradaNaEtapa) : null
  const diasNaEtapa = getDiasNaEtapa(entradaDate, now)
  const isLead = tipo === 'lead'
  const nome = isLead ? (item.empresa || item.nome) : item.titulo
  const leadNome = isLead ? item.nome : item.lead?.nome
  const responsaveisLista =
    item.responsaveis && item.responsaveis.length > 0
      ? item.responsaveis.map(({ id: responsavelId, nome: responsavelNome }) => ({
          id: responsavelId,
          nome: responsavelNome,
        }))
      : item.usuario
        ? [{ id: item.usuario.id, nome: item.usuario.nome }]
        : []

  return {
    id: item.id,
    tipo,
    nome,
    leadNome,
    etapa: item.etapaFunil?.nome ?? null,
    entradaNaEtapa: Number.isFinite(entradaDate?.getTime())
        ? entradaDate.toISOString()
        : null,
    diasNaEtapa,
    temperatura: diasNaEtapa === null
        ? null
        : getTemperatura(diasNaEtapa),
    responsaveis: responsaveisLista,
    link: buildEntityLink(baseUrl, isLead ? { leadId: item.id } : { negocioId: item.id }),
  }
}

const mapTask = (task, hoje, baseUrl) => {
  const dataPrazo = getDateOnlyKey(task.dataPrazo)
  const atrasada = dataPrazo < hoje
  return {
    id: task.id,
    titulo: task.titulo,
    dataPrazo: dataPrazo,
    status: task.status,
    atrasada,
    prioridade: atrasada ? 'alta' : 'normal',
    lead: task.lead?.nome ?? null,
    negocio: task.negocio?.titulo ?? null,
    responsavel: task.usuario?.nome ?? null,
    link: buildEntityLink(baseUrl, { negocioId: task.negocioId, leadId: task.leadId }),
  }
}

const mapMeeting = (interacao, baseUrl) => ({
  id: interacao.id,
  descricao: interacao.descricao,
  data: interacao.dataInteracao.toISOString(),
  lead: interacao.lead?.nome ?? null,
  negocio: interacao.negocio?.titulo ?? null,
  responsavel: interacao.usuario?.nome ?? null,
  link: buildEntityLink(baseUrl, { negocioId: interacao.negocioId, leadId: interacao.leadId }),
})

const defaultOptions = () => ({})

export const gerarResumoDiario = async (options = defaultOptions()) => {
  const now = options.agora ? new Date(options.agora) : new Date()
  if (Number.isNaN(now.getTime())) throw new Error('Data de referência inválida.')
  const { dateKey, inicio, fim, dataPrazoHoje } = getDayBounds(now)
  const ultimoEnvio = options.desde
      ? null
      : await prisma.logNotificacao.findFirst({
        where: {
          evento: 'resumo_diario',
          status: 'SUCESSO',
          enviadoEm: { not: null },
        },
        orderBy: { enviadoEm: 'desc' },
        select: { enviadoEm: true },
      })

  const desde = options.desde
      ? new Date(options.desde)
      : ultimoEnvio?.enviadoEm && ultimoEnvio.enviadoEm <= now
          ? ultimoEnvio.enviadoEm
          : inicio

  if (!Number.isFinite(desde.getTime()) || desde > now) {
    throw new Error('Data de referência do último envio inválida.')
  }
  const firstCorsOrigin = Config.auth.corsOrigin
    .split(',')
    .map((origin) => origin.trim())
    .find((origin) => /^https?:\/\//i.test(origin))
  const baseUrl = options.baseUrl ?? (process.env.FRONTEND_URL || firstCorsOrigin || '')
  const stageInclude = {
    historicoEtapas: {
      where: { saidaEm: null },
      orderBy: { entradaEm: 'desc' },
      take: 1,
    },
    etapaFunil: { select: { nome: true, ordem: true } },
  }

  const [tarefas, reunioes, leads, negocios] = await Promise.all([
    prisma.tarefa.findMany({
      where: {
        status: 'Pendente',
        dataPrazo: { lte: dataPrazoHoje },
      },
      include: {
        lead: { select: { nome: true } },
        negocio: { select: { titulo: true } },
        usuario: { select: { nome: true } },
      },
      orderBy: [{ dataPrazo: 'asc' }, { id: 'asc' }],
    }),
    prisma.interacao.findMany({
      where: { tipo: 'Reuniao', dataInteracao: { gte: inicio, lte: fim } },
      include: {
        lead: { select: { nome: true } },
        negocio: { select: { titulo: true } },
        usuario: { select: { nome: true } },
      },
      orderBy: { dataInteracao: 'asc' },
    }),
    prisma.lead.findMany({
      where: {
        status: 'Ativo',
        motivoPerdaId: null,
        etapaFunil: { ordem: { lt: 4 } },
        negocios: {
          none: {
            motivoPerdaId: null,
            etapaFunil: { ordem: { gte: 4, lte: 6 } },
          },
        },
      },
      include: {
        ...stageInclude,
        usuario: { select: { id: true, nome: true } },
        responsaveis: { select: { id: true, nome: true } },
      },
      orderBy: { id: 'asc' },
    }),
    prisma.negocio.findMany({
      where: { motivoPerdaId: null },
      include: {
        ...stageInclude,
        lead: { select: { nome: true } },
        responsaveis: { select: { id: true, nome: true } },
      },
      orderBy: { id: 'asc' },
    }),
  ])

  const leadsAbertos = leads.filter((lead) => !isEtapaPosVenda(lead.etapaFunil))
  const negociosAbertos = negocios.filter((negocio) => !isEtapaPosVenda(negocio.etapaFunil))

  const tarefasPayload = tarefas.map((task) => mapTask(task, dateKey, baseUrl))
  const reunioesPayload = reunioes.map((interacao) => mapMeeting(interacao, baseUrl))
  const agruparPorTemperatura = (items) => ({
    quentes: items.filter(({ temperatura }) => temperatura === 'Quente'),
    mornos: items.filter(({ temperatura }) => temperatura === 'Morno'),
    frios: items.filter(({ temperatura }) => temperatura === 'Frio'),
  })
  const leadsPayload = agruparPorTemperatura(
    leadsAbertos.map((lead) => mapStageItem(lead, 'lead', now, baseUrl))
  )
  const negociosPayload = agruparPorTemperatura(
    negociosAbertos.map((negocio) => mapStageItem(negocio, 'negocio', now, baseUrl))
  )
  const identificarTransicoes = (items) =>
      items
          .map((item) => getTemperaturaTransicao(item, desde, now))
          .filter(Boolean)
  const mudancasTemperatura = {
    leads: identificarTransicoes(Object.values(leadsPayload).flat()),
    negocios: identificarTransicoes(Object.values(negociosPayload).flat()),
  }

  const leadsSemAvanco = leadsPayload.frios
  const negociosSemAvanco = negociosPayload.frios
  const tarefasVencidas = tarefasPayload.filter(({ atrasada }) => atrasada)
  const tarefasHoje = tarefasPayload.filter(({ dataPrazo }) => dataPrazo === dateKey)
  const prioritarios = [
    ...tarefasVencidas.map((item) => ({
      ...item,
      tipoAlerta: 'tarefa_vencida',
    })),

    ...mudancasTemperatura.leads.map((item) => ({
      ...item,
      tipoAlerta: item.temperatura === 'Frio'
          ? 'lead_ficou_frio'
          : 'lead_ficou_morno',
    })),

    ...mudancasTemperatura.negocios.map((item) => ({
      ...item,
      tipoAlerta: item.temperatura === 'Frio'
          ? 'negocio_ficou_frio'
          : 'negocio_ficou_morno',
    })),
  ]

  return {
    evento: 'resumo_diario',
    data: dateKey,
    timezone: TIME_ZONE,
    geradoEm: now.toISOString(),
    referenciaDesde: desde.toISOString(),
    resumo: {
      tarefasVencidas: tarefasVencidas.length,
      tarefasHoje: tarefasHoje.length,
      reunioesHoje: reunioesPayload.length,
      leadsQuentes: leadsPayload.quentes.length,
      leadsMornos: leadsPayload.mornos.length,
      leadsSemAvanco: leadsSemAvanco.length,
      negociosQuentes: negociosPayload.quentes.length,
      negociosMornos: negociosPayload.mornos.length,
      negociosSemAvanco: negociosSemAvanco.length,
      totalPrioritarios: prioritarios.length,
      leadsEntraramMornos: mudancasTemperatura.leads.filter(
          (item) => item.temperatura === 'Morno'
      ).length,
      leadsEntraramFrios: mudancasTemperatura.leads.filter(
          (item) => item.temperatura === 'Frio'
      ).length,
      negociosEntraramMornos: mudancasTemperatura.negocios.filter(
          (item) => item.temperatura === 'Morno'
      ).length,
      negociosEntraramFrios: mudancasTemperatura.negocios.filter(
          (item) => item.temperatura === 'Frio'
      ).length,
      totalMudancasTemperatura:
          mudancasTemperatura.leads.length +
          mudancasTemperatura.negocios.length,
    },
    secoes: {
      tarefas: {
        vencidas: tarefasVencidas,
        hoje: tarefasHoje,
      },
      reunioes: reunioesPayload,
      leads: leadsPayload,
      negocios: negociosPayload,
      mudancasTemperatura,
    },
    prioritarios,
  }
}

export default gerarResumoDiario