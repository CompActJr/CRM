import { formatCurrencyBr } from './currency.js'
import { formatDateBr } from './date.js'

export const PropostaStatusLabels = {
  Rascunho: 'Rascunho',
  Enviada: 'Enviada',
  EmNegociacao: 'Em negociação',
  Aceita: 'Aceita',
  Recusada: 'Recusada',
}

export const PropostaStatusValidos = Object.keys(PropostaStatusLabels)

export const propostaInclude = {
  usuario: { select: { id: true, nome: true } },
  arquivos: {
    orderBy: { createdAt: 'asc' },
    select: {
      id: true,
      nomeOriginal: true,
      mimeType: true,
      tamanhoBytes: true,
      extensao: true,
      usuarioId: true,
      createdAt: true,
    },
  },
}

export const propostaPdfInclude = {
  usuario: { select: { id: true, nome: true, email: true, cargo: true } },
  negocio: {
    include: {
      lead: {
        select: { nome: true, empresa: true, email: true, telefone: true, cidade: true, estado: true },
      },
      etapaFunil: { select: { nome: true } },
      responsaveis: { select: { nome: true }, orderBy: { id: 'asc' } },
    },
  },
}

export const mapPropostaToResponse = (proposta) => ({
  id: proposta.id,
  titulo: proposta.titulo,
  valor: formatCurrencyBr(proposta.valor),
  valorNumerico: proposta.valor,
  status: PropostaStatusLabels[proposta.status] ?? proposta.status,
  statusDb: proposta.status,
  dataProposta: formatDateBr(proposta.dataProposta),
  observacoes: proposta.observacoes ?? null,
  arquivos: proposta.arquivos ?? [],
  negocioId: proposta.negocioId,
  usuarioId: proposta.usuarioId,
  responsavel: proposta.usuario?.nome ?? null,
})
