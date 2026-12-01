import * as arquivosService from '../services/arquivos.service.js'

export const list = async (request, response, next) => {
  try {
    const arquivos = await arquivosService.listArquivos(request.query)
    response.json(arquivos)
  } catch (error) {
    next(error)
  }
}

export const upload = async (request, response, next) => {
  try {
    const arquivo = await arquivosService.createArquivo(
      request.file,
      request.body,
      request.user.id
    )
    response.status(201).json(arquivo)
  } catch (error) {
    next(error)
  }
}

const INLINE_PREVIEW_MIMES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'text/plain; charset=utf-8',
])

export const download = async (request, response, next) => {
  try {
    const { arquivo, filePath } = await arquivosService.getArquivoForDownload(request.params.id)
    const fallbackName = arquivo.nomeOriginal.replace(/[^\x20-\x7E]/g, '_').replace(/"/g, '')
    const encodedName = encodeURIComponent(arquivo.nomeOriginal)
    const wantsInline = request.query.inline === '1' || request.query.inline === 'true'
    const dispositionType = wantsInline && INLINE_PREVIEW_MIMES.has(arquivo.mimeType) ? 'inline' : 'attachment'

    response.setHeader('Content-Type', arquivo.mimeType)
    response.setHeader('X-Content-Type-Options', 'nosniff')
    response.setHeader(
      'Content-Disposition',
      `${dispositionType}; filename="${fallbackName}"; filename*=UTF-8''${encodedName}`
    )
    response.sendFile(filePath)
  } catch (error) {
    next(error)
  }
}

export const remove = async (request, response, next) => {
  try {
    await arquivosService.deleteArquivo(request.params.id, request.user)
    response.status(204).send()
  } catch (error) {
    next(error)
  }
}

