import multer from 'multer'
import { Config, ErrorMessages } from '../config/constants.js'
import {
  ALLOWED_ARQUIVO_EXTENSIONS,
  ALLOWED_ARQUIVO_MIME_TYPES,
} from '../services/arquivos.service.js'

const storage = multer.memoryStorage()

const getExtension = (filename = '') => {
  const parts = String(filename).toLowerCase().split('.')
  return parts.length > 1 ? parts.pop() : ''
}

const fileFilter = (_request, file, callback) => {
  const extension = getExtension(file.originalname)
  const mimeAllowed = ALLOWED_ARQUIVO_MIME_TYPES.has(file.mimetype)

  if (!ALLOWED_ARQUIVO_EXTENSIONS.has(extension) || !mimeAllowed) {
    const error = new Error(ErrorMessages.arquivoInvalidType)
    error.statusCode = 400
    callback(error, false)
    return
  }

  callback(null, true)
}

const upload = multer({
  storage,
  limits: {
    fileSize: Config.storage.maxFileBytes,
  },
  fileFilter,
}).single('file')

export const uploadArquivoMiddleware = (request, response, next) => {
  request.uploadMaxSizeMb = Math.round(Config.storage.maxFileBytes / (1024 * 1024))
  upload(request, response, next)
}

