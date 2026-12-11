import { Router } from 'express'
import * as nichosController from '../controllers/nichos.controller.js'
import { requireAdministrador } from '../middleware/requireAdministrador.js'

const nichosRoutes = Router()

nichosRoutes.get('/', nichosController.list)
nichosRoutes.get('/:id', nichosController.getById)
nichosRoutes.post('/', requireAdministrador, nichosController.create)
nichosRoutes.put('/:id', requireAdministrador, nichosController.update)
nichosRoutes.delete('/:id', requireAdministrador, nichosController.remove)

export default nichosRoutes

