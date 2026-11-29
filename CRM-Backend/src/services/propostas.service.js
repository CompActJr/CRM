import { ErrorMessages } from '../config/constants.js'
import prisma from '../lib/prisma.js'
import { parseValorEstimado } from '../utils/currency.js'
import { parseDateInput } from '../utils/date.js'
import {
  PropostaStatusValidos,
  mapPropostaToResponse,
  propostaInclude,
  propostaPdfInclude,
} from '../utils/propostaMapper.js'
import { buildPropostaPdfBuffer, buildPropostaPdfFilename } from '../utils/propostaPdf.js'
import { randomUUID } from 'node:crypto'
import {
  deletePropostaAnexoFromSupabase,
  uploadPropostaAnexoToSupabase,
  createPropostaAnexoSignedUrl,
} from '../lib/supabaseStorage.js'

const EXTENSOES_POR_MIME = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'application/pdf': 'pdf',
  'application/msword': 'doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'application/vnd.ms-excel': 'xls',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
  'application/vnd.ms-powerpoint': 'ppt',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'pptx',
}


const parseId = (value) => {
  const parsed = Number(value)
  if (!value || Number.isNaN(parsed) || parsed < 1) return null
  return parsed
}

const parseUsuarioId = (usuarioId) => {
  const parsed = Number(usuarioId)
  if (!usuarioId || Number.isNaN(parsed) || parsed < 1) return null
  return parsed
}

const parseStatus = (value) => {
  if (!value) return 'Rascunho'
  const normalized = String(value).trim()
  if (normalized === 'Em negociação') return 'EmNegociacao'
  if (PropostaStatusValidos.includes(normalized)) return normalized
  return null
}

const buildPropostaData = async (body, negocioId) => {
  const titulo = body.titulo?.trim()
  if (!titulo) {
    const error = new Error(ErrorMessages.propostaTituloRequired)
    error.statusCode = 400
    throw error
  }

  const valor = parseValorEstimado(body.valor)
  if (valor === null) {
    const error = new Error(ErrorMessages.propostaValorInvalid)
    error.statusCode = 400
    throw error
  }

  if (!body.dataProposta) {
    const error = new Error(ErrorMessages.propostaDataRequired)
    error.statusCode = 400
    throw error
  }

  const dataProposta = parseDateInput(body.dataProposta)
  if (!dataProposta) {
    const error = new Error(ErrorMessages.propostaDataInvalid)
    error.statusCode = 400
    throw error
  }

  const status = parseStatus(body.status)
  if (!status) {
    const error = new Error(ErrorMessages.propostaStatusInvalid)
    error.statusCode = 400
    throw error
  }

  const usuarioId = parseUsuarioId(body.usuarioId)
  if (!usuarioId) {
    const error = new Error(ErrorMessages.invalidUsuarioId)
    error.statusCode = 400
    throw error
  }

  const usuario = await prisma.usuario.findUnique({ where: { id: usuarioId } })
  if (!usuario) {
    const error = new Error(ErrorMessages.usuarioNotFound)
    error.statusCode = 400
    throw error
  }

  const negocio = await prisma.negocio.findUnique({ where: { id: negocioId } })
  if (!negocio) {
    const error = new Error(ErrorMessages.negocioNotFound)
    error.statusCode = 404
    throw error
  }

  return {
    titulo,
    valor,
    status,
    dataProposta,
    observacoes: body.observacoes?.trim() || null,
    negocioId,
    usuarioId,
  }
}

export const listPropostasByNegocio = async (negocioIdParam) => {
  const negocioId = parseId(negocioIdParam)
  if (!negocioId) {
    const error = new Error(ErrorMessages.invalidNegocioId)
    error.statusCode = 400
    throw error
  }

  const negocio = await prisma.negocio.findUnique({ where: { id: negocioId } })
  if (!negocio) {
    const error = new Error(ErrorMessages.negocioNotFound)
    error.statusCode = 404
    throw error
  }

  const propostas = await prisma.proposta.findMany({
    where: { negocioId },
    include: propostaInclude,
    orderBy: { dataProposta: 'desc' },
  })

  return propostas.map(mapPropostaToResponse)
}

export const createProposta = async (negocioIdParam, body) => {
  const negocioId = parseId(negocioIdParam)
  if (!negocioId) {
    const error = new Error(ErrorMessages.invalidNegocioId)
    error.statusCode = 400
    throw error
  }

  const data = await buildPropostaData(body, negocioId)

  const proposta = await prisma.proposta.create({
    data,
    include: propostaInclude,
  })

  return mapPropostaToResponse(proposta)
}

export const updateProposta = async (idParam, body) => {
  const id = parseId(idParam)
  if (!id) {
    const error = new Error(ErrorMessages.invalidPropostaId)
    error.statusCode = 400
    throw error
  }

  const existing = await prisma.proposta.findUnique({ where: { id } })
  if (!existing) {
    const error = new Error(ErrorMessages.propostaNotFound)
    error.statusCode = 404
    throw error
  }

  const data = await buildPropostaData(body, existing.negocioId)

  const proposta = await prisma.proposta.update({
    where: { id },
    data,
    include: propostaInclude,
  })

  return mapPropostaToResponse(proposta)
}

export const updatePropostaAnexo = async (idParam, file) => {
  const id = parseId(idParam)
  if (!id) {
    const error = new Error(ErrorMessages.invalidPropostaId)
    error.statusCode = 400
    throw error
  }

  if (!file || !file.buffer) {
    const error = new Error('Arquivo de proposta não fornecido.')
    error.statusCode = 400
    throw error
  }

  const existing = await prisma.proposta.findUnique({ where: { id } })
  if (!existing) {
    const error = new Error(ErrorMessages.propostaNotFound)
    error.statusCode = 404
    throw error
  }

  const extension = EXTENSOES_POR_MIME[file.mimetype]

  if (!extension) {
    const error = new Error('Formato de arquivo não permitido.')
    error.statusCode = 400
    throw error
  }

  const filename = `${id}/${randomUUID()}.${extension}`

  const filePath = await uploadPropostaAnexoToSupabase(
      file.buffer,
      filename,
      file.mimetype
  )

  let updated

  try {
    updated = await prisma.proposta.update({
      where: { id },
      data: { anexoPath: filePath },
      include: propostaInclude,
    })
  } catch (error) {
    // Se o banco falhar, tentamos remover o arquivo recém-enviado
    try {
      await deletePropostaAnexoFromSupabase(filePath)
    } catch (deleteError) {
      console.error('Erro ao remover novo anexo após falha no banco:', deleteError.message)
    }

    throw error
  }

  // Só excluímos o anexo antigo depois de salvar o novo no banco
  if (existing.anexoPath) {
    try {
      await deletePropostaAnexoFromSupabase(existing.anexoPath)
    } catch (error) {
      console.error('Erro ao excluir anexo antigo:', error.message)
    }
  }

  return mapPropostaToResponse(updated)
}

export const deletePropostaAnexo = async (idParam) => {
  const id = parseId(idParam)

  if (!id) {
    const error = new Error(ErrorMessages.invalidPropostaId)
    error.statusCode = 400
    throw error
  }

  const existing = await prisma.proposta.findUnique({
    where: { id },
    include: propostaInclude,
  })

  if (!existing) {
    const error = new Error(ErrorMessages.propostaNotFound)
    error.statusCode = 404
    throw error
  }

  if (!existing.anexoPath) {
    return mapPropostaToResponse(existing)
  }

  // Primeiro atualizamos o banco
  const updated = await prisma.proposta.update({
    where: { id },
    data: { anexoPath: null },
    include: propostaInclude,
  })

  // Depois removemos o objeto do Storage
  try {
    await deletePropostaAnexoFromSupabase(existing.anexoPath)
  } catch (error) {
    console.error('Erro ao excluir anexo do Supabase:', error.message)
  }

  return mapPropostaToResponse(updated)
}

export const deleteProposta = async (idParam) => {
  const id = parseId(idParam)
  if (!id) {
    const error = new Error(ErrorMessages.invalidPropostaId)
    error.statusCode = 400
    throw error
  }

  const existing = await prisma.proposta.findUnique({ where: { id } })
  if (!existing) {
    const error = new Error(ErrorMessages.propostaNotFound)
    error.statusCode = 404
    throw error
  }

  await prisma.proposta.delete({ where: { id } })

  if (existing.anexoPath) {
    try {
      await deletePropostaAnexoFromSupabase(existing.anexoPath)
    } catch (error) {
      console.error('Erro ao excluir anexo da proposta removida:', error.message)
    }
  }
}

export const exportPropostaPdf = async (idParam) => {
  const id = parseId(idParam)
  if (!id) {
    const error = new Error(ErrorMessages.invalidPropostaId)
    error.statusCode = 400
    throw error
  }

  const proposta = await prisma.proposta.findUnique({
    where: { id },
    include: propostaPdfInclude,
  })

  if (!proposta) {
    const error = new Error(ErrorMessages.propostaNotFound)
    error.statusCode = 404
    throw error
  }

  const buffer = await buildPropostaPdfBuffer(proposta)
  const filename = buildPropostaPdfFilename(proposta)

  return { buffer, filename }
}

export const getPropostaAnexoUrl = async (idParam) => {
  const id = parseId(idParam)

  if (!id) {
    const error = new Error(ErrorMessages.invalidPropostaId)
    error.statusCode = 400
    throw error
  }

  const proposta = await prisma.proposta.findUnique({
    where: { id },
  })

  if (!proposta) {
    const error = new Error(ErrorMessages.propostaNotFound)
    error.statusCode = 404
    throw error
  }

  if (!proposta.anexoPath) {
    const error = new Error('Esta proposta não possui anexo.')
    error.statusCode = 404
    throw error
  }

  return createPropostaAnexoSignedUrl(proposta.anexoPath, 3600)
}