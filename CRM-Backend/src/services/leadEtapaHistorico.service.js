import prisma from '../lib/prisma.js'
import { reescreverHistoricoComoEtapaAtual } from './etapaHistoricoCorrection.service.js'

export const registrarEntradaEtapaLead = async (
  tx,
  leadId,
  etapaFunilId,
  entradaEm = new Date(),
  meta = {}
) => {
  return tx.leadEtapaHistorico.create({
    data: {
      leadId,
      etapaFunilId,
      entradaEm,
      ...(meta.motivoRetorno ? { motivoRetorno: meta.motivoRetorno } : {}),
      ...(meta.formaContato ? { formaContato: meta.formaContato } : {}),
      ...(meta.canalMensagem ? { canalMensagem: meta.canalMensagem } : {}),
      ...(meta.usuarioId ? { usuarioId: meta.usuarioId } : {}),
    },
  })
}

export const registrarMudancaEtapaLead = async (
  tx,
  leadId,
  novaEtapaFunilId,
  momento = new Date(),
  meta = {}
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

  await registrarEntradaEtapaLead(tx, leadId, novaEtapaFunilId, momento, meta)
}

export const corrigirHistoricoEtapaLead = async (
  tx,
  leadId,
  etapaFunilId,
  dataCriacao,
  meta = {}
) => {
  const dataEntradaAtual = await reescreverHistoricoComoEtapaAtual({
    delegate: tx.leadEtapaHistorico,
    chaveEntidade: 'leadId',
    entidadeId: leadId,
    etapaFunilId,
    dataCriacao,
    meta,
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

