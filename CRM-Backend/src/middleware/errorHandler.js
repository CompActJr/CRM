import { ErrorMessages } from '../config/constants.js'

export const errorHandler = (error, request, response, _next) => {
  if (error?.code === 'LIMIT_FILE_SIZE') {
    const limitMb = request?.uploadMaxSizeMb || 25
    response.status(400).json({ message: `Arquivo muito grande. Limite de ${limitMb} MB.` })
    return
  }

  if (error?.code === 'LIMIT_UNEXPECTED_FILE') {
    response.status(400).json({ message: 'Campo de upload inesperado.' })
    return
  }

  if (error?.message === ErrorMessages.importFileInvalid) {
    response.status(400).json({ message: error.message })
    return
  }

  const statusCode = error.statusCode || 500
  response.status(statusCode).json({
    message: error.message || 'Erro interno do servidor',
  })
}
