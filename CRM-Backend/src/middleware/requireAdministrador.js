import { ErrorMessages } from '../config/constants.js'

export const requireAdministrador = (request, _response, next) => {
  try {
    const usuario = request.user
    if (!usuario) {
      const error = new Error(ErrorMessages.authRequired)
      error.statusCode = 401
      throw error
    }

    if (!usuario.ativo || usuario.perfilAcesso !== 'Administrador') {
      const error = new Error(ErrorMessages.accessDenied)
      error.statusCode = 403
      throw error
    }

    next()
  } catch (error) {
    next(error)
  }
}
