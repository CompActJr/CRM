import crypto from 'crypto'
import { Config } from '../config/constants.js'

const DEV_FALLBACK_SECRET = 'crm-dev-local-jwt-secret-nao-usar-em-producao'
let warnedMissingSecret = false

const getJwtSecret = () => {
  const configured = Config.auth.jwtSecret.trim()
  if (configured) return configured

  if (process.env.NODE_ENV === 'production') {
    throw new Error('JWT_SECRET é obrigatório quando NODE_ENV=production.')
  }

  if (!warnedMissingSecret) {
    warnedMissingSecret = true
    console.warn(
      '[Auth] AVISO: JWT_SECRET não configurado; usando chave temporária apenas para desenvolvimento.'
    )
  }
  return DEV_FALLBACK_SECRET
}

export const assertAuthConfig = () => {
  getJwtSecret()
}

export const parseDurationSeconds = (duration = '7d') => {
  if (typeof duration === 'number' && Number.isFinite(duration)) {
    return Math.max(60, Math.floor(duration))
  }

  const raw = String(duration || '').trim()
  const match = raw.match(/^(\d+)([smhd])?$/i)
  if (!match) return 7 * 24 * 60 * 60

  const value = Number(match[1])
  const unit = (match[2] || 's').toLowerCase()
  const multipliers = {
    s: 1,
    m: 60,
    h: 60 * 60,
    d: 24 * 60 * 60,
  }
  return value * multipliers[unit]
}

const toBase64Url = (input) =>
  Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')

const fromBase64Url = (input) => {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/')
  const padLength = (4 - (padded.length % 4)) % 4
  return Buffer.from(padded + '='.repeat(padLength), 'base64')
}

export const signJwt = (payload, expiresIn = Config.auth.jwtExpiresIn) => {
  const secret = getJwtSecret()
  const nowSeconds = Math.floor(Date.now() / 1000)
  const ttlSeconds = parseDurationSeconds(expiresIn)

  const headerPart = toBase64Url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))
  const payloadPart = toBase64Url(
    JSON.stringify({
      ...payload,
      iat: nowSeconds,
      exp: nowSeconds + ttlSeconds,
    })
  )

  const signingInput = `${headerPart}.${payloadPart}`
  const signature = toBase64Url(
    crypto.createHmac('sha256', secret).update(signingInput).digest()
  )

  return `${signingInput}.${signature}`
}

export const verifyJwt = (token) => {
  if (!token || typeof token !== 'string') return null

  const parts = token.split('.')
  if (parts.length !== 3) return null

  const [headerPart, payloadPart, signaturePart] = parts

  try {
    const header = JSON.parse(fromBase64Url(headerPart).toString('utf8'))
    if (header?.alg !== 'HS256') return null

    const secret = getJwtSecret()
    const signingInput = `${headerPart}.${payloadPart}`
    const expectedSig = crypto.createHmac('sha256', secret).update(signingInput).digest()
    const receivedSig = fromBase64Url(signaturePart)

    if (expectedSig.length !== receivedSig.length) return null
    if (!crypto.timingSafeEqual(expectedSig, receivedSig)) return null

    const payload = JSON.parse(fromBase64Url(payloadPart).toString('utf8'))
    const nowSeconds = Math.floor(Date.now() / 1000)
    if (!payload?.exp || payload.exp <= nowSeconds) return null

    return payload
  } catch {
    return null
  }
}

export const parseCookies = (cookieHeader = '') => {
  const cookies = {}
  if (!cookieHeader) return cookies

  for (const part of String(cookieHeader).split(';')) {
    const eqIndex = part.indexOf('=')
    if (eqIndex <= 0) continue
    const key = part.slice(0, eqIndex).trim()
    const rawValue = part.slice(eqIndex + 1).trim()
    try {
      cookies[key] = decodeURIComponent(rawValue)
    } catch {
      cookies[key] = rawValue
    }
  }

  return cookies
}

const shouldUseSecureCookie = (request) => {
  if (Config.auth.cookieSecure === 'true') return true
  if (Config.auth.cookieSecure === 'false') return false
  return Boolean(request.secure || request.headers['x-forwarded-proto'] === 'https')
}

export const setSessionCookie = (request, response, token) => {
  const maxAgeMs = parseDurationSeconds(Config.auth.jwtExpiresIn) * 1000
  response.cookie(Config.auth.cookieName, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: shouldUseSecureCookie(request),
    path: '/',
    maxAge: maxAgeMs,
  })
}

export const clearSessionCookie = (request, response) => {
  response.clearCookie(Config.auth.cookieName, {
    httpOnly: true,
    sameSite: 'lax',
    secure: shouldUseSecureCookie(request),
    path: '/',
  })
}

