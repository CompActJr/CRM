import crypto from 'crypto'
import fs from 'fs/promises'
import path from 'path'
import { Config } from '../config/constants.js'

const AVATAR_MIME_TO_EXT = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
}

const isValidImageBuffer = (buffer, ext) => {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return false
  if (ext === 'jpg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff
  }
  if (ext === 'png') {
    return buffer.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))
  }
  if (ext === 'gif') {
    const header = buffer.subarray(0, 6).toString('ascii')
    return header === 'GIF87a' || header === 'GIF89a'
  }
  if (ext === 'webp') {
    return (
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP'
    )
  }
  return false
}

const AVATAR_PUBLIC_PREFIX = '/uploads/avatars/'

export const getUploadRootDir = () => Config.storage.uploadDir

export const getAvatarsDir = () => path.join(getUploadRootDir(), 'avatars')

export const getPrivateFilesDir = () => path.join(getUploadRootDir(), 'arquivos')

export const ensureStorageDirs = async () => {
  await fs.mkdir(getAvatarsDir(), { recursive: true, mode: 0o755 })
  await fs.mkdir(getPrivateFilesDir(), { recursive: true, mode: 0o750 })
}

export const resolveSafeStoragePath = (relativeKey) => {
  const rootDir = path.resolve(getUploadRootDir())
  const normalizedKey = String(relativeKey || '').replace(/^\/+/, '')
  const resolved = path.resolve(rootDir, normalizedKey)

  if (!resolved.startsWith(`${rootDir}${path.sep}`)) {
    const error = new Error('Caminho de armazenamento inválido.')
    error.statusCode = 400
    throw error
  }

  return resolved
}

export const saveAvatarFile = async (buffer, usuarioId, mimetype) => {
  const extension = AVATAR_MIME_TO_EXT[mimetype]
  if (!extension || !isValidImageBuffer(buffer, extension)) {
    const error = new Error('Formato de imagem inválido. Envie imagens JPG, PNG, WEBP ou GIF válidas.')
    error.statusCode = 400
    throw error
  }

  await ensureStorageDirs()

  const filename = `avatar-u${usuarioId}-${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${extension}`
  const targetPath = path.join(getAvatarsDir(), filename)

  await fs.writeFile(targetPath, buffer, { mode: 0o644 })

  return `${AVATAR_PUBLIC_PREFIX}${filename}`
}

export const deleteAvatarFile = async (avatarUrl) => {
  if (!avatarUrl || typeof avatarUrl !== 'string') return
  if (!avatarUrl.startsWith(AVATAR_PUBLIC_PREFIX)) return

  const filename = avatarUrl.slice(AVATAR_PUBLIC_PREFIX.length)
  if (!filename || filename.includes('/') || filename.includes('\\')) return

  try {
    const targetPath = resolveSafeStoragePath(path.join('avatars', filename))
    await fs.unlink(targetPath)
  } catch (error) {
    if (error.code !== 'ENOENT') {
      console.error('Erro ao remover avatar do disco:', error.message)
    }
  }
}

export const savePrivateFile = async (buffer, extension) => {
  await ensureStorageDirs()

  const now = new Date()
  const yearMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
  const folderRelative = path.posix.join('arquivos', yearMonth)
  const folderAbsolute = resolveSafeStoragePath(folderRelative)

  await fs.mkdir(folderAbsolute, { recursive: true, mode: 0o750 })

  const safeExt = String(extension || '').replace(/[^a-z0-9]/gi, '').toLowerCase()
  const filename = `${crypto.randomUUID()}.${safeExt}`
  const storageKey = path.posix.join(folderRelative, filename)
  const targetPath = resolveSafeStoragePath(storageKey)

  await fs.writeFile(targetPath, buffer, { mode: 0o640 })

  return storageKey
}

export const getPrivateFilePath = async (storageKey) => {
  if (!storageKey || !String(storageKey).startsWith('arquivos/')) {
    const error = new Error('Chave de arquivo inválida.')
    error.statusCode = 400
    throw error
  }

  const targetPath = resolveSafeStoragePath(storageKey)
  await fs.access(targetPath)
  return targetPath
}

export const deletePrivateFile = async (storageKey) => {
  if (!storageKey || !String(storageKey).startsWith('arquivos/')) return

  try {
    const targetPath = resolveSafeStoragePath(storageKey)
    await fs.unlink(targetPath)
  } catch (error) {
    if (error.code !== 'ENOENT') {
      console.error('Erro ao remover arquivo do disco:', error.message)
    }
  }
}
