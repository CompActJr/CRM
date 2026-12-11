import { useCallback, useEffect, useState } from 'react'
import { Plus, Trash2, X } from 'lucide-react'
import { createNicho, deleteNicho, fetchNichos, updateNicho } from '../../services/nichosService'

function ModalGerenciarNichos({ onClose, onUpdated }) {
  const [nichos, setNichos] = useState([])
  const [novoNome, setNovoNome] = useState('')
  const [novosSinonimos, setNovosSinonimos] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const loadNichos = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const data = await fetchNichos()
      setNichos(data)
      return data
    } catch (requestError) {
      setError(requestError.message)
      return null
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadNichos()
  }, [loadNichos])

  const notifyUpdate = async () => {
    const data = await loadNichos()
    onUpdated?.(data)
  }

  const handleCreate = async (event) => {
    event.preventDefault()
    const nome = novoNome.trim()
    if (!nome) return

    setSaving(true)
    setError('')
    try {
      await createNicho({
        nome,
        sinonimos: novosSinonimos,
        ativo: true,
      })
      setNovoNome('')
      setNovosSinonimos('')
      await notifyUpdate()
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setSaving(false)
    }
  }

  const handleToggleAtivo = async (nicho) => {
    setError('')
    try {
      await updateNicho(nicho.id, {
        nome: nicho.nome,
        sinonimos: nicho.sinonimos ?? [],
        ativo: !nicho.ativo,
      })
      await notifyUpdate()
    } catch (requestError) {
      setError(requestError.message)
    }
  }

  const handleDelete = async (nicho) => {
    const confirmed = window.confirm(`Excluir o nicho "${nicho.nome}"?`)
    if (!confirmed) return

    setError('')
    try {
      await deleteNicho(nicho.id)
      await notifyUpdate()
    } catch (requestError) {
      setError(requestError.message)
    }
  }

  return (
    <div className="modalOverlay modalOverlayStacked" onClick={onClose}>
      <div className="modalCard modalCardWide" onClick={(event) => event.stopPropagation()}>
        <div className="modalHeader">
          <h3>Nichos cadastrados</h3>
          <button type="button" className="iconBtn" onClick={onClose} aria-label="Fechar">
            <X size={20} />
          </button>
        </div>
        <p className="modalHint">
          Somente administradores podem cadastrar novos nichos. O sistema bloqueia variantes
          semelhantes (ex.: &ldquo;Escritório de Advocacia&rdquo; quando já existe &ldquo;Advocacia&rdquo;).
          Excluir um nicho remove-o da lista de seleção, mantendo o registro nos leads existentes.
        </p>

        <form className="nichoCreateForm" onSubmit={handleCreate}>
          <div className="motivoInlineForm">
            <input
              type="text"
              placeholder="Nome do novo nicho (ex.: Advocacia)"
              value={novoNome}
              onChange={(event) => setNovoNome(event.target.value)}
              maxLength={120}
            />
            <button type="submit" className="primaryBtn" disabled={saving || !novoNome.trim()}>
              <Plus size={18} />
              Adicionar
            </button>
          </div>
          <input
            type="text"
            className="nichoSinonimosInput"
            placeholder="Sinônimos / variantes para busca (separados por vírgula)"
            value={novosSinonimos}
            onChange={(event) => setNovosSinonimos(event.target.value)}
          />
        </form>

        {error && <p className="formError">{error}</p>}

        <div className="motivoListBox">
          {loading ? (
            <p className="tableMessage">Carregando nichos...</p>
          ) : nichos.length === 0 ? (
            <p className="tableMessage">Nenhum nicho cadastrado.</p>
          ) : (
            <ul className="motivoList">
              {nichos.map((nicho) => (
                <li key={nicho.id} className="motivoListItem">
                  <div className="motivoListInfo">
                    <div>
                      <strong>{nicho.nome}</strong>
                      {nicho.sinonimos?.length > 0 && (
                        <small className="nichoSinonimosHint">
                          Sinônimos: {nicho.sinonimos.join(', ')}
                        </small>
                      )}
                    </div>
                    <button
                      type="button"
                      className={nicho.ativo ? 'tag ok motivoTagBtn' : 'tag danger motivoTagBtn'}
                      onClick={() => handleToggleAtivo(nicho)}
                    >
                      {nicho.ativo ? 'Ativo' : 'Inativo'}
                    </button>
                  </div>
                  <button
                    type="button"
                    className="iconBtn dangerIcon"
                    onClick={() => handleDelete(nicho)}
                    aria-label={`Excluir ${nicho.nome}`}
                  >
                    <Trash2 size={18} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="modalActions">
          <button type="button" className="primaryBtn" onClick={onClose}>
            Concluir
          </button>
        </div>
      </div>
    </div>
  )
}

export default ModalGerenciarNichos

