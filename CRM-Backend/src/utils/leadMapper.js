import { formatDateBr } from './date.js'

const MS_PER_DAY = 1000 * 60 * 60 * 24

const mapContatoToResponse = (contato) => ({
  id: contato.id,
  nome: contato.nome,
  cargo: contato.cargo ?? null,
  email: contato.email ?? null,
  principal: Boolean(contato.principal),
  canais: (contato.canais ?? []).map((canal) => ({
    id: canal.id,
    tipo: canal.tipo,
    valor: canal.valor,
    principal: Boolean(canal.principal),
  })),
})

const mapLinkToResponse = (link) => ({
  id: link.id,
  tipo: link.tipo,
  valor: link.valor,
  descricao: link.descricao ?? null,
})

export const mapLeadToResponse = (lead) => {
  const responsaveis = lead.responsaveis && lead.responsaveis.length > 0
    ? lead.responsaveis
    : lead.usuario ? [{ id: lead.usuario.id, nome: lead.usuario.nome, avatarUrl: lead.usuario.avatarUrl ?? null }] : []
  const responsaveisIds = responsaveis.map((r) => r.id)
  const primeiroResponsavel = responsaveis[0]

  const contatos = (lead.contatos ?? []).map(mapContatoToResponse)
  const links = (lead.links ?? []).map(mapLinkToResponse)
  const ultimaEntrada = lead.historicoEtapas?.[0]?.entradaEm ?? null
  const diasNaEtapa = ultimaEntrada
    ? Math.max(0, Math.floor((Date.now() - new Date(ultimaEntrada).getTime()) / MS_PER_DAY))
    : null

  const avaliacaoGoogleNota =
    lead.avaliacaoGoogleNota !== null && lead.avaliacaoGoogleNota !== undefined
      ? Number(lead.avaliacaoGoogleNota)
      : null

  return {
    id: lead.id,
    cnpj: lead.cnpj,
    nome: lead.nome,
    email: lead.email,
    telefone: lead.telefone,
    empresa: lead.empresa,
    cidade: lead.cidade,
    estado: lead.estado ?? null,
    cidadeEstado:
      lead.cidade && lead.estado
        ? `${lead.cidade} - ${lead.estado}`
        : lead.cidade || lead.estado || null,
    origemMapeamento: lead.origemMapeamento ?? null,
    nicho: lead.nichoRef?.nome ?? lead.nicho ?? null,
    nichoId: lead.nichoId ?? lead.nichoRef?.id ?? null,
    googleMapsUrl: lead.googleMapsUrl ?? null,
    anosMercado: lead.anosMercado ?? null,
    avaliacaoGoogleNota,
    avaliacaoGoogleDestaque: lead.avaliacaoGoogleDestaque ?? null,
    horarioFuncionamento: lead.horarioFuncionamento ?? null,
    horarioNaoEncontrado: Boolean(lead.horarioNaoEncontrado),
    observacoes: lead.observacoes,
    formaContatoEntrada: lead.formaContatoEntrada ?? null,
    canalMensagemEntrada: lead.canalMensagemEntrada ?? null,
    semRetornoContato: Boolean(lead.semRetornoContato),
    semRetornoMarcadoEm: lead.semRetornoMarcadoEm ?? null,
    semRetornoPor: lead.semRetornoPor
      ? { id: lead.semRetornoPor.id, nome: lead.semRetornoPor.nome }
      : null,
    diagnosticoContatosIds: lead.diagnosticoContatosIds ?? [],
    diagnosticoFormaProspeccao: lead.diagnosticoFormaProspeccao ?? null,
    diagnosticoCanalMensagem: lead.diagnosticoCanalMensagem ?? null,
    diagnosticoContatoConfirmacao: lead.diagnosticoContatoConfirmacao ?? null,
    diagnosticoFormatoConfirmacao: lead.diagnosticoFormatoConfirmacao ?? null,
    diagnosticoCenarioEmpresa: lead.diagnosticoCenarioEmpresa ?? null,
    contatos,
    links,
    diasNaEtapa,
    status: lead.status,
    dataCadastro: formatDateBr(lead.dataCadastro),
    usuarioId: lead.usuarioId ?? primeiroResponsavel?.id ?? null,
    responsaveis,
    responsaveisIds,
    primeiroResponsavel,
    responsavel: responsaveis.map((r) => r.nome).join(', ') || lead.usuario?.nome || null,
    etapaFunilId: lead.etapaFunilId ?? null,
    etapa: lead.etapaFunil?.nome ?? null,
    etapaOrdem: lead.etapaFunil?.ordem ?? null,
    motivoPerdaId: lead.motivoPerdaId ?? null,
    motivoPerda: lead.motivoPerda?.nome ?? lead.motivoPerdaNome ?? null,
  }
}

export const leadIncludeUsuario = {
  usuario: { select: { id: true, nome: true } },
  responsaveis: { select: { id: true, nome: true, avatarUrl: true } },
  semRetornoPor: { select: { id: true, nome: true } },
  nichoRef: { select: { id: true, nome: true, ativo: true } },
  etapaFunil: { select: { id: true, nome: true, ordem: true } },
  motivoPerda: { select: { id: true, nome: true } },
  contatos: {
    orderBy: [{ principal: 'desc' }, { id: 'asc' }],
    include: {
      canais: {
        orderBy: [{ principal: 'desc' }, { id: 'asc' }],
      },
    },
  },
  links: {
    orderBy: { id: 'asc' },
  },
  historicoEtapas: {
    where: { saidaEm: null },
    orderBy: { entradaEm: 'desc' },
    take: 1,
    select: { entradaEm: true, formaContato: true, canalMensagem: true, motivoRetorno: true },
  },
}
