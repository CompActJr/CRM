import cron from 'node-cron'
import execResumoDiario from './execResumoDiario.js'
import { Config } from '../config/constants.js'

let scheduledTask = null

export const startResumoDiarioScheduler = () => {
    if (scheduledTask) return scheduledTask

    const expression = Config.resumoDiario.cron

    if (!cron.validate(expression)) {
        throw new Error(`Expressão cron inválida para o resumo diário: ${expression}`)
    }

    scheduledTask = cron.schedule(expression, async () => {
        try {
            const resultado = await execResumoDiario()
            console.log('[Resumo diário] Execução concluída:', resultado)
        } catch (error) {
            if (error.statusCode === 409) {
                console.warn('[Resumo diário] Execução anterior ainda está em andamento.')
                return
            }
            console.error('[Resumo diário] Erro na execução:', error)
        }
    }, {
        timezone: 'America/Sao_Paulo',
    })

    console.log(`[Resumo diário] Scheduler iniciado: ${expression}`)

    return scheduledTask
}

export default startResumoDiarioScheduler