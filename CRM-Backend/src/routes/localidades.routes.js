import { Router } from 'express'
import * as localidadesController from '../controllers/localidades.controller.js'

const localidadesRoutes = Router()

localidadesRoutes.get('/', localidadesController.list)
localidadesRoutes.post('/parse-google-maps', localidadesController.parseGoogleMaps)

export default localidadesRoutes

