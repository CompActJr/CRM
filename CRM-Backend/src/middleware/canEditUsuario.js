import { ErrorMessages } from '../config/constants.js'

export const canEditUsuario = (request, _response, next) => {
  try {
    const requester = request.user
    const targetId = Number(request.params.id)

    if (!requester || !requester.ativo) {
      const error = new Error(ErrorMessages.authRequired)
      error.statusCode = 401
      throw error
    }

    const isAdmin = requester.perfilAcesso === 'Administrador'
    const isSelf = requester.id === targetId

    if (!isAdmin && !isSelf) {
      const error = new Error('Você não possui permissão para alterar os dados deste usuário.')
      error.statusCode = 403
      throw error
    }

    request.requester = requester
    request.isAdmin = isAdmin
    request.isSelf = isSelf

    next()
  } catch (error) {
    next(error)
  }
}
