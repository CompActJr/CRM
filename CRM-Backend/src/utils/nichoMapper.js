export const mapNichoToResponse = (nicho) => ({
  id: nicho.id,
  nome: nicho.nome,
  sinonimos: Array.isArray(nicho.sinonimos) ? nicho.sinonimos : [],
  ativo: nicho.ativo,
})

