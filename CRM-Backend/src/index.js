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
import { ensureStorageDirs, getAvatarsDir } from './lib/localStorage.js'
import { errorHandler } from './middleware/errorHandler.js'
import { requireAuth } from './middleware/requireAuth.js'
import { assertAuthConfig } from './utils/jwt.js'
import arquivosRoutes from './routes/arquivos.routes.js'
import authRoutes from './routes/auth.routes.js'
import cargosRoutes from './routes/cargos.routes.js'
import dashboardRoutes from './routes/dashboard.routes.js'
import etapasRoutes from './routes/etapas.routes.js'
import interacoesRoutes from './routes/interacoes.routes.js'
import leadsRoutes from './routes/leads.routes.js'
import localidadesRoutes from './routes/localidades.routes.js'
import metasRoutes from './routes/metas.routes.js'
import motivosPerdaRoutes from './routes/motivosPerda.routes.js'
import negociosRoutes from './routes/negocios.routes.js'
import nichosRoutes from './routes/nichos.routes.js'
import propostasRoutes from './routes/propostas.routes.js'
import relatoriosRoutes from './routes/relatorios.routes.js'
import resumoDiarioRoutes from './routes/resumoDiario.routes.js'
import tarefasRoutes from './routes/tarefas.routes.js'
import usuariosRoutes from './routes/usuarios.routes.js'
import { startTermometroScheduler } from './jobs/termometroScheduler.js'
import { startResumoDiarioScheduler } from './jobs/resumoDiarioScheduler.js'


assertAuthConfig()
await ensureStorageDirs()

const app = express()

app.set('trust proxy', Config.trustProxy)

const allowedOrigins = Config.auth.corsOrigin
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean)

app.use(
  cors({
    origin: allowedOrigins.length > 0 ? allowedOrigins : process.env.NODE_ENV !== 'production',
    credentials: true,
  })
)
app.use(express.json())

// Apenas avatares públicos são servidos estaticamente; documentos privados exigem autenticação em /arquivos/:id/download
app.use(
  '/uploads/avatars',
  express.static(getAvatarsDir(), {
    dotfiles: 'deny',
    index: false,
    maxAge: '7d',
  })
)

app.get('/', (_request, response) => {
  response.json({
    name: 'CRM API',
    status: 'ok',
  })
})

app.get('/health', (_request, response) => {
  response.json({ status: 'ok' })
})

app.use('/auth', authRoutes)

app.use('/dashboard', requireAuth, dashboardRoutes)
app.use('/leads', requireAuth, leadsRoutes)
app.use('/negocios', requireAuth, negociosRoutes)
app.use('/etapas-funil', requireAuth, etapasRoutes)
app.use('/motivos-perda', requireAuth, motivosPerdaRoutes)
app.use('/cargos', requireAuth, cargosRoutes)
app.use('/nichos', requireAuth, nichosRoutes)
app.use('/localidades', requireAuth, localidadesRoutes)
app.use('/tarefas', requireAuth, tarefasRoutes)
app.use('/propostas', requireAuth, propostasRoutes)
app.use('/relatorios', requireAuth, relatoriosRoutes)
app.use('/resumo-diario', requireAuth, resumoDiarioRoutes)
app.use('/interacoes', requireAuth, interacoesRoutes)
app.use('/usuarios', requireAuth, usuariosRoutes)
app.use('/metas', requireAuth, metasRoutes)
app.use('/arquivos', requireAuth, arquivosRoutes)

app.use(errorHandler)

app.listen(Config.port, () => {
  console.log(`API rodando em http://localhost:${Config.port}`)
  startTermometroScheduler()
  startResumoDiarioScheduler()
})
