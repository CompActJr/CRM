//webhooks não configurados, esse código apenas adiciona suporte ao envio de notificações com webhook

const DEFAULT_TIMEOUT_MS = 15000
const MAX_ERROR_LENGTH = 500

const validarConfig = (config) => {
    if (!config || typeof config !== 'object' || Array.isArray(config)) {
        throw new Error('Configuração do webhook HTTP inválida.')
    }

    if (typeof config.url !== 'string' || !config.url.trim()) {
        throw new Error('URL não configurada no canal webhook HTTP.')
    }

    let url

    try {
        url = new URL(config.url)
    } catch {
        throw new Error('URL do webhook HTTP inválida.')
    }

    if (!['http:', 'https:'].includes(url.protocol)) {
        throw new Error('O webhook deve utilizar HTTP ou HTTPS.')
    }

    const method = (config.method ?? 'POST').toUpperCase()

    if (!['POST', 'PUT'].includes(method)) {
        throw new Error(`Método HTTP "${method}" não suportado.`)
    }

    if (
        config.headers !== undefined &&
        (
            !config.headers ||
            typeof config.headers !== 'object' ||
            Array.isArray(config.headers)
        )
    ) {
        throw new Error('Headers do webhook devem ser um objeto.')
    }

    return { url, method }
}

const sendHttpWebhook = async (evento, payload, config) => {
    const { url, method } = validarConfig(config)

    const timeout = Number(config.timeout ?? DEFAULT_TIMEOUT_MS)

    if (!Number.isFinite(timeout) || timeout <= 0) {
        throw new Error('Timeout do webhook HTTP inválido.')
    }

    const headers = {
        ...config.headers,
        'Content-Type': 'application/json',
        'X-Webhook-Event': evento,
    }

    const response = await fetch(url, {
        method,
        headers,
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(timeout),
    })

    const responseText = await response.text()

    if (!response.ok) {
        throw new Error(
            `Webhook HTTP retornou ${response.status}: ${
                responseText.slice(0, MAX_ERROR_LENGTH) ||
                response.statusText
            }`
        )
    }

    let responseBody = null

    if (responseText) {
        try {
            responseBody = JSON.parse(responseText)
        } catch {
            responseBody = responseText.slice(0, MAX_ERROR_LENGTH)
        }
    }

    return {
        status: response.status,
        statusText: response.statusText,
        body: responseBody,
    }
}

const send = async (evento, payload, config) => {
    if (evento !== 'resumo_diario') {
        throw new Error(
            `Evento "${evento}" não suportado pelo webhook HTTP.`
        )
    }

    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        throw new Error('Payload inválido para envio do webhook HTTP.')
    }

    return sendHttpWebhook(evento, payload, config)
}

const webhookHttpProvider = {
    send,
}

export { webhookHttpProvider }
export default webhookHttpProvider
