import { useMemo, useState } from 'react'
import { X } from 'lucide-react'
import {
  CANAIS_MENSAGEM,
  FORMAS_CONTATO_ENTRADA,
  FORMAS_PROSPECCAO_DIAGNOSTICO,
  FORMATOS_CONFIRMACAO,
} from '../../constants/leadOptions'

const InteracaoTipos = [
  { value: 'Ligacao', label: 'Ligação' },
  { value: 'Email', label: 'E-mail' },
  { value: 'Reuniao', label: 'Reunião' },
  { value: 'Nota', label: 'Nota' },
  { value: 'Registro', label: 'Registro' },
]

const toDateTimeLocalValue = (date = new Date()) => {
  const offset = date.getTimezoneOffset()
  const local = new Date(date.getTime() - offset * 60 * 1000)
  return local.toISOString().slice(0, 16)
}

export const buildMudancaEtapaDescricao = (etapaOrigem, etapaDestino, isLead = false) =>
  isLead
    ? `Lead movido de "${etapaOrigem}" para "${etapaDestino}".`
    : `Negócio movido de "${etapaOrigem}" para "${etapaDestino}".`

const normalizeStageName = (name = '') =>
  name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()

function ModalMudancaEtapaFunil({
  tituloNegocio,
  etapaOrigem,
  etapaDestino,
  etapaOrigemOrdem = null,
  etapaDestinoOrdem = null,
  lead = null,
  isLead = false,
  allowHistoryCorrection = false,
  onClose,
  onConfirm,
}) {
  const origemNorm = normalizeStageName(etapaOrigem)
  const destinoNorm = normalizeStageName(etapaDestino)

  const isToEntradaContato = isLead && (etapaDestinoOrdem === 2 || destinoNorm.includes('entrada'))
  const isRetornoMapeamento =
    isLead &&
    (etapaOrigemOrdem === 2 || origemNorm.includes('entrada')) &&
    (etapaDestinoOrdem === 1 || destinoNorm.includes('mapeamento'))
  const isToDiagnostico = isLead && (etapaDestinoOrdem === 3 || destinoNorm.includes('diagnostico'))
  const isPropostaToNegociacao =
    !isLead &&
    (etapaOrigemOrdem === 4 || origemNorm.includes('proposta')) &&
    (etapaDestinoOrdem === 5 || destinoNorm.includes('negociacao'))

  const existingContatos = useMemo(() => lead?.contatos ?? [], [lead])

  const [tipo, setTipo] = useState('Registro')
  const [descricao, setDescricao] = useState(
    buildMudancaEtapaDescricao(etapaOrigem, etapaDestino, isLead)
  )
  const [dataInteracao, setDataInteracao] = useState(toDateTimeLocalValue())
  const [registrarHistoricoEtapa, setRegistrarHistoricoEtapa] = useState(true)

  // Campos Entrada de Contato
  const [formaContato, setFormaContato] = useState(lead?.formaContatoEntrada ?? '')
  const [canalMensagem, setCanalMensagem] = useState(lead?.canalMensagemEntrada ?? '')

  // Campo Retorno Entrada de Contato -> Mapeamento
  const [motivoRetorno, setMotivoRetorno] = useState('')

  // Campos Diagnóstico
  const [selectedContatosIds, setSelectedContatosIds] = useState(() => {
    if (lead?.diagnosticoContatosIds?.length > 0) return lead.diagnosticoContatosIds.map(Number)
    return existingContatos[0]?.id ? [Number(existingContatos[0].id)] : []
  })
  const [cargosPorContato, setCargosPorContato] = useState(() => {
    const map = {}
    for (const contato of existingContatos) {
      map[contato.id] = contato.cargo ?? ''
    }
    return map
  })
  const [formaProspeccao, setFormaProspeccao] = useState(lead?.diagnosticoFormaProspeccao ?? '')
  const [canalMensagemDiag, setCanalMensagemDiag] = useState(lead?.diagnosticoCanalMensagem ?? '')
  const [contatoConfirmacao, setContatoConfirmacao] = useState(() => {
    if (lead?.diagnosticoContatoConfirmacao) return lead.diagnosticoContatoConfirmacao
    const principal = existingContatos[0]
    const canalPrincipal = principal?.canais?.[0]
    return canalPrincipal ? `${principal.nome} - ${canalPrincipal.valor} (${canalPrincipal.tipo})` : ''
  })
  const [formatoConfirmacao, setFormatoConfirmacao] = useState(
    lead?.diagnosticoFormatoConfirmacao ?? 'WhatsApp'
  )
  const [cenarioEmpresa, setCenarioEmpresa] = useState(lead?.diagnosticoCenarioEmpresa ?? '')

  // Campo Proposta -> Negociação
  const [comentariosNegociacao, setComentariosNegociacao] = useState('')

  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const allPhoneOptions = useMemo(() => {
    const items = []
    for (const contato of existingContatos) {
      for (const canal of contato.canais ?? []) {
        const label = `${contato.nome} - ${canal.valor} (${canal.tipo})`
        items.push({ value: label, label })
      }
    }
    return items
  }, [existingContatos])

  const mappingSummary = useMemo(() => {
    if (!lead) return []
    return [
      lead.nicho ? `Nicho: ${lead.nicho}` : null,
      lead.cidadeEstado ? `Local: ${lead.cidadeEstado}` : null,
      lead.anosMercado !== null && lead.anosMercado !== undefined
        ? `Anos de mercado: ${lead.anosMercado}`
        : null,
      lead.avaliacaoGoogleNota !== null && lead.avaliacaoGoogleNota !== undefined
        ? `Avaliação Google: ${lead.avaliacaoGoogleNota}${
            lead.avaliacaoGoogleDestaque ? ` (${lead.avaliacaoGoogleDestaque})` : ''
          }`
        : null,
      lead.observacoes ? `Obs. Mapeamento: ${lead.observacoes}` : null,
    ].filter(Boolean)
  }, [lead])

  const toggleContatoSelecionado = (contatoId) => {
    const numId = Number(contatoId)
    setSelectedContatosIds((prev) =>
      prev.includes(numId) ? prev.filter((id) => id !== numId) : [...prev, numId]
    )
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    setError('')

    const extraPayload = {}

    if (isToEntradaContato) {
      if (!formaContato) {
        setError('Selecione de qual forma entrou em contato.')
        return
      }
      if (formaContato === 'Mensagem' && !canalMensagem) {
        setError('Informe o canal da mensagem utilizada.')
        return
      }
      extraPayload.formaContato = formaContato
      extraPayload.canalMensagem = formaContato === 'Mensagem' ? canalMensagem : null
    } else if (isRetornoMapeamento) {
      if (!motivoRetorno.trim()) {
        setError('Informe o motivo do retorno para Mapeamento.')
        return
      }
      extraPayload.motivoRetorno = motivoRetorno.trim()
    } else if (isToDiagnostico) {
      if (selectedContatosIds.length === 0) {
        setError('Selecione pelo menos um lead participante do diagnóstico.')
        return
      }
      if (!formaProspeccao) {
        setError('Selecione a forma de prospecção utilizada.')
        return
      }
      if (formaProspeccao === 'Mensagem' && !canalMensagemDiag) {
        setError('Informe o canal da mensagem na prospecção.')
        return
      }
      if (!contatoConfirmacao.trim()) {
        setError('Selecione ou informe o contato para relembrar o lead.')
        return
      }
      if (!formatoConfirmacao) {
        setError('Selecione o formato da confirmação (WhatsApp ou Ligação).')
        return
      }
      if (!cenarioEmpresa.trim()) {
        setError('Descreva o cenário da empresa.')
        return
      }
      extraPayload.diagnostico = {
        contatosIds: selectedContatosIds,
        cargosPorContato,
        formaProspeccao,
        canalMensagem: formaProspeccao === 'Mensagem' ? canalMensagemDiag : null,
        contatoConfirmacao: contatoConfirmacao.trim(),
        formatoConfirmacao,
        cenarioEmpresa: cenarioEmpresa.trim(),
      }
    } else if (isPropostaToNegociacao) {
      extraPayload.comentariosNegociacao = comentariosNegociacao.trim() || null
    }

    const finalDescricao = isToEntradaContato
      ? `Entrada de contato registrada via ${formaContato}${
          formaContato === 'Mensagem' && canalMensagem ? ` (${canalMensagem})` : ''
        }.`
      : isRetornoMapeamento
        ? `Lead retornou de "${etapaOrigem}" para "${etapaDestino}". Motivo: ${motivoRetorno.trim()}`
        : isToDiagnostico
          ? `Avançou para Diagnóstico via ${formaProspeccao}${
              formaProspeccao === 'Mensagem' && canalMensagemDiag ? ` (${canalMensagemDiag})` : ''
            }. Confirmação: ${formatoConfirmacao} (${contatoConfirmacao.trim()}).`
          : isPropostaToNegociacao && comentariosNegociacao.trim()
            ? `${descricao.trim()} Comentários: ${comentariosNegociacao.trim()}`
            : descricao.trim()

    if (!finalDescricao) {
      setError('Informe a descrição da interação.')
      return
    }

    setSaving(true)
    try {
      await onConfirm(
        {
          tipo,
          descricao: finalDescricao,
          dataInteracao,
        },
        registrarHistoricoEtapa,
        extraPayload
      )
      onClose()
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="modalOverlay" onClick={onClose}>
      <div
        className={`modalCard ${isToDiagnostico ? 'modalCardWide' : ''}`}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="modalHeader">
          <h3>{isLead ? 'Registrar mudança de etapa do lead' : 'Registrar mudança de etapa'}</h3>
          <button type="button" className="iconBtn" onClick={onClose} aria-label="Fechar">
            <X size={20} />
          </button>
        </div>
        <p className="modalHint">
          {isLead ? 'O lead ' : 'O negócio '}
          <strong>{tituloNegocio}</strong> será movido de <strong>{etapaOrigem}</strong> para{' '}
          <strong>{etapaDestino}</strong>.
        </p>

        <form onSubmit={handleSubmit}>
          {isToEntradaContato && (
            <div className="formGrid">
              <label className="inputGroup">
                <span>Forma de contato *</span>
                <select
                  value={formaContato}
                  onChange={(e) => {
                    setFormaContato(e.target.value)
                    if (e.target.value !== 'Mensagem') setCanalMensagem('')
                  }}
                  required
                >
                  <option value="">Selecione</option>
                  {FORMAS_CONTATO_ENTRADA.map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </select>
              </label>

              {formaContato === 'Mensagem' && (
                <label className="inputGroup">
                  <span>Canal da mensagem *</span>
                  <select
                    value={canalMensagem}
                    onChange={(e) => setCanalMensagem(e.target.value)}
                    required
                  >
                    <option value="">Selecione o canal</option>
                    {CANAIS_MENSAGEM.map((item) => (
                      <option key={item} value={item}>
                        {item}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              <label className="inputGroup">
                <span>Data da interação *</span>
                <input
                  type="datetime-local"
                  value={dataInteracao}
                  onChange={(e) => setDataInteracao(e.target.value)}
                  required
                />
              </label>
            </div>
          )}

          {isRetornoMapeamento && (
            <div className="formGrid">
              <label className="inputGroup fullLine">
                <span>Motivo para retornar para Mapeamento *</span>
                <textarea
                  rows={4}
                  placeholder="Explique por que este lead está voltando para Mapeamento..."
                  value={motivoRetorno}
                  onChange={(e) => setMotivoRetorno(e.target.value)}
                  required
                />
              </label>
            </div>
          )}

          {isToDiagnostico && (
            <div className="formGrid">
              <div className="inputGroup fullLine">
                <span>Lead(s) participante(s) *</span>

                {existingContatos.length === 0 ? (
                  <small className="fieldHelperText">
                    Nenhum contato cadastrado na empresa. Edite o Lead para adicionar um contato antes de avançar.
                  </small>
                ) : (
                  <div className="diagContatosList">
                    {existingContatos.map((contato) => {
                      const checked = selectedContatosIds.includes(Number(contato.id))
                      return (
                        <div key={contato.id} className="diagContatoRow">
                          <label className="checkboxLine">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleContatoSelecionado(contato.id)}
                            />
                            <span>{contato.nome}</span>
                          </label>
                          {checked && (
                            <input
                              type="text"
                              placeholder="Cargo do lead"
                              value={cargosPorContato[contato.id] ?? ''}
                              onChange={(e) =>
                                setCargosPorContato((prev) => ({
                                  ...prev,
                                  [contato.id]: e.target.value,
                                }))
                              }
                            />
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>

              <label className="inputGroup">
                <span>Forma de prospecção utilizada *</span>
                <select
                  value={formaProspeccao}
                  onChange={(e) => {
                    setFormaProspeccao(e.target.value)
                    if (e.target.value !== 'Mensagem') setCanalMensagemDiag('')
                  }}
                  required
                >
                  <option value="">Selecione</option>
                  {FORMAS_PROSPECCAO_DIAGNOSTICO.map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </select>
              </label>

              {formaProspeccao === 'Mensagem' && (
                <label className="inputGroup">
                  <span>Canal da mensagem *</span>
                  <select
                    value={canalMensagemDiag}
                    onChange={(e) => setCanalMensagemDiag(e.target.value)}
                    required
                  >
                    <option value="">Selecione o canal</option>
                    {CANAIS_MENSAGEM.map((item) => (
                      <option key={item} value={item}>
                        {item}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              <label className="inputGroup">
                <span>Contato para relembrar o lead *</span>
                {allPhoneOptions.length > 0 ? (
                  <select
                    value={contatoConfirmacao}
                    onChange={(e) => setContatoConfirmacao(e.target.value)}
                    required
                  >
                    <option value="">Selecione o contato</option>
                    {allPhoneOptions.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    value={contatoConfirmacao}
                    onChange={(e) => setContatoConfirmacao(e.target.value)}
                    placeholder="Nome e número do contato"
                    required
                  />
                )}
              </label>

              <label className="inputGroup">
                <span>Formato para confirmação *</span>
                <select
                  value={formatoConfirmacao}
                  onChange={(e) => setFormatoConfirmacao(e.target.value)}
                  required
                >
                  {FORMATOS_CONFIRMACAO.map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </select>
              </label>

              {mappingSummary.length > 0 && (
                <div className="mappingSummaryBox fullLine">
                  <strong>Resumo do Mapeamento:</strong>
                  <p>{mappingSummary.join(' · ')}</p>
                </div>
              )}

              <label className="inputGroup fullLine">
                <span>Cenário da empresa (descrição da ligação + infos importantes) *</span>
                <textarea
                  rows={4}
                  placeholder="Descreva o contexto da ligação e informações relevantes para o diagnóstico..."
                  value={cenarioEmpresa}
                  onChange={(e) => setCenarioEmpresa(e.target.value)}
                  required
                />
              </label>
            </div>
          )}

          {isPropostaToNegociacao && (
            <div className="formGrid">
              <label className="inputGroup">
                <span>Tipo da interação *</span>
                <select value={tipo} onChange={(event) => setTipo(event.target.value)} required>
                  {InteracaoTipos.map((item) => (
                    <option key={item.value} value={item.value}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="inputGroup">
                <span>Data da interação *</span>
                <input
                  type="datetime-local"
                  value={dataInteracao}
                  onChange={(event) => setDataInteracao(event.target.value)}
                  required
                />
              </label>
              <label className="inputGroup fullLine">
                <span>Comentários</span>
                <textarea
                  rows={4}
                  placeholder="Comentários sobre o avanço para Negociação..."
                  value={comentariosNegociacao}
                  onChange={(event) => setComentariosNegociacao(event.target.value)}
                />
              </label>
            </div>
          )}

          {!isToEntradaContato && !isRetornoMapeamento && !isToDiagnostico && !isPropostaToNegociacao && (
            <div className="formGrid">
              <label className="inputGroup">
                <span>Tipo da interação *</span>
                <select value={tipo} onChange={(event) => setTipo(event.target.value)} required>
                  {InteracaoTipos.map((item) => (
                    <option key={item.value} value={item.value}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="inputGroup">
                <span>Data da interação *</span>
                <input
                  type="datetime-local"
                  value={dataInteracao}
                  onChange={(event) => setDataInteracao(event.target.value)}
                  required
                />
              </label>
              <label className="inputGroup fullLine">
                <span>Descrição *</span>
                <textarea
                  rows={4}
                  value={descricao}
                  onChange={(event) => setDescricao(event.target.value)}
                  required
                />
              </label>
            </div>
          )}

          {allowHistoryCorrection && (
            <label className="stageHistoryOption">
              <input
                type="checkbox"
                checked={registrarHistoricoEtapa}
                onChange={(event) => setRegistrarHistoricoEtapa(event.target.checked)}
              />
              <span>
                <strong>Registrar esta mudança no histórico de etapas</strong>
                <small>
                  {registrarHistoricoEtapa
                    ? 'A nova passagem será adicionada ao histórico.'
                    : 'Corrige o histórico: mantém a etapa escolhida desde sua primeira entrada e remove as passagens posteriores.'}
                </small>
              </span>
            </label>
          )}
          {error && <p className="formError">{error}</p>}
          <div className="modalActions">
            <button type="button" className="secondaryBtn" onClick={onClose}>
              Cancelar
            </button>
            <button type="submit" className="primaryBtn" disabled={saving}>
              {saving
                ? 'Salvando...'
                : !registrarHistoricoEtapa && allowHistoryCorrection
                  ? 'Corrigir histórico e mover'
                  : 'Confirmar mudança'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

export default ModalMudancaEtapaFunil
