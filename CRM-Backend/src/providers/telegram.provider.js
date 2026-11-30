
const TIME_ZONE = 'America/Sao_Paulo'
const MAX_MESSAGE_LENGTH = 3900
const MAX_ITEMS_PER_SECTION = 5

const escapeHtml = (value) =>
    String(value ?? '').replace(/[&<>"']/g, (character) => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
    })[character])

const truncate = (value, maxLength = 100) => {
    const text = String(value ?? 'Não informado')
    return text.length > maxLength
        ? `${text.slice(0, maxLength - 3)}...`
        : text
}

const formatDate = (date) => {
    if (!date) return 'Data não informada'

    const match = String(date).match(/^(\d{4})-(\d{2})-(\d{2})$/)

    if (match) return `${match[3]}/${match[2]}/${match[1]}`

    return new Intl.DateTimeFormat('pt-BR', {
        timeZone: TIME_ZONE,
        dateStyle: 'short',
    }).format(new Date(date))
}

const formatTime = (date) => {
    if (!date) return ''

    const parsed = new Date(date)

    if (Number.isNaN(parsed.getTime())) return ''

    return new Intl.DateTimeFormat('pt-BR', {
        timeZone: TIME_ZONE,
        hour: '2-digit',
        minute: '2-digit',
    }).format(parsed)
}

const buildLink = (url) => {
    if (!url || typeof url !== 'string') return ''

    try {
        const parsed = new URL(url)

        if (!['http:', 'https:'].includes(parsed.protocol)) return ''

        return ` · <a href="${escapeHtml(url)}">Abrir</a>`
    } catch {
        return ''
    }
}

const formatResponsaveis = (responsaveis = []) => {
    const nomes = responsaveis
        .map(({ nome }) => nome)
        .filter(Boolean)

    return nomes.length
        ? ` · Responsável: ${escapeHtml(nomes.join(', '))}`
        : ''
}

const formatContagem = (quantidade) =>
    Number(quantidade ?? 0).toLocaleString('pt-BR')

const buildTelegramMessage = (payload) => {
    const { resumo = {}, secoes = {} } = payload

    const lines = [
        '<b>📊 RESUMO DIÁRIO DO CRM</b>',
        `<i>${formatDate(payload.data)}</i>`,
        '',
        '<b>📌 VISÃO GERAL</b>',
        `Tarefas vencidas: <b>${formatContagem(resumo.tarefasVencidas)}</b>`,
        `Tarefas para hoje: <b>${formatContagem(resumo.tarefasHoje)}</b>`,
        `Reuniões hoje: <b>${formatContagem(resumo.reunioesHoje)}</b>`,
        '',
        '<b>🌡️ TEMPERATURA DO FUNIL</b>',
        `Leads: 🔥 ${formatContagem(resumo.leadsQuentes)} | 🟠 ${formatContagem(resumo.leadsMornos)} | ❄️ ${formatContagem(resumo.leadsSemAvanco)}`,
        `Negócios: 🔥 ${formatContagem(resumo.negociosQuentes)} | 🟠 ${formatContagem(resumo.negociosMornos)} | ❄️ ${formatContagem(resumo.negociosSemAvanco)}`,
        '',
        `<b>🚨 PRIORIDADES (${formatContagem(resumo.totalPrioritarios)})</b>`,
    ]

    let omitted = 0

    const addSection = (title, items, formatter, emptyMessage) => {
        lines.push('', `<b>${title}</b>`)

        if (!items?.length) {
            lines.push(emptyMessage)
            return
        }

        const visibleItems = items.slice(0, MAX_ITEMS_PER_SECTION)

        visibleItems.forEach((item) => {
            lines.push(formatter(item))
        })

        const remaining = items.length - visibleItems.length

        if (remaining > 0) {
            lines.push(`... e mais ${remaining} registro(s).`)
        }
    }

    const tarefas = secoes.tarefas ?? {}
    const mudancasTemperatura = secoes.mudancasTemperatura ?? {
        leads: [],
        negocios: [],
    }

    addSection(
        '🔴 TAREFAS VENCIDAS',
        tarefas.vencidas,
        (item) =>
            `• ${escapeHtml(truncate(item.titulo, 90))} · ${formatDate(item.dataPrazo)}${item.responsavel ? ` · ${escapeHtml(truncate(item.responsavel, 50))}` : ''}${buildLink(item.link)}`,
        'Nenhuma tarefa vencida.'
    )

    addSection(
        '🌡️ LEADS QUE MUDARAM DE TEMPERATURA',
        mudancasTemperatura.leads,
        (item) =>
            `• <b>${escapeHtml(truncate(item.nome, 80))}</b> · ${escapeHtml(item.etapa ?? 'Sem etapa')} · ${escapeHtml(item.temperaturaAnterior)} → ${escapeHtml(item.temperatura)} (${item.diasNaEtapa} dias)${formatResponsaveis(item.responsaveis)}${buildLink(item.link)}`,
        'Nenhuma mudança de temperatura nos leads.'
    )

    addSection(
        '🌡️ NEGÓCIOS QUE MUDARAM DE TEMPERATURA',
        mudancasTemperatura.negocios,
        (item) =>
            `• <b>${escapeHtml(truncate(item.nome, 80))}</b> · ${escapeHtml(item.etapa ?? 'Sem etapa')} · ${escapeHtml(item.temperaturaAnterior)} → ${escapeHtml(item.temperatura)} (${item.diasNaEtapa} dias)${formatResponsaveis(item.responsaveis)}${buildLink(item.link)}`,
        'Nenhuma mudança de temperatura nos negócios.'
    )

    addSection(
        '📅 REUNIÕES DE HOJE',
        secoes.reunioes,
        (item) => {
            const horario = formatTime(item.data)

            return `• ${escapeHtml(truncate(item.descricao, 100))}${horario ? ` · ${horario}` : ''}${item.responsavel ? ` · ${escapeHtml(truncate(item.responsavel, 50))}` : ''}${buildLink(item.link)}`
        },
        'Nenhuma reunião agendada para hoje.'
    )

    addSection(
        '📋 TAREFAS PARA HOJE',
        tarefas.hoje,
        (item) =>
            `• ${escapeHtml(truncate(item.titulo, 100))}${item.responsavel ? ` · ${escapeHtml(truncate(item.responsavel, 50))}` : ''}${buildLink(item.link)}`,
        'Nenhuma tarefa com vencimento hoje.'
    )

    // Garante que a mensagem respeite o limite do Telegram.
    const message = []
    let currentLength = 0
    const availableLength = MAX_MESSAGE_LENGTH - 100

    for (const line of lines) {
        const addition = currentLength === 0 ? line : `\n${line}`

        if (currentLength + addition.length > availableLength) {
            omitted++
            continue
        }

        message.push(line)
        currentLength += addition.length
    }

    if (omitted > 0) {
        message.push(`\n<i>${omitted} linha(s) omitida(s) por limite de tamanho.</i>`)
    }

    return message.join('\n')
}

const sendTelegramMessage = async (chatId, text, config = {}) => {
    const token = process.env.TELEGRAM_BOT_TOKEN

    if (!token) {
        throw new Error('Variável TELEGRAM_BOT_TOKEN não configurada.')
    }

    const body = {
        chat_id: chatId,
        text,
        parse_mode: 'HTML',
        link_preview_options: {
            is_disabled: true,
        },
        disable_notification: config.disableNotification ?? false,
        protect_content: config.protectContent ?? false,
    }

    if (config.messageThreadId) {
        body.message_thread_id = Number(config.messageThreadId)
    }

    const response = await fetch(
        `https://api.telegram.org/bot${token}/sendMessage`,
        {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify(body),
            signal: AbortSignal.timeout(15000),
        }
    )

    const result = await response.json().catch(() => null)

    if (!response.ok || result?.ok !== true) {
        throw new Error(
            result?.description ||
            `Erro na API do Telegram: HTTP ${response.status}`
        )
    }

    return result.result
}

const send = async (evento, payload, config) => {
    if (evento !== 'resumo_diario') {
        throw new Error(`Evento "${evento}" não suportado pelo Telegram.`)
    }

    if (!config || typeof config !== 'object' || Array.isArray(config)) {
        throw new Error('Configuração do canal Telegram inválida.')
    }

    const chatId = config.chatId

    if (chatId === undefined || chatId === null || chatId === '') {
        throw new Error('chatId não configurado no canal Telegram.')
    }

    const message = buildTelegramMessage(payload)

    if (!message.trim()) {
        throw new Error('Não foi possível gerar a mensagem do Telegram.')
    }

    return sendTelegramMessage(chatId, message, config)
}

const telegramProvider = {
    send,
    buildMessage: buildTelegramMessage,
}

export { telegramProvider }
export default telegramProvider
