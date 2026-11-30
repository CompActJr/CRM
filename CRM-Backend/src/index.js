import dotenv from 'dotenv'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
dotenv.config({ path: path.resolve(__dirname, '../.env') })
dotenv.config({ path: path.resolve(__dirname, '../../.env') })
dotenv.config()

import cors from 'cors'
import express from 'express'
import { Config } from './config/constants.js'
import { errorHandler } from './middleware/errorHandler.js'
import interacoesRoutes from './routes/interacoes.routes.js'
import authRoutes from './routes/auth.routes.js'
import cargosRoutes from './routes/cargos.routes.js'
import dashboardRoutes from './routes/dashboard.routes.js'
import etapasRoutes from './routes/etapas.routes.js'
import leadsRoutes from './routes/leads.routes.js'
import negociosRoutes from './routes/negocios.routes.js'
import motivosPerdaRoutes from './routes/motivosPerda.routes.js'
import relatoriosRoutes from './routes/relatorios.routes.js'
import tarefasRoutes from './routes/tarefas.routes.js'
import propostasRoutes from './routes/propostas.routes.js'
import resumoDiarioRoutes from './routes/resumoDiario.routes.js'
import usuariosRoutes from './routes/usuarios.routes.js'
import metasRoutes from './routes/metas.routes.js'
import { startTermometroScheduler } from './jobs/termometroScheduler.js'
import { startResumoDiarioScheduler } from './jobs/resumoDiarioScheduler.js'


const app = express()

app.use(cors())
app.use(express.json())

app.get('/', (_request, response) => {
  response.json({
    name: 'CRM API',
    endpoints: {
      health: '/health',
      login: 'POST /auth/login',
      leads: '/leads',
      leadsImport: 'POST /leads/import',
      leadsImportTemplate: '/leads/import/template',
      negocios: '/negocios',
      negociosFunil: '/negocios/funil',
      etapasFunil: '/etapas-funil',
      dashboard: '/dashboard',
      resumoDiarioGerar: ['GET /resumo-diario/gerar', 'POST /resumo-diario/gerar'],
      relatorios: '/relatorios',
      relatoriosExport: '/relatorios/export',
      usuarios: '/usuarios',
      leadInteracoes: '/leads/:leadId/interacoes',
      negocioInteracoes: '/negocios/:negocioId/interacoes',
      negocioPerder: 'POST /negocios/:id/perder',
      motivosPerda: '/motivos-perda',
      cargos: '/cargos',
      leadTarefas: '/leads/:leadId/tarefas',
      negocioTarefas: '/negocios/:negocioId/tarefas',
      tarefas: '/tarefas',
      negocioPropostas: '/negocios/:negocioId/propostas',
      propostas: '/propostas',
      leadTimeline: '/leads/:leadId/timeline',
      negocioTimeline: '/negocios/:negocioId/timeline',
    },
  })
})

app.get('/health', (_request, response) => {
  response.json({ status: 'ok' })
})

app.use('/auth', authRoutes)
app.use('/dashboard', dashboardRoutes)
app.use('/leads', leadsRoutes)
app.use('/negocios', negociosRoutes)
app.use('/etapas-funil', etapasRoutes)
app.use('/motivos-perda', motivosPerdaRoutes)
app.use('/cargos', cargosRoutes)
app.use('/tarefas', tarefasRoutes)
app.use('/propostas', propostasRoutes)
app.use('/relatorios', relatoriosRoutes)
app.use('/resumo-diario', resumoDiarioRoutes)
app.use('/interacoes', interacoesRoutes)
app.use('/usuarios', usuariosRoutes)
app.use('/metas', metasRoutes)

app.use(errorHandler)

app.listen(Config.port, () => {
  console.log(`API rodando em http://localhost:${Config.port}`)
  startTermometroScheduler()
  startResumoDiarioScheduler()
})
