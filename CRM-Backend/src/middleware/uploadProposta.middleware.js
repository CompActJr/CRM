import multer from 'multer'
import {PROPOSTA_MIME_TYPES} from "../lib/supabaseStorage.js";

const storage = multer.memoryStorage()

const fileFilter = (_request, file, callback) => {
  if (PROPOSTA_MIME_TYPES.includes(file.mimetype)) {
    callback(null, true)
  } else {
    const error = new Error('Formato de arquivo inválido. Envie arquivos JPG, PNG, PDF, DOC, DOCX, XLS, XLSX, PPT ou PPTX.')
    error.statusCode = 400
    callback(error, false)
  }
}

export const uploadPropostaMiddleware = multer({
  storage,
  limits: {
    fileSize: 15 * 1024 * 1024, // 15MB
  },
  fileFilter,
}).single('propostas')
