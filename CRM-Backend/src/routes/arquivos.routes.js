import { Router } from 'express'
import * as arquivosController from '../controllers/arquivos.controller.js'
import { uploadArquivoMiddleware } from '../middleware/uploadArquivo.middleware.js'

const arquivosRoutes = Router()

arquivosRoutes.get('/', arquivosController.list)
arquivosRoutes.post('/', uploadArquivoMiddleware, arquivosController.upload)
arquivosRoutes.get('/:id/download', arquivosController.download)
arquivosRoutes.delete('/:id', arquivosController.remove)

export default arquivosRoutes

