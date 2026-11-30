
import gerarResumoDiario from '../services/resumoDiario.service.js'
import despacharNotificacoes from '../services/notificacao.service.js'
import telegramProvider from '../providers/telegram.provider.js'

const providers = {
    telegram: telegramProvider,
}

let isRunning = false

export const execResumoDiario = async (options = {}) => {
    if (isRunning) {
        const error = new Error('Execução do resumo diário já está em andamento.')
        error.statusCode = 409
        throw error
    }

    isRunning = true

    try {
        const payload = await gerarResumoDiario(options)
        return await despacharNotificacoes(payload, providers)
    } finally {
        isRunning = false
    }
}

export default execResumoDiario
