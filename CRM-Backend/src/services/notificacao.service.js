import prisma from '../lib/prisma.js'

const STATUS = {
    PROCESSANDO: 'PROCESSANDO',
    SUCESSO: 'SUCESSO',
    ERRO: 'ERRO',
}

const PROCESSING_TIMEOUT_MS = 15 * 60 * 1000

const getDataReferencia = (data) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data ?? '')) {
        throw new Error('Data de referência inválida.')
    }

    const date = new Date(`${data}T00:00:00.000Z`)

    if (date.toISOString().slice(0, 10) !== data) {
        throw new Error('Data de referência inválida.')
    }

    return date
}

const getErrorMessage = (error) =>
    error instanceof Error ? error.message : String(error)

// Busca canais ativos inscritos no evento.
const buscarCanaisInscritos = (evento) =>
    prisma.canalNotificacao.findMany({
        where: {
            ativo: true,
            inscricaoNotificacaos: {
                some: { evento },
            },
        },
        orderBy: { id: 'asc' },
    })

// Tenta reservar o envio no banco antes de chamar o provider.
const reservarEnvio = async (evento, canalId, dataReferencia) => {
    const agora = new Date()
    const limiteProcessamento = new Date(
        agora.getTime() - PROCESSING_TIMEOUT_MS
    )

    const where = {
        evento_canalId_dataReferencia: {
            evento,
            canalId,
            dataReferencia,
        },
    }

    try {
        const log = await prisma.logNotificacao.create({
            data: {
                evento,
                canalId,
                dataReferencia,
                status: STATUS.PROCESSANDO,
                tentativas: 1,
                erro: null,
                enviadoEm: null,
            },
        })

        return {
            reservado: true,
            logId: log.id,
        }
    } catch (error) {
        if (error.code !== 'P2002') throw error
    }

    // O registro já existe: verifica se pode ser reenviado.
    const logExistente = await prisma.logNotificacao.findUnique({
        where,
    })

    if (!logExistente) {
        throw new Error('Não foi possível recuperar o log da notificação.')
    }

    if (logExistente.status === STATUS.SUCESSO) {
        return { reservado: false, motivo: 'ja_enviado' }
    }

    let resultado

    if (logExistente.status === STATUS.ERRO) {
        resultado = await prisma.logNotificacao.updateMany({
            where: {
                id: logExistente.id,
                status: STATUS.ERRO,
            },
            data: {
                status: STATUS.PROCESSANDO,
                tentativas: { increment: 1 },
                erro: null,
                enviadoEm: null,
                updatedAt: agora,
            },
        })
    } else if (logExistente.status === STATUS.PROCESSANDO) {
        // Recupera processamentos abandonados há mais de 15 minutos.
        resultado = await prisma.logNotificacao.updateMany({
            where: {
                id: logExistente.id,
                status: STATUS.PROCESSANDO,
                updatedAt: { lt: limiteProcessamento },
            },
            data: {
                tentativas: { increment: 1 },
                erro: null,
                enviadoEm: null,
                updatedAt: agora,
            },
        })
    } else {
        return { reservado: false, motivo: 'status_nao_retentavel' }
    }

    if (resultado.count === 0) {
        return { reservado: false, motivo: 'em_processamento' }
    }

    return {
        reservado: true,
        logId: logExistente.id,
    }
}

// Atualiza o log conforme o resultado do provider.
const registrarResultado = async (logId, status, erro = null) => {
    const agora = new Date()

    await prisma.logNotificacao.update({
        where: { id: logId },
        data: {
            status,
            erro,
            enviadoEm: status === STATUS.SUCESSO ? agora : null,
            updatedAt: agora,
        },
    })
}

// Executa o envio isolado para um canal.
const processarCanal = async (canal, evento, payload, providers, dataReferencia) => {
    const reserva = await reservarEnvio(
        evento,
        canal.id,
        dataReferencia
    )

    if (!reserva.reservado) {
        return {
            canalId: canal.id,
            canalNome: canal.nome,
            status: 'IGNORADO',
            motivo: reserva.motivo,
        }
    }

    try {
        const provider = providers[canal.provider]

        if (!provider || typeof provider.send !== 'function') {
            throw new Error(`Provider "${canal.provider}" não encontrado.`)
        }

        await provider.send(evento, payload, canal.config)

        await registrarResultado(reserva.logId, STATUS.SUCESSO)

        return {
            canalId: canal.id,
            canalNome: canal.nome,
            status: STATUS.SUCESSO,
        }
    } catch (error) {
        const mensagem = getErrorMessage(error)

        await registrarResultado(
            reserva.logId,
            STATUS.ERRO,
            mensagem
        )

        return {
            canalId: canal.id,
            canalNome: canal.nome,
            status: STATUS.ERRO,
            erro: mensagem,
        }
    }
}

// Dispatcher principal.
export const despacharNotificacoes = async (payload, providers = {}) => {
    const evento = payload?.evento

    if (!evento) {
        throw new Error('Evento não informado no payload.')
    }

    const dataReferencia = getDataReferencia(payload.data)

    const canais = await buscarCanaisInscritos(evento)

    if (canais.length === 0) {
        return {
            evento,
            data: payload.data,
            totalCanais: 0,
            enviados: 0,
            erros: 0,
            ignorados: 0,
            resultados: [],
        }
    }

    const execucoes = await Promise.allSettled(
        canais.map((canal) =>
            processarCanal(
                canal,
                evento,
                payload,
                providers,
                dataReferencia
            )
        )
    )

    const resultados = execucoes.map((resultado, index) => {
        if (resultado.status === 'fulfilled') {
            return resultado.value
        }

        return {
            canalId: canais[index].id,
            canalNome: canais[index].nome,
            status: STATUS.ERRO,
            erro: getErrorMessage(resultado.reason),
        }
    })

    return {
        evento,
        data: payload.data,
        totalCanais: canais.length,
        enviados: resultados.filter(
            ({ status }) => status === STATUS.SUCESSO
        ).length,
        erros: resultados.filter(
            ({ status }) => status === STATUS.ERRO
        ).length,
        ignorados: resultados.filter(
            ({ status }) => status === 'IGNORADO'
        ).length,
        resultados,
    }
}

export default despacharNotificacoes
