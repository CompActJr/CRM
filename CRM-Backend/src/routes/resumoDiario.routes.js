import { Router } from 'express'
import * as resumoDiarioController from '../controllers/resumoDiario.controller.js'
import { requireAdministrador } from '../middleware/requireAdministrador.js'

const resumoDiarioRoutes = Router()

resumoDiarioRoutes.get('/gerar', requireAdministrador, resumoDiarioController.gerar)
resumoDiarioRoutes.post('/gerar', requireAdministrador, resumoDiarioController.gerar)

export default resumoDiarioRoutes