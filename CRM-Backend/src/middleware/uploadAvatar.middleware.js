import multer from 'multer'
import { Config } from '../config/constants.js'

const storage = multer.memoryStorage()
const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']

const fileFilter = (_request, file, callback) => {
  if (ALLOWED_MIME_TYPES.includes(file.mimetype)) {
    callback(null, true)
  } else {
    const error = new Error('Formato de arquivo inválido. Envie imagens JPG, PNG, WEBP ou GIF.')
    error.statusCode = 400
    callback(error, false)
  }
}

const upload = multer({
  storage,
  limits: {
    fileSize: Config.storage.maxAvatarBytes,
  },
  fileFilter,
}).single('avatar')

export const uploadAvatarMiddleware = (request, response, next) => {
  request.uploadMaxSizeMb = Math.round(Config.storage.maxAvatarBytes / (1024 * 1024))
  upload(request, response, next)
}
