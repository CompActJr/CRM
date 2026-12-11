export const reescreverHistoricoComoEtapaAtual = async ({
  delegate,
  chaveEntidade,
  entidadeId,
  etapaFunilId,
  dataCriacao,
  meta = {},
}) => {
  const whereEntidade = { [chaveEntidade]: entidadeId }
  const historicos = await delegate.findMany({
    where: whereEntidade,
    orderBy: [{ entradaEm: 'asc' }, { id: 'asc' }],
  })

  const historicosDaEtapa = historicos.filter((item) => item.etapaFunilId === etapaFunilId)
  const historicoMantido = historicosDaEtapa[0] ?? null
  const historicoAberto = historicos
    .filter((item) => item.saidaEm === null)
    .sort((a, b) => b.entradaEm - a.entradaEm)[0]
  const dataEntradaAtual = historicoMantido?.entradaEm
    ?? historicoAberto?.entradaEm
    ?? historicos[0]?.entradaEm
    ?? dataCriacao
    ?? new Date()

  const historicosAnteriores = historicos.filter((item) =>
    item.id !== historicoMantido?.id && item.entradaEm < dataEntradaAtual)
  const idsMantidos = [
    ...historicosAnteriores.map((item) => item.id),
    ...(historicoMantido ? [historicoMantido.id] : []),
  ]

  await delegate.deleteMany({
    where: {
      ...whereEntidade,
      ...(idsMantidos.length ? { id: { notIn: idsMantidos } } : {}),
    },
  })

  if (historicosAnteriores.length) {
    await delegate.updateMany({
      where: {
        ...whereEntidade,
        id: { in: historicosAnteriores.map((item) => item.id) },
        OR: [{ saidaEm: null }, { saidaEm: { gt: dataEntradaAtual } }],
      },
      data: { saidaEm: dataEntradaAtual },
    })
  }

  if (historicoMantido) {
    await delegate.update({
      where: { id: historicoMantido.id },
      data: { saidaEm: null },
    })
  } else {
    await delegate.create({
      data: {
        [chaveEntidade]: entidadeId,
        etapaFunilId,
        entradaEm: dataEntradaAtual,
        ...(meta.motivoRetorno ? { motivoRetorno: meta.motivoRetorno } : {}),
        ...(meta.formaContato ? { formaContato: meta.formaContato } : {}),
        ...(meta.canalMensagem ? { canalMensagem: meta.canalMensagem } : {}),
        ...(meta.usuarioId ? { usuarioId: meta.usuarioId } : {}),
      },
    })
  }

  return dataEntradaAtual
}
