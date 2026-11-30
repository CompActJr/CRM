import prisma from '../lib/prisma.js'
import { reescreverHistoricoComoEtapaAtual } from './etapaHistoricoCorrection.service.js'

export const registrarEntradaEtapaLead = async (
  tx,
  leadId,
  etapaFunilId,
  entradaEm = new Date()
) => {
  return tx.leadEtapaHistorico.create({
    data: {
      leadId,
      etapaFunilId,
      entradaEm,
    },
  })
}

export const registrarMudancaEtapaLead = async (
  tx,
  leadId,
  novaEtapaFunilId,
  momento = new Date()
) => {
  const etapaAberta = await tx.leadEtapaHistorico.findFirst({
    where: { leadId, saidaEm: null },
    orderBy: { entradaEm: 'desc' },
  })

  if (etapaAberta) {
    if (etapaAberta.etapaFunilId === novaEtapaFunilId) return
    await tx.leadEtapaHistorico.update({
      where: { id: etapaAberta.id },
      data: { saidaEm: momento },
    })
  }

  await registrarEntradaEtapaLead(tx, leadId, novaEtapaFunilId, momento)
}

export const corrigirHistoricoEtapaLead = async (tx, leadId, etapaFunilId, dataCriacao) => {
  const dataEntradaAtual = await reescreverHistoricoComoEtapaAtual({
    delegate: tx.leadEtapaHistorico,
    chaveEntidade: 'leadId',
    entidadeId: leadId,
    etapaFunilId,
    dataCriacao,
  })

  const negocios = await tx.negocio.findMany({
    where: { leadId },
    select: { id: true },
  })
  const negocioIds = negocios.map(({ id }) => id)
  if (negocioIds.length) {
    await tx.negocioEtapaHistorico.deleteMany({
      where: {
        negocioId: { in: negocioIds },
        entradaEm: { gte: dataEntradaAtual },
      },
    })
  }

  return dataEntradaAtual
}

