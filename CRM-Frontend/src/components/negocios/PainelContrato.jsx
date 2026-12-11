import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Download,
  ExternalLink,
  FileCheck2,
  FileText,
  Paperclip,
  Trash2,
  Upload,
} from 'lucide-react'
import {
  ACCEPTED_ARQUIVO_EXTENSIONS,
  MAX_ARQUIVO_BYTES,
  deleteArquivo,
  downloadArquivo,
  fetchArquivoPreviewUrl,
  fetchArquivos,
  formatFileSize,
  uploadArquivo,
  viewArquivo,
} from '../../services/arquivosService'
import { downloadPropostaPdf } from '../../services/propostasService'
import { isAdministrador } from '../../utils/userAccess'

const INLINE_FRAME_EXTS = new Set(['pdf', 'txt'])
const INLINE_IMAGE_EXTS = new Set(['png', 'jpg', 'jpeg'])

const formatDateTimeBr = (value) => {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
}

function PainelContrato({
  negocio,
  propostas = [],
  currentUser,
  onContratoChange,
  onGoToTab,
}) {
  const [contratos, setContratos] = useState(() => negocio?.contratos ?? [])
  const [selectedId, setSelectedId] = useState(() => negocio?.contratos?.[0]?.id ?? null)
  const [loadingList, setLoadingList] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [deletingId, setDeletingId] = useState(null)
  const [downloadingPdfId, setDownloadingPdfId] = useState(null)
  const [previewState, setPreviewState] = useState({ url: '', mimeType: '', loading: false, error: '' })
  const [error, setError] = useState('')
  const fileInputRef = useRef(null)

  const loadContratos = useCallback(async () => {
    if (!negocio?.id) return
    setLoadingList(true)
    setError('')
    try {
      const data = await fetchArquivos({
        negocioId: negocio.id,
        entidadeTipo: 'Contrato',
      })
      setContratos(data)
      setSelectedId((prev) => {
        if (prev && data.some((item) => item.id === prev)) return prev
        return data[0]?.id ?? null
      })
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setLoadingList(false)
    }
  }, [negocio?.id])

  useEffect(() => {
    loadContratos()
  }, [loadContratos])

  const selectedContrato = useMemo(() => {
    if (contratos.length === 0) return null
    return contratos.find((c) => c.id === selectedId) ?? contratos[0]
  }, [contratos, selectedId])

  useEffect(() => {
    let active = true
    let createdObjectUrl = ''

    const loadPreview = async () => {
      if (!selectedContrato) {
        setPreviewState({ url: '', mimeType: '', loading: false, error: '' })
        return
      }
      const ext = String(selectedContrato.extensao ?? '').toLowerCase()
      if (!INLINE_FRAME_EXTS.has(ext) && !INLINE_IMAGE_EXTS.has(ext)) {
        setPreviewState({ url: '', mimeType: selectedContrato.mimeType || '', loading: false, error: '' })
        return
      }

      setPreviewState({ url: '', mimeType: '', loading: true, error: '' })
      try {
        const result = await fetchArquivoPreviewUrl(
          selectedContrato.id,
          selectedContrato.nomeOriginal
        )
        createdObjectUrl = result.url
        if (!active) {
          window.URL.revokeObjectURL(createdObjectUrl)
          return
        }
        setPreviewState({
          url: result.url,
          mimeType: result.mimeType,
          loading: false,
          error: '',
        })
      } catch (err) {
        if (!active) return
        setPreviewState({
          url: '',
          mimeType: '',
          loading: false,
          error: err.message || 'Não foi possível carregar a pré-visualização.',
        })
      }
    }

    loadPreview()

    return () => {
      active = false
      if (createdObjectUrl) {
        window.URL.revokeObjectURL(createdObjectUrl)
      }
    }
  }, [selectedContrato?.id, selectedContrato?.extensao, selectedContrato?.mimeType, selectedContrato?.nomeOriginal])

  const handleUploadContrato = async (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file || !negocio?.id) return

    if (file.size > MAX_ARQUIVO_BYTES) {
      setError(`O arquivo "${file.name}" ultrapassa o limite de 25 MB.`)
      return
    }

    setUploading(true)
    setError('')
    try {
      const uploaded = await uploadArquivo(file, {
        negocioId: negocio.id,
        entidadeTipo: 'Contrato',
      })
      await loadContratos()
      setSelectedId(uploaded.id)
      await onContratoChange?.()
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setUploading(false)
    }
  }

  const handleDeleteContrato = async (contrato) => {
    const confirmed = window.confirm(
      `Remover o contrato "${contrato.nomeOriginal}" permanentemente?`
    )
    if (!confirmed) return
    setDeletingId(contrato.id)
    setError('')
    try {
      await deleteArquivo(contrato.id)
      await loadContratos()
      await onContratoChange?.()
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setDeletingId(null)
    }
  }

  const handleView = async (arquivo) => {
    setError('')
    try {
      await viewArquivo(arquivo.id, arquivo.nomeOriginal)
    } catch (err) {
      setError(err.message)
    }
  }

  const handleDownload = async (arquivo) => {
    setError('')
    try {
      await downloadArquivo(arquivo.id, arquivo.nomeOriginal)
    } catch (err) {
      setError(err.message)
    }
  }

  const handleDownloadPropostaPdf = async (proposta) => {
    setDownloadingPdfId(proposta.id)
    setError('')
    try {
      await downloadPropostaPdf(proposta.id)
    } catch (err) {
      setError(err.message)
    } finally {
      setDownloadingPdfId(null)
    }
  }

  const selectedExt = String(selectedContrato?.extensao ?? '').toLowerCase()
  const isImage = INLINE_IMAGE_EXTS.has(selectedExt)
  const isFrame = INLINE_FRAME_EXTS.has(selectedExt)

  return (
    <div className="leadTabContent">
      <div className="contractHeroCard">
        <div className="contractHeroTop">
          <div className="contractHeroTitle">
            <div className={`contractStatusIcon ${contratos.length > 0 ? 'ready' : 'pending'}`}>
              <FileCheck2 size={22} />
            </div>
            <div>
              <div className="contractHeroBadges">
                <h3>Contrato do Projeto</h3>
                {contratos.length > 0 ? (
                  <span className="tag ok">Contrato anexado ({contratos.length})</span>
                ) : (
                  <span className="tag task">Pendente de anexo</span>
                )}
              </div>
              <p className="contractHeroSub">
                {negocio.empresa || negocio.lead} · {negocio.titulo}
              </p>
            </div>
          </div>

          <div className="contractHeroActions">
            <input
              ref={fileInputRef}
              type="file"
              accept={ACCEPTED_ARQUIVO_EXTENSIONS}
              onChange={handleUploadContrato}
              hidden
            />
            <button
              type="button"
              className="primaryBtn"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload size={16} />
              {uploading
                ? 'Enviando...'
                : contratos.length > 0
                  ? 'Enviar nova versão / aditivo'
                  : 'Anexar contrato'}
            </button>
          </div>
        </div>

        <div className="contractSummaryGrid">
          <div className="overviewField">
            <span className="overviewFieldLabel">Valor acordado</span>
            <div className="overviewFieldValue">
              {negocio.valorAcordadoFormatado || negocio.valor || '—'}
            </div>
          </div>
          <div className="overviewField">
            <span className="overviewFieldLabel">Modalidade</span>
            <div className="overviewFieldValue">{negocio.modalidadeProjetoLabel || '—'}</div>
          </div>
          <div className="overviewField">
            <span className="overviewFieldLabel">Macroárea</span>
            <div className="overviewFieldValue">{negocio.macroarea || '—'}</div>
          </div>
          <div className="overviewField">
            <span className="overviewFieldLabel">Etapa</span>
            <div className="overviewFieldValue">{negocio.etapa || '—'}</div>
          </div>
          {negocio.escopoProjeto && (
            <div className="overviewField fullLine">
              <span className="overviewFieldLabel">Escopo acordado</span>
              <div className="overviewFieldValue">{negocio.escopoProjeto}</div>
            </div>
          )}
        </div>
      </div>

      {error && <p className="formError">{error}</p>}

      {loadingList && contratos.length === 0 ? (
        <p className="tableMessage">Carregando contrato...</p>
      ) : selectedContrato ? (
        <div className="contractViewerCard">
          <div className="contractPreviewToolbar">
            <div className="contractPreviewMeta">
              <FileText size={18} />
              <div>
                <strong>{selectedContrato.nomeOriginal}</strong>
                <small>
                  {formatFileSize(selectedContrato.tamanhoBytes)} · Enviado em{' '}
                  {formatDateTimeBr(selectedContrato.createdAt)}
                  {selectedContrato.responsavel ? ` por ${selectedContrato.responsavel}` : ''}
                </small>
              </div>
            </div>

            <div className="contractToolbarButtons">
              <button
                type="button"
                className="secondaryBtn"
                onClick={() => handleView(selectedContrato)}
              >
                <ExternalLink size={15} />
                Abrir em nova aba
              </button>
              <button
                type="button"
                className="secondaryBtn"
                onClick={() => handleDownload(selectedContrato)}
              >
                <Download size={15} />
                Baixar
              </button>
              {(isAdministrador(currentUser) ||
                Number(currentUser?.id) === Number(selectedContrato.usuarioId)) && (
                <button
                  type="button"
                  className="dangerBtn"
                  disabled={deletingId === selectedContrato.id}
                  onClick={() => handleDeleteContrato(selectedContrato)}
                >
                  <Trash2 size={15} />
                  {deletingId === selectedContrato.id ? 'Excluindo...' : 'Excluir'}
                </button>
              )}
            </div>
          </div>

          {contratos.length > 1 && (
            <div className="contractVersionsRow">
              <span>Versões enviadas:</span>
              <div className="contractVersionsChips">
                {contratos.map((item, idx) => (
                  <button
                    key={item.id}
                    type="button"
                    className={`contractVersionChip${item.id === selectedContrato.id ? ' active' : ''}`}
                    onClick={() => setSelectedId(item.id)}
                  >
                    {idx === 0 ? 'Mais recente' : `Versão ${contratos.length - idx}`} ·{' '}
                    {item.nomeOriginal}
                  </button>
                ))}
              </div>
            </div>
          )}

          {previewState.loading ? (
            <div className="contractEmptyStage">
              <p className="tableMessage">Carregando visualização do contrato...</p>
            </div>
          ) : previewState.error ? (
            <div className="contractEmptyStage">
              <p className="formError">{previewState.error}</p>
              <button
                type="button"
                className="secondaryBtn"
                onClick={() => handleDownload(selectedContrato)}
              >
                <Download size={16} />
                Baixar arquivo
              </button>
            </div>
          ) : isFrame && previewState.url ? (
            <iframe
              className={`contractPreviewFrame${selectedExt === 'txt' ? ' contractPreviewText' : ''}`}
              src={previewState.url}
              title={selectedContrato.nomeOriginal}
            />
          ) : isImage && previewState.url ? (
            <div className="contractImageStage">
              <img src={previewState.url} alt={selectedContrato.nomeOriginal} />
            </div>
          ) : (
            <div className="contractEmptyStage">
              <FileText size={36} />
              <strong>{selectedContrato.nomeOriginal}</strong>
              <p className="fieldHelperText">
                Visualização embutida disponível para PDF, PNG, JPG e TXT. Baixe o arquivo para abri-lo localmente.
              </p>
              <button
                type="button"
                className="primaryBtn"
                onClick={() => handleDownload(selectedContrato)}
              >
                <Download size={16} />
                Baixar contrato
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="contractEmptyStage">
          <FileCheck2 size={36} />
          <strong>Nenhum contrato anexado ainda</strong>
          <p className="fieldHelperText">
            Anexe o contrato fechado com o cliente (PDF, DOC/DOCX ou imagem) para visualizá-lo diretamente aqui.
          </p>
          <button
            type="button"
            className="primaryBtn"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload size={16} />
            {uploading ? 'Enviando...' : 'Anexar contrato'}
          </button>
        </div>
      )}

      {/* Propostas e anexos vinculados para consulta rápida junto do contrato */}
      <div className="overviewCard" style={{ marginTop: '16px' }}>
        <div className="overviewCardHeader">
          <h3>Proposta Comercial Vinculada</h3>
          {onGoToTab && (
            <button
              type="button"
              className="secondaryBtn"
              onClick={() => onGoToTab('proposals')}
            >
              Gerenciar propostas
            </button>
          )}
        </div>

        {propostas.length === 0 ? (
          <p className="fieldHelperText">
            Nenhuma proposta cadastrada ainda. Use a aba Propostas para registrar e anexar o arquivo da proposta.
          </p>
        ) : (
          <div className="overviewNegociosList">
            {propostas.map((proposta) => (
              <div key={proposta.id} className="overviewNegocioItem">
                <div className="overviewNegocioItemHeader">
                  <div>
                    <strong>{proposta.titulo}</strong>
                    <div className="leadSummaryTags" style={{ marginTop: '6px' }}>
                      <span className="tag info">{proposta.status}</span>
                      <span className="tag ok">{proposta.valor}</span>
                      <span className="tag">{proposta.dataProposta}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="secondaryBtn"
                    disabled={downloadingPdfId === proposta.id}
                    onClick={() => handleDownloadPropostaPdf(proposta)}
                  >
                    <Download size={15} />
                    {downloadingPdfId === proposta.id ? 'Gerando...' : 'Baixar resumo PDF'}
                  </button>
                </div>

                {proposta.arquivos?.length > 0 && (
                  <div className="propostaAnexosList" style={{ marginTop: '10px' }}>
                    {proposta.arquivos.map((arquivo) => (
                      <div className="propostaAnexoItem" key={arquivo.id}>
                        <span className="propostaAnexoName">
                          <Paperclip size={14} />
                          {arquivo.nomeOriginal} ({formatFileSize(arquivo.tamanhoBytes)})
                        </span>
                        <div className="propostaAnexoActions">
                          <button
                            type="button"
                            className="propostaCardAction"
                            title="Visualizar anexo"
                            onClick={() => handleView(arquivo)}
                          >
                            <ExternalLink size={15} />
                          </button>
                          <button
                            type="button"
                            className="propostaCardAction"
                            title="Baixar anexo"
                            onClick={() => handleDownload(arquivo)}
                          >
                            <Download size={15} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

export default PainelContrato

