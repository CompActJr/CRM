export const buildUsuarioFilterQuery = (usuarioId) => {
  if (!usuarioId) return ''
  return `?usuarioId=${encodeURIComponent(usuarioId)}`
}

export const buildLeadFilterQuery = (params = {}) => {
  const query = new URLSearchParams()

  if (params.nome) query.set('nome', params.nome)
  if (params.cnpj) query.set('cnpj', params.cnpj)
  if (params.empresa) query.set('empresa', params.empresa)
  if (params.usuarioId) query.set('usuarioId', params.usuarioId)
  if (params.cidade) query.set('cidade', params.cidade)
  if (params.estado) query.set('estado', params.estado)
  if (params.nicho) query.set('nicho', params.nicho)
  if (params.nichoId) query.set('nichoId', params.nichoId)
  if (params.semRetorno) query.set('semRetorno', 'true')
  if (params.dataInicio) query.set('dataInicio', params.dataInicio)
  if (params.dataFim) query.set('dataFim', params.dataFim)
  if (params.status) query.set('status', params.status)

  const queryString = query.toString()

  return queryString ? `?${queryString}` : ''
}

export const buildFunilFilterQuery = (params = {}) => {
  const query = new URLSearchParams()

  if (params.nome) query.set('nome', params.nome)
  if (params.cnpj) query.set('cnpj', params.cnpj)
  if (params.empresa) query.set('empresa', params.empresa)
  if (params.nicho) query.set('nicho', params.nicho)
  if (params.nichoId) query.set('nichoId', params.nichoId)
  if (params.semRetorno) query.set('semRetorno', 'true')
  if (params.temperatura) query.set('temperatura', params.temperatura)
  if (params.usuarioId) query.set('usuarioId', params.usuarioId)

  const queryString = query.toString()

  return queryString ? `?${queryString}` : ''
}
