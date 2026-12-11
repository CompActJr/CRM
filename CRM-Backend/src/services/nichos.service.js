import { ErrorMessages } from '../config/constants.js'
import prisma from '../lib/prisma.js'
import { mapNichoToResponse } from '../utils/nichoMapper.js'

const GENERIC_PREFIXES = [
  'escritorio de',
  'escritorio',
  'studio de',
  'estudio de',
  'clinica de',
  'consultorio de',
  'loja de',
  'oficina de',
  'empresa de',
  'agencia de',
  'servicos de',
  'servico de',
  'comercio de',
  'centro de',
  'casa de',
  'salao de',
  'espaco de',
  'instituto de',
  'grupo de',
  'rede de',
  'atelier de',
  'atelie de',
]

const STOPWORDS = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'em', 'para', 'com', 'a', 'o'])

const parseNichoId = (id) => {
  const parsed = Number(id)
  if (!id || Number.isNaN(parsed) || parsed < 1) return null
  return parsed
}

export const normalizeNichoText = (value = '') =>
  String(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

const singularizeToken = (token) => {
  if (token.length <= 3) return token
  if (token.endsWith('oes') && token.length > 4) return `${token.slice(0, -3)}ao`
  if (token.endsWith('aes') && token.length > 4) return `${token.slice(0, -3)}ao`
  if (token.endsWith('is') && token.length > 4) return `${token.slice(0, -2)}l`
  if (token.endsWith('ns') && token.length > 4) return `${token.slice(0, -2)}m`
  if (token.endsWith('s') && !token.endsWith('ss')) return token.slice(0, -1)
  return token
}

const stripPrefixes = (normalized) => {
  let result = normalized
  for (const prefix of GENERIC_PREFIXES) {
    if (result.startsWith(`${prefix} `) && result.length > prefix.length + 1) {
      result = result.slice(prefix.length).trim()
    }
  }
  return result
}

const extractCoreTokens = (value) => {
  const normalized = stripPrefixes(normalizeNichoText(value))
  return normalized
    .split(' ')
    .filter((token) => token && !STOPWORDS.has(token))
    .map(singularizeToken)
}

const levenshteinDistance = (a, b) => {
  if (a === b) return 0
  if (!a.length) return b.length
  if (!b.length) return a.length

  const prev = Array.from({ length: b.length + 1 }, (_, idx) => idx)
  const curr = new Array(b.length + 1)

  for (let i = 1; i <= a.length; i += 1) {
    curr[0] = i
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      curr[j] = Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost)
    }
    for (let j = 0; j <= b.length; j += 1) {
      prev[j] = curr[j]
    }
  }

  return prev[b.length]
}

const areVariantsSimilar = (candidateText, existingText) => {
  const normA = normalizeNichoText(candidateText)
  const normB = normalizeNichoText(existingText)
  if (!normA || !normB) return false
  if (normA === normB) return true

  const tokensA = extractCoreTokens(normA)
  const tokensB = extractCoreTokens(normB)
  const coreA = tokensA.join(' ')
  const coreB = tokensB.join(' ')

  if (coreA && coreB && coreA === coreB) return true

  if (coreA.length >= 4 && coreB.length >= 4) {
    const maxLen = Math.max(coreA.length, coreB.length)
    const dist = levenshteinDistance(coreA, coreB)
    if (1 - dist / maxLen >= 0.85) return true
  }

  if (tokensA.length > 0 && tokensB.length > 0) {
    const setA = new Set(tokensA)
    const setB = new Set(tokensB)
    let intersection = 0
    for (const token of setA) {
      if (setB.has(token)) intersection += 1
    }
    const union = new Set([...setA, ...setB]).size
    if (union > 0 && intersection / union >= 0.75) return true
  }

  return false
}

const parseSinonimos = (sinonimosInput) => {
  if (!sinonimosInput) return []
  const rawList = Array.isArray(sinonimosInput)
    ? sinonimosInput
    : String(sinonimosInput).split(',')
  const seen = new Set()
  const result = []

  for (const item of rawList) {
    const trimmed = String(item ?? '').trim()
    if (!trimmed) continue
    const norm = normalizeNichoText(trimmed)
    if (!norm || seen.has(norm)) continue
    seen.add(norm)
    result.push(trimmed)
  }
  return result
}

const findSimilarExistingNicho = async (nome, sinonimos = [], excludeId = null) => {
  const existingNichos = await prisma.nicho.findMany({
    where: excludeId ? { NOT: { id: excludeId } } : undefined,
    orderBy: { nome: 'asc' },
  })

  const termsToCheck = [nome, ...sinonimos]

  for (const existing of existingNichos) {
    const existingTerms = [existing.nome, ...(existing.sinonimos ?? [])]
    for (const term of termsToCheck) {
      if (existingTerms.some((existingTerm) => areVariantsSimilar(term, existingTerm))) {
        return existing
      }
    }
  }

  return null
}

const buildNichoData = async (body, excludeId = null) => {
  const nome = body.nome?.trim()
  if (!nome) {
    const error = new Error(ErrorMessages.nichoNomeRequired)
    error.statusCode = 400
    throw error
  }

  const nomeNormalizado = normalizeNichoText(nome)
  if (!nomeNormalizado) {
    const error = new Error(ErrorMessages.nichoNomeRequired)
    error.statusCode = 400
    throw error
  }

  const sinonimos = parseSinonimos(body.sinonimos).filter(
    (item) => normalizeNichoText(item) !== nomeNormalizado
  )

  const similar = await findSimilarExistingNicho(nome, sinonimos, excludeId)
  if (similar) {
    const error = new Error(
      `Variante semelhante ao nicho já cadastrado "${similar.nome}". Utilize o nicho existente ou cadastre como sinônimo.`
    )
    error.statusCode = 409
    throw error
  }

  const data = {
    nome,
    nomeNormalizado,
    sinonimos,
  }

  if (body.ativo !== undefined) {
    data.ativo = Boolean(body.ativo)
  }

  return data
}

export const listNichos = async (query = {}) => {
  const onlyActive = query.ativos === 'true' || query.ativos === '1'
  const nichos = await prisma.nicho.findMany({
    where: onlyActive ? { ativo: true } : undefined,
    orderBy: { nome: 'asc' },
  })
  return nichos.map(mapNichoToResponse)
}

export const getNichoById = async (idParam) => {
  const id = parseNichoId(idParam)
  if (!id) {
    const error = new Error(ErrorMessages.invalidNichoId)
    error.statusCode = 400
    throw error
  }

  const nicho = await prisma.nicho.findUnique({ where: { id } })
  if (!nicho) {
    const error = new Error(ErrorMessages.nichoNotFound)
    error.statusCode = 404
    throw error
  }

  return mapNichoToResponse(nicho)
}

export const createNicho = async (body) => {
  const data = await buildNichoData(body)
  try {
    const nicho = await prisma.nicho.create({ data })
    return mapNichoToResponse(nicho)
  } catch (error) {
    if (error.code === 'P2002') {
      const duplicate = new Error(ErrorMessages.nichoNomeInUse)
      duplicate.statusCode = 409
      throw duplicate
    }
    throw error
  }
}

export const updateNicho = async (idParam, body) => {
  const id = parseNichoId(idParam)
  if (!id) {
    const error = new Error(ErrorMessages.invalidNichoId)
    error.statusCode = 400
    throw error
  }

  const existing = await prisma.nicho.findUnique({ where: { id } })
  if (!existing) {
    const error = new Error(ErrorMessages.nichoNotFound)
    error.statusCode = 404
    throw error
  }

  const data = await buildNichoData(body, id)
  try {
    const nicho = await prisma.$transaction(async (tx) => {
      const updated = await tx.nicho.update({ where: { id }, data })
      if (updated.nome !== existing.nome) {
        await tx.lead.updateMany({
          where: { nichoId: id },
          data: { nicho: updated.nome },
        })
      }
      return updated
    })
    return mapNichoToResponse(nicho)
  } catch (error) {
    if (error.code === 'P2002') {
      const duplicate = new Error(ErrorMessages.nichoNomeInUse)
      duplicate.statusCode = 409
      throw duplicate
    }
    throw error
  }
}

export const deleteNicho = async (idParam) => {
  const id = parseNichoId(idParam)
  if (!id) {
    const error = new Error(ErrorMessages.invalidNichoId)
    error.statusCode = 400
    throw error
  }

  const existing = await prisma.nicho.findUnique({ where: { id } })
  if (!existing) {
    const error = new Error(ErrorMessages.nichoNotFound)
    error.statusCode = 404
    throw error
  }

  await prisma.$transaction(async (tx) => {
    await tx.lead.updateMany({
      where: { nichoId: id },
      data: { nicho: existing.nome, nichoId: null },
    })
    await tx.nicho.delete({ where: { id } })
  })
}

export const resolveActiveNichoForLead = async (
  { nichoId, nicho },
  existingNichoId = null,
  existingNichoNome = null
) => {
  const parsedId = parseNichoId(nichoId)
  if (parsedId) {
    const found = await prisma.nicho.findUnique({ where: { id: parsedId } })
    if (found && (found.ativo || found.id === existingNichoId)) {
      return found
    }
    if (
      !found &&
      !existingNichoId &&
      existingNichoNome &&
      nicho?.trim() &&
      normalizeNichoText(nicho) === normalizeNichoText(existingNichoNome)
    ) {
      return { id: null, nome: existingNichoNome }
    }
    const error = new Error(ErrorMessages.nichoNotFound)
    error.statusCode = 400
    throw error
  }

  const nomeInput = nicho?.trim()
  if (!nomeInput) {
    const error = new Error(ErrorMessages.nichoRequired)
    error.statusCode = 400
    throw error
  }

  const normInput = normalizeNichoText(nomeInput)
  const nichos = await prisma.nicho.findMany()
  const match = nichos.find((item) => {
    if (!item.ativo && item.id !== existingNichoId) return false
    if (item.nomeNormalizado === normInput) return true
    return (item.sinonimos ?? []).some((sin) => normalizeNichoText(sin) === normInput)
  })

  if (!match) {
    if (existingNichoNome && normalizeNichoText(existingNichoNome) === normInput) {
      return { id: null, nome: existingNichoNome }
    }
    const error = new Error(ErrorMessages.nichoNotFound)
    error.statusCode = 400
    throw error
  }

  return match
}

