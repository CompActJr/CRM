export const PROPOSTA_MIME_TYPES = [
  'image/png',
  'image/jpeg',
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
];


const extractRefFromJwt = (token) => {
  try {
    const parts = token.split('.')
    if (parts.length >= 2) {
      const payload = JSON.parse(Buffer.from(parts[1], 'base64').toString('utf8'))
      if (payload?.ref) return `https://${payload.ref}.supabase.co`
    }
  } catch {
    // ignore
  }
  return null
}

const getSupabaseAvatarConfig = () => {
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '')
    .trim()
    .replace(/^"+|"+$/g, '')

  const rawUrl = process.env.SUPABASE_URL || extractRefFromJwt(serviceKey) || ''
  const supabaseUrl = rawUrl.trim().replace(/^"+|"+$/g, '').replace(/\/+$/, '')

  const bucketName = (process.env.SUPABASE_AVATARS_BUCKET || 'avatars')
    .trim()
    .replace(/^"+|"+$/g, '')

  return { supabaseUrl, serviceKey, bucketName }
}

const getSupabasePropostaConfig = () => {
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '')
      .trim()
      .replace(/^"+|"+$/g, '')

  const rawUrl = process.env.SUPABASE_URL || extractRefFromJwt(serviceKey) || ''
  const supabaseUrl = rawUrl.trim().replace(/^"+|"+$/g, '').replace(/\/+$/, '')

  const bucketName = (process.env.SUPABASE_PROPOSTAS_BUCKET || 'propostas')
      .trim()
      .replace(/^"+|"+$/g, '')

  return { supabaseUrl, serviceKey, bucketName }
}

const getStorageHeaders = (serviceKey) => ({
  Authorization: `Bearer ${serviceKey}`,
  apikey: serviceKey,
})

const normalizeStoragePath = (filePath) => {
  if (typeof filePath !== 'string' || !filePath.trim()) {
    throw new Error('Caminho do arquivo inválido.')
  }

  const normalizedPath = filePath.trim().replace(/^\/+/, '')
  const segments = normalizedPath.split('/')

  if (
      normalizedPath.includes('\\') ||
      segments.some(
          (segment) => !segment || segment === '.' || segment === '..'
      )
  ) {
    throw new Error('Caminho do arquivo inválido.')
  }

  return normalizedPath
}

const encodeStoragePath = (filePath) =>
    normalizeStoragePath(filePath)
        .split('/')
        .map(encodeURIComponent)
        .join('/')

/**
 * Garante que o bucket público de avatares exista no Supabase Storage.
 */
export const ensureAvatarsBucket = async () => {
  const { supabaseUrl, serviceKey, bucketName } = getSupabaseAvatarConfig()
  if (!serviceKey || !supabaseUrl) return

  try {
    const checkUrl = `${supabaseUrl}/storage/v1/bucket/${bucketName}`
    const checkRes = await fetch(checkUrl, {
      headers: {
        Authorization: `Bearer ${serviceKey}`,
        apikey: serviceKey,
      },
    })

    if (checkRes.status === 404) {
      // Cria o bucket caso ainda não tenha sido criado manualmente
      await fetch(`${supabaseUrl}/storage/v1/bucket`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${serviceKey}`,
          apikey: serviceKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          id: bucketName,
          name: bucketName,
          public: true,
          file_size_limit: 15728640, // 15MB
          allowed_mime_types: ['image/jpeg', 'image/png', 'image/webp', 'image/gif'],
        }),
      })
    }
  } catch {
    // Continua se falhar na checagem
  }
}

/**
 * Garante que o bucket privado de documentos de propostas exista.
 */
export const ensurePropostasBucket = async () => {
  const { supabaseUrl, serviceKey, bucketName } = getSupabasePropostaConfig()

  if (!serviceKey || !supabaseUrl) {
    throw new Error('Configuração do Supabase incompleta.')
  }

  const checkRes = await fetch(
      `${supabaseUrl}/storage/v1/bucket/${bucketName}`,
      {
        headers: getStorageHeaders(serviceKey),
      }
  )

  // O bucket já existe
  if (checkRes.ok) return

  // Qualquer erro diferente de 404 precisa ser tratado
  if (checkRes.status !== 404) {
    const errorText = await checkRes.text()
    throw new Error(
        `Falha ao verificar bucket de documentos (${checkRes.status}): ${errorText}`
    )
  }

  // Cria o bucket caso não exista
  const createRes = await fetch(`${supabaseUrl}/storage/v1/bucket`, {
    method: 'POST',
    headers: {
      ...getStorageHeaders(serviceKey),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      id: bucketName,
      name: bucketName,
      public: false,
      file_size_limit: TAMANHO_MAXIMO_PROPOSTA,
      allowed_mime_types: PROPOSTA_MIME_TYPES,
    }),
  })

  // 409 significa que o bucket já foi criado por outro processo
  if (!createRes.ok && createRes.status !== 409) {
    const errorText = await createRes.text()
    throw new Error(
        `Falha ao criar bucket de documentos (${createRes.status}): ${errorText}`
    )
  }
}

/**
 * Faz upload do buffer da imagem para o Supabase Storage.
 * @returns {Promise<string>} URL pública da imagem enviada
 */
export const uploadAvatarToSupabase = async (buffer, filename, mimetype) => {
  const { supabaseUrl, serviceKey, bucketName } = getSupabaseAvatarConfig()

  if (!serviceKey) {
    throw new Error('SUPABASE_SERVICE_ROLE_KEY não foi configurada no backend.')
  }

  // Tenta garantir que o bucket existe
  await ensureAvatarsBucket()

  const uploadUrl = `${supabaseUrl}/storage/v1/object/${bucketName}/${filename}`
  const response = await fetch(uploadUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${serviceKey}`,
      apikey: serviceKey,
      'Content-Type': mimetype,
      'x-upsert': 'true',
    },
    body: buffer,
  })

  if (!response.ok) {
    const errorText = await response.text()
    throw new Error(`Falha no upload para o Supabase (${response.status}): ${errorText}`)
  }

  return `${supabaseUrl}/storage/v1/object/public/${bucketName}/${filename}`
}

/**
 * Remove uma imagem do Supabase Storage com base na URL pública.
 */
export const deleteAvatarFromSupabase = async (avatarUrl) => {
  const { supabaseUrl, serviceKey, bucketName } = getSupabaseAvatarConfig()
  if (!serviceKey || !avatarUrl) return

  const prefix = `${supabaseUrl}/storage/v1/object/public/${bucketName}/`
  if (!avatarUrl.startsWith(prefix)) return

  const filePath = avatarUrl.replace(prefix, '')
  if (!filePath) return

  try {
    const deleteUrl = `${supabaseUrl}/storage/v1/object/${bucketName}/${filePath}`
    await fetch(deleteUrl, {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${serviceKey}`,
        apikey: serviceKey,
      },
    })
  } catch (error) {
    console.error('Erro ao excluir avatar antigo do Supabase:', error.message)
  }
}

export const uploadPropostaAnexoToSupabase = async (buffer, filename, mimetype) => {
  const { supabaseUrl, serviceKey, bucketName } = getSupabasePropostaConfig()

  if (!serviceKey || !supabaseUrl) {
    throw new Error('Configuração do Supabase incompleta.')
  }

  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new Error('Arquivo vazio ou inválido.')
  }

  if (buffer.length > 15728640) {
    throw new Error('O arquivo ultrapassa o limite de 15 MB.')
  }

  if (!PROPOSTA_MIME_TYPES.includes(mimetype)) {
    throw new Error('Tipo de arquivo não permitido.')
  }

  await ensurePropostasBucket()

  const normalizedPath = normalizeStoragePath(filename)
  const encodedPath = encodeStoragePath(filename)

  const response = await fetch(
      `${supabaseUrl}/storage/v1/object/${bucketName}/${encodedPath}`,
      {
        method: 'POST',
        headers: {
          ...getStorageHeaders(serviceKey),
          'Content-Type': mimetype,
        },
        body: buffer,
      }
  )

  if (!response.ok) {
    const errorText = await response.text()
    throw new Error(
        `Falha no upload para o Supabase (${response.status}): ${errorText}`
    )
  }

  // Retorna somente o caminho, que será armazenado no PostgreSQL
  return normalizedPath
}

/**
 * Remove uma imagem do Supabase Storage com base na URL pública.
 */
export const deletePropostaAnexoFromSupabase = async (filePath) => {
  const { supabaseUrl, serviceKey, bucketName } = getSupabasePropostaConfig()

  if (!serviceKey || !supabaseUrl) {
    throw new Error('Configuração do Supabase incompleta.')
  }

  const encodedPath = encodeStoragePath(filePath)

  const response = await fetch(
      `${supabaseUrl}/storage/v1/object/${bucketName}/${encodedPath}`,
      {
        method: 'DELETE',
        headers: getStorageHeaders(serviceKey),
      }
  )

  if (!response.ok) {
    const errorText = await response.text()
    throw new Error(
        `Falha ao excluir anexo (${response.status}): ${errorText}`
    )
  }
}

/**
 * Gera uma URL temporária para baixar ou visualizar um anexo.
 * @param {string} filePath Caminho do arquivo no bucket
 * @param {number} expiresInSeconds Validade da URL em segundos
 * @returns {Promise<string>} URL assinada
 */
export const createPropostaAnexoSignedUrl = async (
    filePath,
    expiresInSeconds = 3600
) => {
  const { supabaseUrl, serviceKey, bucketName } = getSupabasePropostaConfig()

  if (!serviceKey || !supabaseUrl) {
    throw new Error('Configuração do Supabase incompleta.')
  }

  if (!Number.isInteger(expiresInSeconds) || expiresInSeconds <= 0) {
    throw new Error('Prazo de validade da URL inválido.')
  }

  const encodedPath = encodeStoragePath(filePath)

  const response = await fetch(
      `${supabaseUrl}/storage/v1/object/sign/${bucketName}/${encodedPath}`,
      {
        method: 'POST',
        headers: {
          ...getStorageHeaders(serviceKey),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          expiresIn: expiresInSeconds,
        }),
      }
  )

  if (!response.ok) {
    const errorText = await response.text()
    throw new Error(
        `Falha ao gerar URL do anexo (${response.status}): ${errorText}`
    )
  }

  const data = await response.json()

  if (!data.signedURL) {
    throw new Error('O Supabase não retornou a URL assinada do anexo.')
  }

  return data.signedURL.startsWith('http')
      ? data.signedURL
      : `${supabaseUrl}/storage/v1${data.signedURL}`
}