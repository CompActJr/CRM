import { formatCurrencyBr } from './currency.js'
import { formatDateBr } from './date.js'
import { leadIncludeUsuario, mapLeadToResponse } from './leadMapper.js'

export const ModalidadeProjetoLabels = {
  Presencial: 'Presencial',
  Online: 'Online',
  Hibrido: 'Híbrido',
}

export const negocioInclude = {
  responsaveis: { select: { id: true, nome: true, avatarUrl: true } },
  lead: {
    select: {
      id: true,
      nome: true,
      empresa: true,
      cidade: true,
      estado: true,
      nicho: true,
      semRetornoContato: true,
    },
  },
  etapaFunil: { select: { id: true, nome: true, ordem: true } },
  motivoPerda: { select: { id: true, nome: true } },
}

export const negocioDetailInclude = {
  ...negocioInclude,
  lead: {
    include: leadIncludeUsuario,
  },
  arquivos: {
    where: { entidadeTipo: 'Contrato' },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      nomeOriginal: true,
      mimeType: true,
      tamanhoBytes: true,
      extensao: true,
      entidadeTipo: true,
      negocioId: true,
      usuarioId: true,
      createdAt: true,
      usuario: { select: { id: true, nome: true } },
    },
  },
}

export const mapNegocioToResponse = (negocio) => {
  const responsaveis = negocio.responsaveis ?? []
  const responsaveisIds = responsaveis.map((r) => r.id)
  const primeiroResponsavel = responsaveis[0]

  return {
    id: negocio.id,
    titulo: negocio.titulo,
    valorEstimado: negocio.valorEstimado,
    valor: formatCurrencyBr(negocio.valorEstimado),
    possivelDataInicio: negocio.possivelDataInicio
      ? formatDateBr(negocio.possivelDataInicio)
      : null,
    possivelDataInicioIso: negocio.possivelDataInicio
      ? negocio.possivelDataInicio.toISOString().slice(0, 10)
      : null,
    faixaInvestimento: negocio.faixaInvestimento ?? null,
    comentariosNegociacao: negocio.comentariosNegociacao ?? null,
    valorAcordado:
      negocio.valorAcordado !== null && negocio.valorAcordado !== undefined
        ? Number(negocio.valorAcordado)
        : null,
    valorAcordadoFormatado:
      negocio.valorAcordado !== null && negocio.valorAcordado !== undefined
        ? formatCurrencyBr(negocio.valorAcordado)
        : null,
    macroarea: negocio.macroarea ?? null,
    escopoProjeto: negocio.escopoProjeto ?? null,
    modalidadeProjeto: negocio.modalidadeProjeto ?? null,
    modalidadeProjetoLabel: negocio.modalidadeProjeto
      ? ModalidadeProjetoLabels[negocio.modalidadeProjeto] ?? negocio.modalidadeProjeto
      : null,
    perfilLead: negocio.perfilLead ?? null,
    motivoPerdaId: negocio.motivoPerdaId ?? null,
    motivoPerda: negocio.motivoPerda?.nome ?? negocio.motivoPerdaNome ?? null,
    perdida: Boolean(negocio.perdida || negocio.motivoPerdaId),
    dataCriacao: formatDateBr(negocio.dataCriacao),
    responsaveis,
    responsaveisIds,
    usuarioId: primeiroResponsavel?.id ?? null,
    responsavel: responsaveis.map((r) => r.nome).join(', ') || null,
    leadId: negocio.leadId,
    etapaFunilId: negocio.etapaFunilId,
    etapaOrdem: negocio.etapaFunil?.ordem ?? null,
    lead: negocio.lead?.nome ?? negocio.lead?.empresa ?? null,
    empresa: negocio.lead?.empresa ?? null,
    nicho: negocio.lead?.nichoRef?.nome ?? negocio.lead?.nicho ?? null,
    cidadeEstado:
      negocio.lead?.cidade && negocio.lead?.estado
        ? `${negocio.lead.cidade} - ${negocio.lead.estado}`
        : negocio.lead?.cidade || null,
    etapa: negocio.etapaFunil?.nome ?? null,
  }
}

export const mapNegocioDetailToResponse = (negocio) => ({
  ...mapNegocioToResponse(negocio),
  leadDetalhes: negocio.lead ? mapLeadToResponse(negocio.lead) : null,
  contratos: (negocio.arquivos ?? []).map((arquivo) => ({
    id: arquivo.id,
    nomeOriginal: arquivo.nomeOriginal,
    mimeType: arquivo.mimeType,
    tamanhoBytes: arquivo.tamanhoBytes,
    extensao: arquivo.extensao,
    entidadeTipo: arquivo.entidadeTipo,
    negocioId: arquivo.negocioId,
    usuarioId: arquivo.usuarioId,
    responsavel: arquivo.usuario?.nome ?? null,
    createdAt: arquivo.createdAt,
  })),
})
