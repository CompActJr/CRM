export const parseUsuarioIdFilter = (query = {}) => {
  if (!query.usuarioId || query.usuarioId === 'todos') return null
  const parsed = Number(query.usuarioId)
  if (Number.isNaN(parsed) || parsed < 1) return null
  return parsed
}

/** Filtro Prisma que abrange o responsável principal legado e co-responsáveis N:N do lead. */
export const buildLeadUsuarioWhere = (usuarioId) => (
  usuarioId
    ? {
      OR: [
        { responsaveis: { some: { id: usuarioId } } },
        { usuarioId },
      ],
    }
    : {}
)
