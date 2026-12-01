import { Config, ErrorMessages } from '../config/constants.js'
import prisma from '../lib/prisma.js'
import { parseCookies, verifyJwt } from '../utils/jwt.js'

const extractRequestToken = (request) => {
  const cookies = parseCookies(request.headers.cookie)
  if (cookies[Config.auth.cookieName]) {
    return cookies[Config.auth.cookieName]
  }

  const authHeader = request.headers.authorization || ''
  if (authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim()
  }

  return null
}

export const requireAuth = async (request, _response, next) => {
  try {
    const token = extractRequestToken(request)
    const payload = verifyJwt(token)

    const usuarioId = Number(payload?.sub)
    if (!payload || !Number.isInteger(usuarioId) || usuarioId < 1) {
      const error = new Error(ErrorMessages.authRequired)
      error.statusCode = 401
      throw error
    }

    const usuario = await prisma.usuario.findFirst({
      where: { id: usuarioId, ativo: true },
      select: {
        id: true,
        nome: true,
        email: true,
        cargo: true,
        perfilAcesso: true,
        ativo: true,
      },
    })

    if (!usuario) {
      const error = new Error('Sessão expirada ou usuário inativo.')
      error.statusCode = 401
      throw error
    }

    request.user = usuario
    next()
  } catch (error) {
    next(error)
  }
}

