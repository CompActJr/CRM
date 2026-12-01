import crypto from 'crypto'
import fs from 'fs/promises'
import path from 'path'
import prisma from '../src/lib/prisma.js'
import { ensureStorageDirs, getAvatarsDir } from '../src/lib/localStorage.js'

const MIME_TO_EXT = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
}

const inferExtension = (contentType, url) => {
  const mime = String(contentType || '').split(';')[0].trim().toLowerCase()
  if (MIME_TO_EXT[mime]) return MIME_TO_EXT[mime]

  const ext = path.extname(new URL(url).pathname).replace('.', '').toLowerCase()
  if (['jpg', 'jpeg', 'png', 'webp', 'gif'].includes(ext)) {
    return ext === 'jpeg' ? 'jpg' : ext
  }
  return 'png'
}

async function main() {
  await ensureStorageDirs()

  const usuarios = await prisma.usuario.findMany({
    where: {
      avatarUrl: {
        startsWith: 'http',
      },
    },
    select: {
      id: true,
      nome: true,
      avatarUrl: true,
    },
  })

  if (usuarios.length === 0) {
    console.log('Nenhum avatar com URL externa encontrado para migrar.')
    return
  }

  console.log(`Encontrados ${usuarios.length} avatar(es) externo(s) para migração...`)

  for (const usuario of usuarios) {
    try {
      const response = await fetch(usuario.avatarUrl)
      if (!response.ok) {
        console.warn(`[AVISO] Falha ao baixar avatar do usuário #${usuario.id} (${response.status}): ${usuario.avatarUrl}`)
        continue
      }

      const arrayBuffer = await response.arrayBuffer()
      const buffer = Buffer.from(arrayBuffer)
      const ext = inferExtension(response.headers.get('content-type'), usuario.avatarUrl)
      const filename = `avatar-u${usuario.id}-${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${ext}`
      const targetPath = path.join(getAvatarsDir(), filename)

      await fs.writeFile(targetPath, buffer, { mode: 0o644 })

      const localUrl = `/uploads/avatars/${filename}`
      await prisma.usuario.update({
        where: { id: usuario.id },
        data: { avatarUrl: localUrl },
      })

      console.log(`[OK] Usuário #${usuario.id} (${usuario.nome}): ${localUrl}`)
    } catch (error) {
      console.error(`[ERRO] Usuário #${usuario.id} (${usuario.nome}): ${error.message}`)
    }
  }
}

main()
  .catch((error) => {
    console.error('Erro na migração de avatares:', error)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })

