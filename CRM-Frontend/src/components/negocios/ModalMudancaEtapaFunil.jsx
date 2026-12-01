import { useState } from 'react'
import { X } from 'lucide-react'

const InteracaoTipos = [
  { value: 'Ligacao', label: 'Ligação' },
  { value: 'Email', label: 'E-mail' },
  { value: 'Reuniao', label: 'Reunião' },
  { value: 'Nota', label: 'Nota' },
  { value: 'Registro', label: 'Registro' },
]

const ModalLabels = {
  title: 'Registrar mudança de etapa',
  tipo: 'Tipo da interação',
  data: 'Data da interação',
  descricao: 'Descrição',
  cancelar: 'Cancelar',
  confirmar: 'Confirmar mudança',
  saving: 'Salvando...',
  descricaoRequired: 'Informe a descrição da interação',
}

const toDateTimeLocalValue = (date = new Date()) => {
  const offset = date.getTimezoneOffset()
  const local = new Date(date.getTime() - offset * 60 * 1000)
  return local.toISOString().slice(0, 16)
}

export const buildMudancaEtapaDescricao = (etapaOrigem, etapaDestino, isLead = false) =>
  isLead
    ? `Lead movido de "${etapaOrigem}" para "${etapaDestino}".`
    : `Negócio movido de "${etapaOrigem}" para "${etapaDestino}".`

function ModalMudancaEtapaFunil({
  tituloNegocio,
  etapaOrigem,
  etapaDestino,
  isLead = false,
  allowHistoryCorrection = false,
  onClose,
  onConfirm,
}) {
  const [tipo, setTipo] = useState('Registro')
  const [descricao, setDescricao] = useState(buildMudancaEtapaDescricao(etapaOrigem, etapaDestino, isLead))
  const [dataInteracao, setDataInteracao] = useState(toDateTimeLocalValue())
  const [registrarHistoricoEtapa, setRegistrarHistoricoEtapa] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (!descricao.trim()) {
      setError(ModalLabels.descricaoRequired)
      return
    }

    setSaving(true)
    setError('')

    try {
      await onConfirm({
        tipo,
        descricao: descricao.trim(),
        dataInteracao,
      }, registrarHistoricoEtapa)
      onClose()
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="modalOverlay" onClick={onClose}>
      <div className="modalCard" onClick={(event) => event.stopPropagation()}>
        <div className="modalHeader">
          <h3>{isLead ? 'Registrar mudança de etapa do lead' : ModalLabels.title}</h3>
          <button type="button" className="iconBtn" onClick={onClose} aria-label="Fechar">
            <X size={20} />
          </button>
        </div>
        <p className="modalHint">
          {isLead ? 'O lead ' : 'O negócio '}<strong>{tituloNegocio}</strong> será movido de{' '}
          <strong>{etapaOrigem}</strong> para <strong>{etapaDestino}</strong>. Registre a interação
          para a linha do tempo.
        </p>
        <form onSubmit={handleSubmit}>
          <div className="formGrid">
            <label className="inputGroup">
              <span>{ModalLabels.tipo}</span>
              <select value={tipo} onChange={(event) => setTipo(event.target.value)} required>
                {InteracaoTipos.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="inputGroup">
              <span>{ModalLabels.data}</span>
              <input
                type="datetime-local"
                value={dataInteracao}
                onChange={(event) => setDataInteracao(event.target.value)}
                required
              />
            </label>
            <label className="inputGroup fullLine">
              <span>{ModalLabels.descricao}</span>
              <textarea
                rows={4}
                value={descricao}
                onChange={(event) => setDescricao(event.target.value)}
                required
              />
            </label>
          </div>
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
              {ModalLabels.cancelar}
            </button>
            <button type="submit" className="primaryBtn" disabled={saving}>
              {saving
                ? ModalLabels.saving
                : !registrarHistoricoEtapa && allowHistoryCorrection
                  ? 'Corrigir histórico e mover'
                  : ModalLabels.confirmar}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

export default ModalMudancaEtapaFunil
