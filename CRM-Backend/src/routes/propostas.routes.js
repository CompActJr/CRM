import { Router } from 'express'
import * as propostasController from '../controllers/propostas.controller.js'
import {uploadPropostaMiddleware} from "../middleware/uploadProposta.middleware.js";

const propostasRoutes = Router()

propostasRoutes.get('/:id/pdf', propostasController.downloadPdf)
propostasRoutes.put('/:id', propostasController.update)
propostasRoutes.delete('/:id', propostasController.remove)
propostasRoutes.get('/:id/anexo', propostasController.getPropostaAnexoUrl)
propostasRoutes.post('/:id/anexo', uploadPropostaMiddleware, propostasController.uploadPropostaAnexo)
propostasRoutes.delete('/:id/anexo', propostasController.removePropostaAnexo)



export default propostasRoutes
