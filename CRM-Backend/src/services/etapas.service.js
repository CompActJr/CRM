import { isEtapaPosVenda } from '../config/constants.js'
import prisma from '../lib/prisma.js'

export const listEtapasFunil = async () => {
  return prisma.etapaFunil.findMany({
    select: { id: true, nome: true, ordem: true },
    orderBy: { ordem: 'asc' },
  })
}

/** Retorna os IDs das etapas finais de ganho (ex.: Pós Venda ou Fechado). */
export const getEtapasPosVendaIds = async (prismaClient = prisma) => {
  const etapas = await prismaClient.etapaFunil.findMany({
    select: { id: true, nome: true, ordem: true },
  })
  return etapas.filter(isEtapaPosVenda).map((etapa) => etapa.id)
}
