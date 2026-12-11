import { useState } from 'react'
import { X, DollarSign } from 'lucide-react'
import { createNegocio } from '../../services/negociosService'
import { maskValorInput, parseValorInputToAmount } from '../../utils/currencyInput'
import { hasValidValorEstimado } from '../../utils/funilDrag'
import SearchableSelect from '../common/SearchableSelect'

function ModalCriarNegocioProposta({
  lead,
  etapaDestino,
  etapaFunilId,
  users = [],
  currentUser,
  onClose,
  onSuccess,
}) {
  const initialUserIds = lead.usuarioId
    ? [Number(lead.usuarioId)]
    : currentUser?.id
      ? [Number(currentUser.id)]
      : []

  const [titulo, setTitulo] = useState(`Negócio - ${lead.empresa || lead.nome || lead.lead}`)
  const [valorEstimado, setValorEstimado] = useState('')
  const [possivelDataInicio, setPossivelDataInicio] = useState('')
  const [faixaInvestimento, setFaixaInvestimento] = useState('')
  const [responsaveisIds, setResponsaveisIds] = useState(initialUserIds)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (!titulo.trim()) {
      setError('Informe um título para o negócio.')
      return
    }
    const parsedValor = parseValorInputToAmount(valorEstimado)
    if (!valorEstimado || !hasValidValorEstimado(parsedValor)) {
      setError('Informe um valor estimado válido maior que zero.')
      return
    }
    if (!responsaveisIds || responsaveisIds.length === 0) {
      setError('Selecione pelo menos um responsável.')
      return
    }

    setSaving(true)
    setError('')
    try {
      await createNegocio({
        leadId: lead.leadId,
        titulo: titulo.trim(),
        valorEstimado: parsedValor,
        possivelDataInicio: possivelDataInicio || null,
        faixaInvestimento: faixaInvestimento.trim() || null,
        responsaveisIds,
        etapaFunilId,
      })
      onSuccess()
      onClose()
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="modalOverlay" onClick={onClose}>
      <div className="modalCard modalCardWide" onClick={(event) => event.stopPropagation()}>
        <div className="modalHeader">
          <div className="modalTitleWithIcon">
            <DollarSign size={22} />
            <h3>Criar Negócio na Fase de {etapaDestino}</h3>
          </div>
          <button type="button" className="iconBtn" onClick={onClose} aria-label="Fechar">
            <X size={20} />
          </button>
        </div>

        <p className="modalHint">
          O lead <strong>{lead.empresa || lead.lead || lead.titulo}</strong> será promovido para a
          etapa de <strong>{etapaDestino}</strong> como um negócio ativo.
        </p>

        <form onSubmit={handleSubmit}>
          <div className="formGrid">
            <label className="inputGroup fullLine">
              <span>Título do negócio *</span>
              <input
                type="text"
                value={titulo}
                onChange={(e) => setTitulo(e.target.value)}
                required
                placeholder="Ex.: Negócio - Empresa Exemplo"
              />
            </label>

            <label className="inputGroup">
              <span>Valor estimado (R$) *</span>
              <input
                type="text"
                inputMode="numeric"
                value={valorEstimado}
                onChange={(e) => setValorEstimado(maskValorInput(e.target.value))}
                required
                placeholder="R$ 0,00"
              />
            </label>

            <label className="inputGroup">
              <span>Possível data de início do projeto</span>
              <input
                type="date"
                value={possivelDataInicio}
                onChange={(e) => setPossivelDataInicio(e.target.value)}
              />
            </label>

            <label className="inputGroup fullLine">
              <span>Faixa de investimento</span>
              <input
                type="text"
                value={faixaInvestimento}
                onChange={(e) => setFaixaInvestimento(e.target.value)}
                placeholder="Ex: R$ 5.000 a R$ 10.000"
              />
            </label>

            <div className="inputGroup fullLine">
              <SearchableSelect
                label="Responsáveis"
                placeholder="Selecione os responsáveis"
                searchPlaceholder="Buscar responsável..."
                options={users.map((u) => ({
                  value: u.id,
                  label: u.nome,
                }))}
                value={responsaveisIds}
                onChange={(val) => setResponsaveisIds(val.map(Number))}
                multiple
                required
              />
            </div>
          </div>

          {error && <p className="formError">{error}</p>}

          <div className="modalActions">
            <button type="button" className="secondaryBtn" onClick={onClose}>
              Cancelar
            </button>
            <button type="submit" className="primaryBtn" disabled={saving}>
              {saving ? 'Criando negócio...' : 'Criar Negócio e Avançar'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

export default ModalCriarNegocioProposta
