import multer from 'multer'
import { ErrorMessages } from '../config/constants.js'

const MAX_SPREADSHEET_MB = 5
const storage = multer.memoryStorage()

const uploader = multer({
  storage,
  limits: { fileSize: MAX_SPREADSHEET_MB * 1024 * 1024 },
  fileFilter: (_request, file, callback) => {
    const isAllowed = /\.(xlsx|xls|csv)$/i.test(file.originalname)
    if (!isAllowed) {
      const error = new Error(ErrorMessages.importFileInvalid)
      error.statusCode = 400
      callback(error)
      return
    }
    callback(null, true)
  },
})

export const uploadSpreadsheet = {
  single: (fieldName) => (request, response, next) => {
    request.uploadMaxSizeMb = MAX_SPREADSHEET_MB
    uploader.single(fieldName)(request, response, next)
  },
}
