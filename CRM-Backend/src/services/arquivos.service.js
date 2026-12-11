import path from 'path'
import { ErrorMessages } from '../config/constants.js'
import { deletePrivateFile, getPrivateFilePath, savePrivateFile } from '../lib/localStorage.js'
import prisma from '../lib/prisma.js'

const EXTENSION_MIME_BASE = {
  pdf: 'application/pdf',
  txt: 'text/plain',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
}

const CANONICAL_MIME_BY_EXT = {
  ...EXTENSION_MIME_BASE,
  txt: 'text/plain; charset=utf-8',
}

export const ALLOWED_ARQUIVO_EXTENSIONS = new Set(Object.keys(CANONICAL_MIME_BY_EXT))

export const ALLOWED_ARQUIVO_MIME_TYPES = new Set([
  ...Object.values(EXTENSION_MIME_BASE),
  'image/jpg',
  'application/octet-stream',
])

const OLE2_HEADER = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])
const ZIP_LOCAL_FILE_HEADER = Buffer.from([0x50, 0x4b, 0x03, 0x04])
const PNG_HEADER = Buffer.from([0x89, 0x50, 0x4e, 0x47])
const JPEG_HEADER = Buffer.from([0xff, 0xd8, 0xff])

const hasHeaderAtStart = (buffer, expected) =>
  buffer.length >= expected.length && buffer.subarray(0, expected.length).equals(expected)

const BUFFER_VALIDATORS = {
  pdf: {
    check: (buffer) => buffer.subarray(0, 16).toString('ascii').includes('%PDF-'),
    message: () => 'O arquivo enviado não possui cabeçalho PDF válido.',
  },
  png: {
    check: (buffer) => hasHeaderAtStart(buffer, PNG_HEADER),
    message: () => 'O arquivo enviado não é uma imagem PNG válida.',
  },
  jpeg: {
    check: (buffer) => hasHeaderAtStart(buffer, JPEG_HEADER),
    message: () => 'O arquivo enviado não é uma imagem JPEG válida.',
  },
  ooxml: {
    check: (buffer) => hasHeaderAtStart(buffer, ZIP_LOCAL_FILE_HEADER),
    message: (ext) => `O arquivo enviado não é um documento ${ext.toUpperCase()} válido.`,
  },
  ole2: {
    check: (buffer, ext) =>
      hasHeaderAtStart(buffer, OLE2_HEADER) ||
      (ext === 'doc' && buffer.subarray(0, 5).toString('ascii') === '{\\rtf'),
    message: (ext) => `O arquivo enviado não é um documento ${ext.toUpperCase()} válido.`,
  },
  txt: {
    check: (buffer) => !buffer.includes(0x00),
    message: () => 'O arquivo .txt contém conteúdo binário inválido.',
  },
}

const VALIDATOR_KEY_BY_EXT = {
  pdf: 'pdf',
  png: 'png',
  jpg: 'jpeg',
  jpeg: 'jpeg',
  docx: 'ooxml',
  xlsx: 'ooxml',
  pptx: 'ooxml',
  doc: 'ole2',
  xls: 'ole2',
  ppt: 'ole2',
  txt: 'txt',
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

  const validator = BUFFER_VALIDATORS[VALIDATOR_KEY_BY_EXT[extension]]
  if (validator && !validator.check(buffer, extension)) {
    const error = new Error(validator.message(extension))
    error.statusCode = 400
    throw error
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

  const requestedEntidadeTipo = String(body.entidadeTipo ?? '').trim()

  if (active.length === 0) {
    if (requestedEntidadeTipo === 'Contrato') {
      const error = new Error('Vincule o contrato a um negócio válido.')
      error.statusCode = 400
      throw error
    }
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

  if (requestedEntidadeTipo === 'Contrato' && target.key !== 'negocioId') {
    const error = new Error('Arquivos de contrato devem estar vinculados diretamente a um negócio.')
    error.statusCode = 400
    throw error
  }

  const resolvedEntidadeTipo =
    requestedEntidadeTipo === 'Contrato' && target.key === 'negocioId'
      ? 'Contrato'
      : target.tipo

  return {
    entidadeTipo: resolvedEntidadeTipo,
    leadId: target.key === 'leadId' ? target.id : null,
    negocioId: target.key === 'negocioId' ? target.id : null,
    propostaId: target.key === 'propostaId' ? target.id : null,
    interacaoId: target.key === 'interacaoId' ? target.id : null,
  }
}

const VALID_ENTIDADE_TIPOS = new Set([
  'Lead',
  'Negocio',
  'Proposta',
  'Interacao',
  'Contrato',
  'Geral',
])

export const mapArquivoToResponse = (arquivo) => ({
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
    const entidadeTipo = String(query.entidadeTipo).trim()
    if (!VALID_ENTIDADE_TIPOS.has(entidadeTipo)) {
      const error = new Error(ErrorMessages.arquivoEntidadeInvalid)
      error.statusCode = 400
      throw error
    }
    where.entidadeTipo = entidadeTipo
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

