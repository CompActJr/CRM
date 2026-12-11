import { useRef, useState } from 'react'
import { Paperclip, Trophy, X } from 'lucide-react'
import { MODALIDADES_PROJETO } from '../../constants/leadOptions'
import {
  ACCEPTED_ARQUIVO_EXTENSIONS,
  MAX_ARQUIVO_BYTES,
  formatFileSize,
  uploadArquivo,
} from '../../services/arquivosService'
import { ganharNegocio } from '../../services/negociosService'
import { formatValorFromAmount, maskValorInput, parseValorInputToAmount } from '../../utils/currencyInput'
import { hasValidValorEstimado } from '../../utils/funilDrag'

function ModalGanharLead({
  negocio,
  etapaDestinoNome,
  etapaFunilId,
  currentUser,
  onClose,
  onSuccess,
}) {
  const [valorProjeto, setValorProjeto] = useState(
    negocio?.valorAcordado ? formatValorFromAmount(negocio.valorAcordado) : ''
  )
  const [macroarea, setMacroarea] = useState(negocio?.macroarea ?? '')
  const [escopoProjeto, setEscopoProjeto] = useState(negocio?.escopoProjeto ?? '')
  const [modalidadeProjeto, setModalidadeProjeto] = useState(negocio?.modalidadeProjeto ?? 'Presencial')
  const [perfilLead, setPerfilLead] = useState(negocio?.perfilLead ?? '')
  const [contratoFile, setContratoFile] = useState(null)
  const [fechadoNoServidor, setFechadoNoServidor] = useState(false)
  const fileInputRef = useRef(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const destinoLabel = etapaDestinoNome || 'Pós Venda'
  const etapaOrigemLabel = negocio?.etapa || 'Proposta'
  const tituloNegocio = negocio?.empresa || negocio?.lead || negocio?.titulo || 'Negócio'
  const valorEstimadoAtual = hasValidValorEstimado(negocio?.valorEstimado)
    ? formatValorFromAmount(negocio.valorEstimado)
    : null
  const targetNegocioId = negocio?.negocioId ?? negocio?.id

  const handleFileChange = (event) => {
    const file = event.target.files?.[0] ?? null
    event.target.value = ''
    if (!file) return
    if (file.size > MAX_ARQUIVO_BYTES) {
      setError(`O arquivo "${file.name}" ultrapassa o limite de 25 MB.`)
      return
    }
    setError('')
    setContratoFile(file)
  }

  const handleClearFile = () => {
    setContratoFile(null)
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }

  const handleSubmit = async (event) => {
    event.preventDefault()

    if (!fechadoNoServidor) {
      const valorFinal = parseValorInputToAmount(valorProjeto)
      if (!valorProjeto || !hasValidValorEstimado(valorFinal)) {
        setError('Informe o valor acordado com o cliente maior que zero.')
        return
      }
      if (!macroarea.trim()) {
        setError('Informe a macroárea do projeto.')
        return
      }
      if (!escopoProjeto.trim()) {
        setError('Informe o escopo do projeto.')
        return
      }
      if (!modalidadeProjeto) {
        setError('Selecione a modalidade do projeto (Presencial, Online ou Híbrido).')
        return
      }

      setSaving(true)
      setError('')
      try {
        await ganharNegocio(targetNegocioId, {
          valorAcordado: valorFinal,
          valorEstimado: valorFinal,
          macroarea: macroarea.trim(),
          escopoProjeto: escopoProjeto.trim(),
          modalidadeProjeto,
          perfilLead: perfilLead.trim() || null,
          ...(etapaFunilId ? { etapaFunilId } : {}),
          ...(currentUser?.id ? { usuarioId: Number(currentUser.id) } : {}),
        })
        setFechadoNoServidor(true)
      } catch (requestError) {
        setError(requestError.message)
        setSaving(false)
        return
      }
    } else {
      setSaving(true)
      setError('')
    }

    if (contratoFile) {
      try {
        await uploadArquivo(contratoFile, {
          negocioId: targetNegocioId,
          entidadeTipo: 'Contrato',
        })
      } catch (uploadError) {
        setSaving(false)
        setError(
          `Negócio enviado para ${destinoLabel}, mas não foi possível anexar o contrato: ${uploadError.message}`
        )
        return
      }
    }

    setSaving(false)
    onSuccess()
    onClose()
  }

  const handleConcluirSemAnexo = () => {
    onSuccess()
    onClose()
  }

  return (
    <div className="modalOverlay" onClick={fechadoNoServidor ? handleConcluirSemAnexo : onClose}>
      <div className="modalCard modalCardWide" onClick={(event) => event.stopPropagation()}>
        <div className="modalHeader">
          <div className="modalTitleWithIcon">
            <Trophy size={20} style={{ color: '#16a34a' }} />
            <h3>Fechar Negócio — {destinoLabel}</h3>
          </div>
          <button
            type="button"
            className="iconBtn"
            onClick={fechadoNoServidor ? handleConcluirSemAnexo : onClose}
            aria-label="Fechar"
          >
            <X size={20} />
          </button>
        </div>

        <p className="modalHint">
          O negócio <strong>{tituloNegocio}</strong> avançará de{' '}
          <strong>{etapaOrigemLabel}</strong> para <strong>{destinoLabel}</strong>. Preencha os
          dados finais do projeto acordado.
          {valorEstimadoAtual && (
            <>
              {' '}
              Valor estimado atual: <strong>{valorEstimadoAtual}</strong>.
            </>
          )}
        </p>

        <form onSubmit={handleSubmit}>
          <div className="formGrid">
            <label className="inputGroup">
              <span>Valor acordado com o cliente (R$) *</span>
              <input
                type="text"
                inputMode="numeric"
                value={valorProjeto}
                onChange={(event) => setValorProjeto(maskValorInput(event.target.value))}
                placeholder="R$ 0,00"
                disabled={fechadoNoServidor}
                autoFocus
                required
              />
            </label>

            <label className="inputGroup">
              <span>Modalidade do projeto *</span>
              <select
                value={modalidadeProjeto}
                onChange={(e) => setModalidadeProjeto(e.target.value)}
                disabled={fechadoNoServidor}
                required
              >
                {MODALIDADES_PROJETO.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="inputGroup fullLine">
              <span>Macroárea *</span>
              <input
                type="text"
                value={macroarea}
                onChange={(e) => setMacroarea(e.target.value)}
                placeholder="Ex: Gestão Estratégica, Processos, Marketing"
                disabled={fechadoNoServidor}
                required
              />
            </label>

            <label className="inputGroup fullLine">
              <span>Escopo do projeto *</span>
              <textarea
                rows={3}
                value={escopoProjeto}
                onChange={(e) => setEscopoProjeto(e.target.value)}
                placeholder="Descreva as entregas e o escopo fechado com o cliente..."
                disabled={fechadoNoServidor}
                required
              />
            </label>

            <label className="inputGroup fullLine">
              <span>Perfil do lead</span>
              <textarea
                rows={2}
                value={perfilLead}
                onChange={(e) => setPerfilLead(e.target.value)}
                placeholder="Características do perfil do decisor/cliente..."
                disabled={fechadoNoServidor}
              />
            </label>

            <div className="inputGroup fullLine">
              <span>Anexar contrato</span>
              <input
                ref={fileInputRef}
                type="file"
                accept={ACCEPTED_ARQUIVO_EXTENSIONS}
                onChange={handleFileChange}
              />
              <small className="fieldHelperText">
                Envie o contrato assinado (PDF, imagem ou DOC/DOCX até 25 MB) para disponibilizá-lo na visualização especial de contrato.
              </small>
              {contratoFile && (
                <div className="propostaAnexoItem" style={{ marginTop: '6px' }}>
                  <span className="propostaAnexoName">
                    <Paperclip size={14} />
                    {contratoFile.name} ({formatFileSize(contratoFile.size)})
                  </span>
                  <button
                    type="button"
                    className="propostaCardAction"
                    title="Remover arquivo selecionado"
                    onClick={handleClearFile}
                  >
                    <X size={15} />
                  </button>
                </div>
              )}
            </div>
          </div>

          {error && <p className="formError">{error}</p>}

          <div className="modalActions">
            {fechadoNoServidor ? (
              <>
                <button type="button" className="secondaryBtn" onClick={handleConcluirSemAnexo}>
                  Continuar sem anexo
                </button>
                <button type="submit" className="primaryBtn" disabled={saving || !contratoFile}>
                  {saving ? 'Enviando contrato...' : 'Tentar enviar contrato'}
                </button>
              </>
            ) : (
              <>
                <button type="button" className="secondaryBtn" onClick={onClose}>
                  Cancelar
                </button>
                <button type="submit" className="successBtn" disabled={saving}>
                  {saving ? 'Salvando...' : 'Confirmar e Ir para Pós Venda'}
                </button>
              </>
            )}
          </div>
        </form>
      </div>
    </div>
  )
}

export default ModalGanharLead
