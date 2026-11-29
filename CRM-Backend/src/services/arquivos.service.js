import path from 'path'
import { ErrorMessages } from '../config/constants.js'
import { deletePrivateFile, getPrivateFilePath, savePrivateFile } from '../lib/localStorage.js'
import prisma from '../lib/prisma.js'

const CANONICAL_MIME_BY_EXT = {
  pdf: 'application/pdf',
  txt: 'text/plain; charset=utf-8',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
}

const parseId = (value) => {
  if (value === undefined || value === null || value === '') return null
  const parsed = Number(value)
  if (!Number.isInteger(parsed) || parsed < 1) return Number.NaN
  return parsed
}

const getExtension = (filename = '') => {
  const ext = path.extname(String(filename)).replace('.', '').toLowerCase()
  return ext
}

const assertValidDocumentBuffer = (buffer, extension) => {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    const error = new Error(ErrorMessages.arquivoRequired)
    error.statusCode = 400
    throw error
  }

  if (extension === 'pdf') {
    const head = buffer.subarray(0, 16).toString('ascii')
    if (!head.includes('%PDF-')) {
      const error = new Error('O arquivo enviado não possui cabeçalho PDF válido.')
      error.statusCode = 400
      throw error
    }
    return
  }

  if (extension === 'docx') {
    const isZip = buffer.length >= 4 && buffer[0] === 0x50 && buffer[1] === 0x4b && buffer[2] === 0x03 && buffer[3] === 0x04
    if (!isZip) {
      const error = new Error('O arquivo enviado não é um documento DOCX válido.')
      error.statusCode = 400
      throw error
    }
    return
  }

  if (extension === 'txt') {
    if (buffer.includes(0x00)) {
      const error = new Error('O arquivo .txt contém conteúdo binário inválido.')
      error.statusCode = 400
      throw error
    }
  }
}

const resolveEntityRelation = async (body = {}) => {
  const links = [
    { key: 'leadId', tipo: 'Lead', model: prisma.lead },
    { key: 'negocioId', tipo: 'Negocio', model: prisma.negocio },
    { key: 'propostaId', tipo: 'Proposta', model: prisma.proposta },
    { key: 'interacaoId', tipo: 'Interacao', model: prisma.interacao },
  ]

  const active = []
  for (const link of links) {
    const parsed = parseId(body[link.key])
    if (Number.isNaN(parsed)) {
      const error = new Error(ErrorMessages.arquivoEntidadeInvalid)
      error.statusCode = 400
      throw error
    }
    if (parsed !== null) {
      active.push({ ...link, id: parsed })
    }
  }

  if (active.length > 1) {
    const error = new Error('Vincule o arquivo a apenas uma entidade por envio.')
    error.statusCode = 400
    throw error
  }

  if (active.length === 0) {
    return {
      entidadeTipo: 'Geral',
      leadId: null,
      negocioId: null,
      propostaId: null,
      interacaoId: null,
    }
  }

  const target = active[0]
  const exists = await target.model.findUnique({ where: { id: target.id }, select: { id: true } })
  if (!exists) {
    const error = new Error(ErrorMessages.arquivoEntidadeInvalid)
    error.statusCode = 404
    throw error
  }

  return {
    entidadeTipo: target.tipo,
    leadId: target.key === 'leadId' ? target.id : null,
    negocioId: target.key === 'negocioId' ? target.id : null,
    propostaId: target.key === 'propostaId' ? target.id : null,
    interacaoId: target.key === 'interacaoId' ? target.id : null,
  }
}

const mapArquivoToResponse = (arquivo) => ({
  id: arquivo.id,
  nomeOriginal: arquivo.nomeOriginal,
  mimeType: arquivo.mimeType,
  tamanhoBytes: arquivo.tamanhoBytes,
  extensao: arquivo.extensao,
  entidadeTipo: arquivo.entidadeTipo,
  leadId: arquivo.leadId,
  negocioId: arquivo.negocioId,
  propostaId: arquivo.propostaId,
  interacaoId: arquivo.interacaoId,
  usuarioId: arquivo.usuarioId,
  responsavel: arquivo.usuario?.nome ?? null,
  createdAt: arquivo.createdAt,
})

const arquivoInclude = {
  usuario: { select: { id: true, nome: true } },
}

export const listArquivos = async (query = {}) => {
  const where = {}

  if (query.entidadeTipo) {
    where.entidadeTipo = String(query.entidadeTipo)
  }

  for (const field of ['leadId', 'negocioId', 'propostaId', 'interacaoId']) {
    const parsed = parseId(query[field])
    if (Number.isNaN(parsed)) {
      const error = new Error(ErrorMessages.arquivoEntidadeInvalid)
      error.statusCode = 400
      throw error
    }
    if (parsed !== null) {
      where[field] = parsed
    }
  }

  const arquivos = await prisma.arquivo.findMany({
    where,
    include: arquivoInclude,
    orderBy: { createdAt: 'desc' },
  })

  return arquivos.map(mapArquivoToResponse)
}

export const createArquivo = async (file, body, usuarioId) => {
  if (!file || !file.buffer) {
    const error = new Error(ErrorMessages.arquivoRequired)
    error.statusCode = 400
    throw error
  }

  const extension = getExtension(file.originalname)
  const canonicalMime = CANONICAL_MIME_BY_EXT[extension]
  if (!canonicalMime) {
    const error = new Error(ErrorMessages.arquivoInvalidType)
    error.statusCode = 400
    throw error
  }

  assertValidDocumentBuffer(file.buffer, extension)

  const relation = await resolveEntityRelation(body)
  const nomeOriginal = path.basename(String(file.originalname || `arquivo.${extension}`)).slice(0, 255)
  const chaveStorage = await savePrivateFile(file.buffer, extension)

  try {
    const arquivo = await prisma.arquivo.create({
      data: {
        nomeOriginal,
        chaveStorage,
        mimeType: canonicalMime,
        tamanhoBytes: file.size ?? file.buffer.length,
        extensao: extension,
        ...relation,
        usuarioId,
      },
      include: arquivoInclude,
    })

    return mapArquivoToResponse(arquivo)
  } catch (error) {
    await deletePrivateFile(chaveStorage)
    throw error
  }
}

export const getArquivoForDownload = async (idParam) => {
  const id = parseId(idParam)
  if (!id || Number.isNaN(id)) {
    const error = new Error(ErrorMessages.invalidArquivoId)
    error.statusCode = 400
    throw error
  }

  const arquivo = await prisma.arquivo.findUnique({ where: { id } })
  if (!arquivo) {
    const error = new Error(ErrorMessages.arquivoNotFound)
    error.statusCode = 404
    throw error
  }

  try {
    const filePath = await getPrivateFilePath(arquivo.chaveStorage)
    return { arquivo, filePath }
  } catch {
    const error = new Error(ErrorMessages.arquivoNotFound)
    error.statusCode = 404
    throw error
  }
}

export const deleteArquivo = async (idParam, requester) => {
  const id = parseId(idParam)
  if (!id || Number.isNaN(id)) {
    const error = new Error(ErrorMessages.invalidArquivoId)
    error.statusCode = 400
    throw error
  }

  const existing = await prisma.arquivo.findUnique({ where: { id } })
  if (!existing) {
    const error = new Error(ErrorMessages.arquivoNotFound)
    error.statusCode = 404
    throw error
  }

  const isAdmin = requester?.perfilAcesso === 'Administrador'
  const isOwner = requester?.id === existing.usuarioId
  if (!isAdmin && !isOwner) {
    const error = new Error(ErrorMessages.accessDenied)
    error.statusCode = 403
    throw error
  }

  await prisma.arquivo.delete({ where: { id } })
  await deletePrivateFile(existing.chaveStorage)
}

