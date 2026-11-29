import multer from 'multer'
import { Config, ErrorMessages } from '../config/constants.js'

const storage = multer.memoryStorage()

const ALLOWED_EXTENSIONS = new Set(['pdf', 'txt', 'docx'])
const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'text/plain',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/octet-stream',
])

const getExtension = (filename = '') => {
  const parts = String(filename).toLowerCase().split('.')
  return parts.length > 1 ? parts.pop() : ''
}

const fileFilter = (_request, file, callback) => {
  const extension = getExtension(file.originalname)
  const mimeAllowed = ALLOWED_MIME_TYPES.has(file.mimetype)

  if (!ALLOWED_EXTENSIONS.has(extension) || !mimeAllowed) {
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

