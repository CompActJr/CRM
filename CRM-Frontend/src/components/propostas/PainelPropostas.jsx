import { useCallback, useEffect, useRef, useState } from 'react'
import { Download, Edit, Eye, Paperclip, PenLine, Plus, Trash2, X } from 'lucide-react'
import SearchableSelect from '../common/SearchableSelect'
import {
  createProposta,
  deleteProposta,
  downloadPropostaPdf,
  fetchPropostasByNegocio,
  updateProposta,
} from '../../services/propostasService'
import {
  ACCEPTED_ARQUIVO_EXTENSIONS,
  MAX_ARQUIVO_BYTES,
  deleteArquivo,
  downloadArquivo,
  formatFileSize,
  uploadArquivo,
  viewArquivo,
} from '../../services/arquivosService'
import { fetchUsuariosOpcoes } from '../../services/usuariosService'
import { formatValorFromAmount, maskValorInput, parseValorInputToAmount } from '../../utils/currencyInput'
import { isAdministrador } from '../../utils/userAccess'

const PropostaStatusOptions = [
  { value: 'Rascunho', label: 'Rascunho' },
  { value: 'Enviada', label: 'Enviada' },
  { value: 'EmNegociacao', label: 'Em negociação' },
  { value: 'Aceita', label: 'Aceita' },
  { value: 'Recusada', label: 'Recusada' },
]

const buildEmptyForm = (currentUser) => ({
  titulo: '',
  valor: '',
  status: 'Rascunho',
  dataProposta: new Date().toISOString().slice(0, 10),
  usuarioId: currentUser?.id ? String(currentUser.id) : '',
  observacoes: '',
})

const getStatusTagClass = (statusDb) => {
  if (statusDb === 'Aceita') return 'tag ok'
  if (statusDb === 'Recusada') return 'tag danger'
  if (statusDb === 'Enviada' || statusDb === 'EmNegociacao') return 'tag'
  return 'tag'
}

const brDateToInput = (brDate) => {
  if (!brDate) return ''
  const [day, month, year] = brDate.split('/')
  if (!day || !month || !year) return ''
  return `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`
}

const buildFormFromProposta = (proposta, currentUser) => ({
  titulo: proposta.titulo ?? '',
  valor: formatValorFromAmount(proposta.valorNumerico),
  status: proposta.statusDb ?? 'Rascunho',
  dataProposta: brDateToInput(proposta.dataProposta) || new Date().toISOString().slice(0, 10),
  usuarioId: String(proposta.usuarioId ?? currentUser?.id ?? ''),
  observacoes: proposta.observacoes ?? '',
})

function PainelPropostas({ negocioId, currentUser, onPropostasChange }) {
  const [propostas, setPropostas] = useState([])
  const [usuarios, setUsuarios] = useState([])
  const [form, setForm] = useState(buildEmptyForm(currentUser))
  const [selectedFiles, setSelectedFiles] = useState([])
  const [existingArquivos, setExistingArquivos] = useState([])
  const [deletingArquivoId, setDeletingArquivoId] = useState(null)
  const fileInputRef = useRef(null)
  const [editingId, setEditingId] = useState(null)
  const [formTab, setFormTab] = useState('dados')
  const [showForm, setShowForm] = useState(false)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [downloadingId, setDownloadingId] = useState(null)
  const [error, setError] = useState('')

  const loadPropostas = useCallback(async () => {
    if (!negocioId) return
    setLoading(true)
    setError('')
    try {
      const data = await fetchPropostasByNegocio(negocioId)
      setPropostas(data)
      onPropostasChange?.(data)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setLoading(false)
    }
  }, [negocioId])

  useEffect(() => {
    loadPropostas()
  }, [loadPropostas])

  useEffect(() => {
    const loadUsuarios = async () => {
      try {
        const data = await fetchUsuariosOpcoes()
        setUsuarios(data)
      } catch {
        setUsuarios([])
      }
    }
    loadUsuarios()
  }, [])

  useEffect(() => {
    if (!editingId && currentUser?.id) {
      setForm((previous) =>
        previous.usuarioId ? previous : { ...previous, usuarioId: String(currentUser.id) }
      )
    }
  }, [currentUser?.id, editingId])

  const clearFileInput = () => {
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }

  const resetForm = () => {
    setForm(buildEmptyForm(currentUser))
    setEditingId(null)
    setFormTab('dados')
    setSelectedFiles([])
    setExistingArquivos([])
    clearFileInput()
    setShowForm(false)
  }

  const openNewForm = () => {
    if (showForm && !editingId) {
      resetForm()
      return
    }
    setEditingId(null)
    setFormTab('dados')
    setForm(buildEmptyForm(currentUser))
    setSelectedFiles([])
    setExistingArquivos([])
    clearFileInput()
    setShowForm(true)
  }

  const openEditForm = (proposta) => {
    setEditingId(proposta.id)
    setFormTab('dados')
    setForm(buildFormFromProposta(proposta, currentUser))
    setSelectedFiles([])
    setExistingArquivos(proposta.arquivos ?? [])
    clearFileInput()
    setShowForm(true)
  }

  const handleFilesChange = (event) => {
    const picked = Array.from(event.target.files ?? [])
    event.target.value = ''
    if (picked.length === 0) return

    const oversized = picked.find((file) => file.size > MAX_ARQUIVO_BYTES)
    if (oversized) {
      setError(`O arquivo "${oversized.name}" ultrapassa o limite de 25 MB.`)
      return
    }

    setError('')
    setSelectedFiles((previous) => {
      const seen = new Set(previous.map((file) => `${file.name}:${file.size}:${file.lastModified}`))
      const next = [...previous]
      for (const file of picked) {
        const key = `${file.name}:${file.size}:${file.lastModified}`
        if (!seen.has(key)) {
          seen.add(key)
          next.push(file)
        }
      }
      return next
    })
  }

  const handleRemoveSelectedFile = (indexToRemove) => {
    setSelectedFiles((previous) => previous.filter((_, index) => index !== indexToRemove))
  }

  const handleChange = (event) => {
    const { name, value } = event.target
    setForm((previous) => ({ ...previous, [name]: value }))
  }

  const handleValorChange = (event) => {
    setForm((previous) => ({ ...previous, valor: maskValorInput(event.target.value) }))
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (!form.usuarioId) {
      setError('Selecione um responsável.')
      return
    }
    const valorNumerico = parseValorInputToAmount(form.valor)
    if (!Number.isFinite(valorNumerico) || valorNumerico <= 0) {
      setError('Informe um valor válido maior que zero.')
      return
    }
    setSaving(true)
    setError('')
    try {
      const payload = {
        titulo: form.titulo,
        valor: valorNumerico,
        status: form.status,
        dataProposta: form.dataProposta,
        usuarioId: Number(form.usuarioId),
        observacoes: form.observacoes,
      }
      let propostaId = editingId
      if (editingId) {
        await updateProposta(editingId, payload)
      } else {
        const propostaCriada = await createProposta(negocioId, payload)
        propostaId = propostaCriada.id
        setEditingId(propostaId)
      }

      if (selectedFiles.length > 0) {
        const remainingFiles = [...selectedFiles]
        try {
          for (const file of selectedFiles) {
            const uploaded = await uploadArquivo(file, { propostaId })
            setExistingArquivos((previous) => [...previous, uploaded])
            remainingFiles.shift()
          }
          setSelectedFiles([])
        } catch (uploadError) {
          setSelectedFiles(remainingFiles)
          await loadPropostas()
          throw uploadError
        }
      }

      resetForm()
      await loadPropostas()
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async (proposta) => {
    const confirmed = window.confirm(`Excluir a proposta "${proposta.titulo}"?`)
    if (!confirmed) return
    setError('')
    try {
      await deleteProposta(proposta.id)
      await loadPropostas()
    } catch (requestError) {
      setError(requestError.message)
    }
  }

  const handleDownloadPdf = async (proposta) => {
    if (downloadingId) return
    setDownloadingId(proposta.id)
    setError('')
    try {
      await downloadPropostaPdf(proposta.id)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setDownloadingId(null)
    }
  }

  const handleViewArquivo = async (arquivo) => {
    setError('')
    try {
      await viewArquivo(arquivo.id, arquivo.nomeOriginal)
    } catch (requestError) {
      setError(requestError.message)
    }
  }

  const handleDownloadArquivo = async (arquivo) => {
    setError('')
    try {
      await downloadArquivo(arquivo.id, arquivo.nomeOriginal)
    } catch (requestError) {
      setError(requestError.message)
    }
  }

  const handleDeleteArquivo = async (arquivo) => {
    const confirmed = window.confirm(`Remover o documento "${arquivo.nomeOriginal}" permanentemente?`)
    if (!confirmed) return
    setDeletingArquivoId(arquivo.id)
    setError('')
    try {
      await deleteArquivo(arquivo.id)
      setExistingArquivos((previous) => previous.filter((item) => item.id !== arquivo.id))
      await loadPropostas()
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setDeletingArquivoId(null)
    }
  }

  return (
    <div className="leadTabContent">
      <div className="leadActionBar">
        <button type="button" className="primaryBtn" onClick={openNewForm}>
          <Plus size={18} />
          {showForm && !editingId ? 'Fechar formulário' : 'Nova proposta'}
        </button>
      </div>

      {showForm && (
        <form className="propostaForm" onSubmit={handleSubmit}>
          <div className="leadTabs propostaFormTabs">
            <button
              type="button"
              className={formTab === 'dados' ? 'leadTab active' : 'leadTab'}
              onClick={() => setFormTab('dados')}
            >
              Dados
            </button>
            <button
              type="button"
              className={formTab === 'observacoes' ? 'leadTab active' : 'leadTab'}
              onClick={() => setFormTab('observacoes')}
            >
              Observações
            </button>
          </div>

          {formTab === 'dados' && (
            <div className="interacaoForm formGrid">
              <label className="inputGroup">
                <span>Título *</span>
                <input name="titulo" value={form.titulo} onChange={handleChange} required />
              </label>
              <label className="inputGroup">
                <span>Valor (R$) *</span>
                <input
                  name="valor"
                  inputMode="numeric"
                  value={form.valor}
                  onChange={handleValorChange}
                  placeholder="R$ 0,00"
                  required
                />
              </label>
              <label className="inputGroup">
                <span>Data *</span>
                <input
                  type="date"
                  name="dataProposta"
                  value={form.dataProposta}
                  onChange={handleChange}
                  required
                />
              </label>
              <label className="inputGroup">
                <span>Status *</span>
                <select name="status" value={form.status} onChange={handleChange} required>
                  {PropostaStatusOptions.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
              <SearchableSelect
                label="Responsável"
                placeholder="Selecione o responsável"
                searchPlaceholder="Buscar responsável..."
                options={usuarios.map((usuario) => ({
                  value: String(usuario.id),
                  label: usuario.nome,
                }))}
                value={form.usuarioId}
                onChange={(val) => setForm((previous) => ({ ...previous, usuarioId: val }))}
                required
              />
              <label className="inputGroup">
                <span>Anexos</span>
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept={ACCEPTED_ARQUIVO_EXTENSIONS}
                  onChange={handleFilesChange}
                />
                <small>
                  Formatos aceitos: .png, .jpg, .jpeg, .pdf, .txt, .doc, .docx, .xls, .xlsx, .ppt, .pptx
                  <br />
                  Tamanho limite: 25MB por arquivo
                </small>
              </label>
              {selectedFiles.length > 0 && (
                <div className="fullLine">
                  <div className="propostaAnexosList">
                    {selectedFiles.map((file, index) => (
                      <div
                        className="propostaAnexoItem"
                        key={`${file.name}-${file.size}-${file.lastModified}`}
                      >
                        <span className="propostaAnexoName">
                          <Paperclip size={14} />
                          {file.name} ({formatFileSize(file.size)}) — pronto para enviar
                        </span>
                        <div className="propostaAnexoActions">
                          <button
                            type="button"
                            className="propostaCardAction"
                            title="Remover da fila"
                            onClick={() => handleRemoveSelectedFile(index)}
                          >
                            <X size={15} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {existingArquivos.length > 0 && (
                <div className="fullLine">
                  <div className="propostaAnexosList">
                    {existingArquivos.map((arquivo) => {
                      const canDelete =
                        isAdministrador(currentUser) ||
                        Number(currentUser?.id) === Number(arquivo.usuarioId)

                      return (
                        <div className="propostaAnexoItem" key={arquivo.id}>
                          <span className="propostaAnexoName">
                            <Paperclip size={14} />
                            {arquivo.nomeOriginal} ({formatFileSize(arquivo.tamanhoBytes)})
                          </span>
                          <div className="propostaAnexoActions">
                            <button
                              type="button"
                              className="propostaCardAction"
                              title="Visualizar documento"
                              onClick={() => handleViewArquivo(arquivo)}
                            >
                              <Eye size={15} />
                            </button>
                            <button
                              type="button"
                              className="propostaCardAction"
                              title="Baixar documento"
                              onClick={() => handleDownloadArquivo(arquivo)}
                            >
                              <Download size={15} />
                            </button>
                            {canDelete && (
                              <button
                                type="button"
                                className="propostaCardAction"
                                title="Remover documento"
                                disabled={deletingArquivoId === arquivo.id}
                                onClick={() => handleDeleteArquivo(arquivo)}
                              >
                                <Trash2 size={15} />
                              </button>
                            )}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {formTab === 'observacoes' && (
            <div className="interacaoForm formGrid">
              <label className="inputGroup fullLine">
                <span>Observações da proposta</span>
                <textarea
                  name="observacoes"
                  value={form.observacoes}
                  onChange={handleChange}
                  rows={6}
                  placeholder="Condições comerciais, escopo, prazos, observações para o cliente..."
                />
              </label>
            </div>
          )}

          <div className="entityFormActions propostaFormActions">
            <button type="button" className="secondaryBtn" onClick={resetForm}>
              <X size={18} />
              Cancelar
            </button>
            <button type="submit" className="primaryBtn" disabled={saving}>
              <PenLine size={18} />
              {saving ? 'Salvando...' : editingId ? 'Atualizar proposta' : 'Salvar proposta'}
            </button>
          </div>
        </form>
      )}

      {error && <p className="formError">{error}</p>}

      {loading ? (
          <p className="tableMessage">Carregando propostas...</p>
      ) : propostas.length === 0 ? (
          <p className="tableMessage">Nenhuma proposta cadastrada.</p>
      ) : (
          <div className="propostaList">
            {propostas.map((proposta) => {
              const responsavel =
                proposta.responsavel ??
                usuarios.find((usuario) => Number(usuario.id) === Number(proposta.usuarioId))?.nome

              return (
                  <article className="propostaCard" key={proposta.id}>
                    <div className="propostaCardMeta">
            <span className={getStatusTagClass(proposta.statusDb)}>
              {proposta.status}
            </span>
                      <span>{proposta.dataProposta}</span>
                    </div>

                    <div className="propostaCardHeader">
                      <strong className="propostaCardTitle">
                        {proposta.titulo}
                      </strong>
                      <strong className="propostaValor">
                        {proposta.valor}
                      </strong>
                    </div>

                    {proposta.observacoes && (
                        <p className="propostaCardDescription">
                          {proposta.observacoes}
                        </p>
                    )}

                    {proposta.arquivos?.length > 0 && (
                      <div className="propostaAnexosList">
                        {proposta.arquivos.map((arquivo) => (
                          <div className="propostaAnexoItem" key={arquivo.id}>
                            <span className="propostaAnexoName">
                              <Paperclip size={14} />
                              {arquivo.nomeOriginal}
                            </span>
                            <div className="propostaAnexoActions">
                              <button
                                type="button"
                                className="propostaCardAction"
                                title="Visualizar anexo"
                                onClick={() => handleViewArquivo(arquivo)}
                              >
                                <Eye size={15} />
                              </button>
                              <button
                                type="button"
                                className="propostaCardAction"
                                title="Baixar anexo"
                                onClick={() => handleDownloadArquivo(arquivo)}
                              >
                                <Download size={15} />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="propostaCardFooter">
                      {responsavel && (
                          <span>Responsável: {responsavel}</span>
                      )}

                      <div className="propostaCardActions">
                        <button
                            type="button"
                            className="propostaCardAction"
                            title="Baixar PDF"
                            onClick={() => handleDownloadPdf(proposta)}
                        >
                          <Download size={16} />
                        </button>

                        <button
                            type="button"
                            className="propostaCardAction"
                            title="Editar proposta"
                            onClick={() => openEditForm(proposta)}
                        >
                          <Edit size={16} />
                        </button>

                        <button
                            type="button"
                            className="propostaCardAction"
                            title="Excluir proposta"
                            onClick={() => handleDelete(proposta)}
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </div>
                  </article>
              )
            })}
          </div>
      )}
    </div>
  )
}

export default PainelPropostas
