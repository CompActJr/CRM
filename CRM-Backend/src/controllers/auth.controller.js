import * as authService from '../services/auth.service.js'
import { clearSessionCookie, setSessionCookie, signJwt } from '../utils/jwt.js'

export const login = async (request, response, next) => {
  try {
    const usuario = await authService.login(request.body)
    const token = signJwt({
      sub: usuario.id,
      perfilAcesso: usuario.perfilAcesso,
    })

    setSessionCookie(request, response, token)
    response.json({ usuario, token })
  } catch (error) {
    next(error)
  }
}

export const logout = (request, response) => {
  clearSessionCookie(request, response)
  response.status(204).send()
}

export const me = async (request, response, next) => {
  try {
    const usuario = await authService.getSessionUsuario(request.user?.id)
    response.json({ usuario })
  } catch (error) {
    next(error)
  }
}
