import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  ArrowRight,
  Check,
  ChevronRight,
  Download,
  Edit,
  Eye,
  FileText,
  RotateCcw,
  Trophy,
  XCircle,
} from 'lucide-react'
import { LeadVisaoGeral, NegocioVisaoGeral } from '../components/common/VisaoGeralSections'
import PainelInteracoes from '../components/interacoes/PainelInteracoes'
import PainelPropostas from '../components/propostas/PainelPropostas'
import PainelTarefas from '../components/tarefas/PainelTarefas'
import PainelTimeline from '../components/timeline/PainelTimeline'
import ModalGanharLead from '../components/negocios/ModalGanharLead'
import ModalMarcarPerdida from '../components/negocios/ModalMarcarPerdida'
import ModalMudancaEtapaFunil from '../components/negocios/ModalMudancaEtapaFunil'
import PainelContrato from '../components/negocios/PainelContrato'
import Header from '../components/layout/Header'
import { fetchPropostasByNegocio, downloadPropostaPdf } from '../services/propostasService'
import { fetchNegocioById, updateNegocio } from '../services/negociosService'
import { fetchEtapasFunil } from '../services/etapasService'
import { createInteracaoForNegocio } from '../services/interacoesService'
import {
  buildUpdatePayload,
  findEtapaPosVenda,
  hasValidValorEstimado,
  isEtapaPerdida,
  isEtapaProposta,
  isEtapaVendida,
} from '../utils/funilDrag'


function NegocioDetails({
  setScreen,
  negocioId,
  initialTab = 'overview',
  currentUser,
  onEditNegocio,
  onViewLead,
}) {
  const [activeTab, setActiveTab] = useState(initialTab || 'overview')
  const [negocio, setNegocio] = useState(null)
  const [etapas, setEtapas] = useState([])
  const [propostas, setPropostas] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [stageError, setStageError] = useState('')

  const [showPerdaModal, setShowPerdaModal] = useState(false)
  const [showGanharModal, setShowGanharModal] = useState(false)
  const [mudancaEtapaModal, setMudancaEtapaModal] = useState(null)
  const [actionLoading, setActionLoading] = useState(false)
  const [downloadingPdf, setDownloadingPdf] = useState(false)
  const [documentError, setDocumentError] = useState('')

  const loadNegocio = useCallback(async () => {
    if (!negocioId) {
      setLoading(false)
      return
    }
    setLoading(true)
    setError('')
    setStageError('')

    try {
      const [data, propostasData, etapasData] = await Promise.all([
        fetchNegocioById(negocioId),
        fetchPropostasByNegocio(negocioId),
        fetchEtapasFunil(),
      ])
      setNegocio(data)
      setPropostas(propostasData)
      setEtapas(Array.isArray(etapasData) ? etapasData : [])
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setLoading(false)
    }
  }, [negocioId])

  useEffect(() => {
    loadNegocio()
  }, [loadNegocio])

  useEffect(() => {
    setActiveTab(initialTab || 'overview')
  }, [negocioId, initialTab])

  const propostaRecente = propostas[0] ?? null

  const dealStages = useMemo(() => {
    return etapas
      .filter((e) => e.ordem >= 4 && !isEtapaPerdida(e.nome))
      .sort((a, b) => a.ordem - b.ordem)
  }, [etapas])

  const currentEtapa = useMemo(() => {
    if (!negocio) return null
    return (
      etapas.find((e) => e.id === negocio.etapaFunilId) || {
        id: negocio.etapaFunilId,
        nome: negocio.etapa || 'Proposta',
        ordem: 4,
      }
    )
  }, [negocio, etapas])

  const currentOrdem = currentEtapa?.ordem ?? 4
  const isNegocioPerdido = Boolean(negocio?.perdida || negocio?.motivoPerdaId)
  const etapaPosVenda = useMemo(() => findEtapaPosVenda(etapas), [etapas])
  const isPosVenda =
    !isNegocioPerdido &&
    (isEtapaVendida(currentEtapa?.nome || negocio?.etapa) || currentOrdem === 6)
  const isEmProposta =
    !isNegocioPerdido && isEtapaProposta(currentEtapa?.nome || negocio?.etapa, currentOrdem)

  const proximaEtapa = useMemo(() => {
    if (isNegocioPerdido) return null
    return etapas.find((e) => e.ordem === currentOrdem + 1 && !isEtapaPerdida(e.nome))
  }, [etapas, currentOrdem, isNegocioPerdido])

  const handleAvancarPara = (targetEtapa) => {
    if (!targetEtapa || !negocio) return
    if (!isNegocioPerdido && (isEtapaVendida(targetEtapa.nome) || targetEtapa.ordem === 6)) {
      setStageError('')
      setShowGanharModal(true)
      return
    }
    if (!hasValidValorEstimado(negocio.valorEstimado)) {
      setStageError('Preencha o valor estimado do negócio antes de avançar de etapa.')
      return
    }
    setStageError('')
    setMudancaEtapaModal({
      etapaOrigem: isNegocioPerdido ? 'Negócio perdido' : currentEtapa?.nome || 'Etapa anterior',
      etapaDestino: targetEtapa.nome,
      etapaOrigemOrdem: isNegocioPerdido ? 0 : currentOrdem,
      etapaDestinoOrdem: targetEtapa.ordem,
      etapaFunilId: targetEtapa.id,
    })
  }

  const handleReativarNegocio = () => {
    const primeiraEtapa = dealStages[0]
    if (!primeiraEtapa) return
    if (!hasValidValorEstimado(negocio?.valorEstimado)) {
      setStageError('Preencha o valor estimado do negócio antes de reativá-lo.')
      return
    }
    setStageError('')
    setMudancaEtapaModal({
      etapaOrigem: 'Negócio perdido',
      etapaDestino: primeiraEtapa.nome,
      etapaOrigemOrdem: 0,
      etapaDestinoOrdem: primeiraEtapa.ordem,
      etapaFunilId: primeiraEtapa.id,
    })
  }

  const handleConfirmMudancaEtapa = async (interacao, registrarHistoricoEtapa, extraPayload = {}) => {
    if (!mudancaEtapaModal || !negocio) return
    setActionLoading(true)
    setStageError('')
    try {
      await updateNegocio(
        negocio.id,
        {
          ...buildUpdatePayload(negocio, mudancaEtapaModal.etapaFunilId),
          ...(extraPayload.comentariosNegociacao !== undefined
            ? { comentariosNegociacao: extraPayload.comentariosNegociacao }
            : {}),
          registrarHistoricoEtapa,
        }
      )
      const resolvedUserId =
        currentUser?.id ??
        negocio.usuarioId ??
        (negocio.responsaveis && negocio.responsaveis[0]?.id)
      await createInteracaoForNegocio(negocio.id, {
        ...interacao,
        ...(resolvedUserId ? { usuarioId: Number(resolvedUserId) } : {}),
      })
      setMudancaEtapaModal(null)
      await loadNegocio()
    } catch (err) {
      setStageError(err.message)
      throw err
    } finally {
      setActionLoading(false)
    }
  }

  const handlePerdidaSuccess = async () => {
    setShowPerdaModal(false)
    await loadNegocio()
  }

  const handleDownloadPdf = async () => {
    if (!propostaRecente) return
    setDownloadingPdf(true)
    setDocumentError('')
    try {
      await downloadPropostaPdf(propostaRecente.id)
    } catch (requestError) {
      setDocumentError(requestError.message)
    } finally {
      setDownloadingPdf(false)
    }
  }



  if (loading) {

    return (

      <>

        <Header title="Detalhes do Negócio" subtitle="Carregando dados do negócio" />

        <p className="tableMessage">Carregando...</p>

      </>

    )

  }



  if (error || !negocio) {
    return (
      <>
        <Header title="Detalhes do Negócio" subtitle="Não foi possível carregar o negócio" />
        <p className="formError">{error || 'Negócio não encontrado.'}</p>

        <button className="secondaryBtn" onClick={() => setScreen('negocios')}>
          Voltar para Negocios
        </button>
      </>
    )
  }

  return (
    <>
      <Header title="Detalhes do Negócio" subtitle="Acompanhe evolução comercial, histórico e documentos" />

      <div className="leadActionBar">
        {onViewLead && negocio.leadId && (
          <button
            type="button"
            className="secondaryBtn"
            onClick={() => onViewLead(negocio.leadId)}
          >
            <Eye size={18} />
            Ver Empresa / Lead
          </button>
        )}
        {onEditNegocio && (
          <button
            type="button"
            className="secondaryBtn"
            onClick={() => onEditNegocio(negocio.id)}
            style={{ marginLeft: 'auto' }}
          >
            <Edit size={18} />
            Editar Negócio
          </button>
        )}
      </div>

      {/* Controle de Etapas do Funil */}
      <section className="leadStagePanel">
        <div className="leadStageHeader">
          <div className="leadStageMeta">
            <span className="leadStageEyebrow">Etapa do Negócio</span>
            <div className="leadStageTitle">
              {isNegocioPerdido ? (
                <>
                  <span className="tag danger">Perdido</span>
                  {negocio.motivoPerda && (
                    <span style={{ fontSize: '13px', color: '#64748b', fontWeight: 500 }}>
                      Motivo: {negocio.motivoPerda}
                    </span>
                  )}
                </>
              ) : (
                <>
                  <span>{currentEtapa?.nome || negocio.etapa}</span>
                  {!proximaEtapa && (
                    <span className="tag ok">Ganho / Fechado</span>
                  )}
                </>
              )}
            </div>
          </div>

          <div className="leadStageActions">
            {isNegocioPerdido ? (
              <button
                type="button"
                className="primaryBtn"
                onClick={handleReativarNegocio}
                disabled={actionLoading}
              >
                <RotateCcw size={16} />
                Reativar Negócio
              </button>
            ) : (
              <>
                {isEmProposta && etapaPosVenda && (
                  <button
                    type="button"
                    className="successBtn"
                    onClick={() => setShowGanharModal(true)}
                    disabled={actionLoading}
                  >
                    <Trophy size={16} />
                    Ganhar lead
                  </button>
                )}

                {proximaEtapa && (
                  <button
                    type="button"
                    className="primaryBtn"
                    onClick={() => handleAvancarPara(proximaEtapa)}
                    disabled={actionLoading}
                  >
                    <ArrowRight size={16} />
                    Avançar para {proximaEtapa.nome}
                  </button>
                )}

                {!isPosVenda && (
                  <button
                    type="button"
                    className="secondaryBtn"
                    onClick={() => setShowPerdaModal(true)}
                    title="Marcar negócio como perdido"
                  >
                    <XCircle size={16} />
                    Marcar como perdida
                  </button>
                )}
              </>
            )}
          </div>
        </div>

        {/* Stepper visual com as etapas do funil */}
        <div className="leadStageStepper">
          {dealStages.map((stage, index) => {
            const isCompleted = !isNegocioPerdido && currentOrdem > stage.ordem
            const isActive = !isNegocioPerdido && currentOrdem === stage.ordem
            const isClickable = !actionLoading && (!isActive || isNegocioPerdido)

            let stepClass = 'leadStageStep'
            if (isCompleted) stepClass += ' completed'
            else if (isActive) stepClass += ' active'

            return (
              <div key={stage.id} style={{ display: 'contents' }}>
                <button
                  type="button"
                  className={stepClass}
                  onClick={() => isClickable && handleAvancarPara(stage)}
                  disabled={!isClickable}
                  title={`Mover para ${stage.nome}`}
                >
                  <span className="leadStageStepNumber">
                    {isCompleted ? <Check size={14} strokeWidth={3} /> : index + 1}
                  </span>
                  <span>{stage.nome}</span>
                </button>
                {index < dealStages.length - 1 && (
                  <div className={`leadStageStepArrow ${isCompleted ? 'completed' : ''}`}>
                    <ChevronRight size={16} />
                  </div>
                )}
              </div>
            )
          })}
        </div>
        {stageError && <p className="formError">{stageError}</p>}
      </section>

      <div className="leadDetailsLayout">
        <aside className="leadSummaryCard">
          <h2>{negocio.titulo}</h2>

          <div className="leadSummaryTags">
            {negocio.perdida && <span className="tag danger">Perdido</span>}
          </div>

          <div className="leadSummaryList">

            <div>

              <strong>Lead</strong>

              <p>{negocio.lead}</p>

            </div>

            <div>
              <strong>Responsáveis</strong>
              {negocio.responsaveis && negocio.responsaveis.length > 0 ? (
                <div className="leadSummaryTags">
                  {negocio.responsaveis.map((resp) => (
                    <span key={resp.id} className="tag admin">
                      {resp.nome}
                    </span>
                  ))}
                </div>
              ) : (
                <p>{negocio.responsavel || '-'}</p>
              )}
            </div>

            <div>

              <strong>Etapa</strong>

              <p>{negocio.etapa}</p>

            </div>

            <div>
              <strong>Valor</strong>
              <p>{negocio.valor}</p>
            </div>

            {negocio.possivelDataInicio && (
              <div>
                <strong>Possível data de início</strong>
                <p>{negocio.possivelDataInicio}</p>
              </div>
            )}

            {negocio.faixaInvestimento && (
              <div>
                <strong>Faixa de investimento</strong>
                <p>{negocio.faixaInvestimento}</p>
              </div>
            )}

            {negocio.comentariosNegociacao && (
              <div>
                <strong>Comentários (Negociação)</strong>
                <p>{negocio.comentariosNegociacao}</p>
              </div>
            )}

            {negocio.valorAcordadoFormatado && (
              <div>
                <strong>Valor acordado</strong>
                <p>{negocio.valorAcordadoFormatado}</p>
              </div>
            )}

            {negocio.macroarea && (
              <div>
                <strong>Macroárea</strong>
                <p>{negocio.macroarea}</p>
              </div>
            )}

            {negocio.modalidadeProjetoLabel && (
              <div>
                <strong>Modalidade do projeto</strong>
                <p>{negocio.modalidadeProjetoLabel}</p>
              </div>
            )}

            {negocio.escopoProjeto && (
              <div>
                <strong>Escopo do projeto</strong>
                <p>{negocio.escopoProjeto}</p>
              </div>
            )}

            {negocio.perfilLead && (
              <div>
                <strong>Perfil do lead</strong>
                <p>{negocio.perfilLead}</p>
              </div>
            )}

            <div>
              <strong>Data de criação</strong>
              <p>{negocio.dataCriacao}</p>
            </div>

            {negocio.motivoPerda && (

              <div>

                <strong>Motivo da perda</strong>

                <p>{negocio.motivoPerda}</p>

              </div>

            )}

          </div>

          {!negocio.perdida && !isPosVenda && (

            <button type="button" className="dangerBtn full" onClick={() => setShowPerdaModal(true)}>

              <XCircle size={18} />

              Marcar como perdida

            </button>

          )}

          <button className="secondaryBtn full" onClick={() => setScreen('negocios')}>
            Voltar para Negocios
          </button>

        </aside>



        <section className="leadWorkspaceCard">

          <div className="leadTabs">
            <button
              type="button"
              className={activeTab === 'overview' ? 'leadTab active' : 'leadTab'}
              onClick={() => setActiveTab('overview')}
            >
              Visão Geral
            </button>
            <button
              type="button"
              className={activeTab === 'contract' ? 'leadTab active' : 'leadTab'}
              onClick={() => setActiveTab('contract')}
            >
              Contrato
              {(negocio.contratos?.length ?? 0) > 0 && (
                <span className="leadTabCount">{negocio.contratos.length}</span>
              )}
            </button>
            <button
              type="button"
              className={activeTab === 'timeline' ? 'leadTab active' : 'leadTab'}
              onClick={() => setActiveTab('timeline')}
            >
              Histórico
            </button>
            <button
              type="button"
              className={activeTab === 'interacoes' ? 'leadTab active' : 'leadTab'}
              onClick={() => setActiveTab('interacoes')}
            >
              Interações
            </button>
            <button
              type="button"
              className={activeTab === 'tarefas' ? 'leadTab active' : 'leadTab'}
              onClick={() => setActiveTab('tarefas')}
            >
              Tarefas
            </button>
            <button
              type="button"
              className={activeTab === 'proposals' ? 'leadTab active' : 'leadTab'}
              onClick={() => setActiveTab('proposals')}
            >
              Propostas
            </button>
            <button
              type="button"
              className={activeTab === 'documents' ? 'leadTab active' : 'leadTab'}
              onClick={() => setActiveTab('documents')}
            >
              Documentos
            </button>
          </div>

          {activeTab === 'overview' && (
            <div className="leadTabContent">
              <NegocioVisaoGeral
                negocio={negocio}
                onOpenContratoTab={() => setActiveTab('contract')}
              />
              <LeadVisaoGeral
                lead={negocio.leadDetalhes}
                onViewLead={onViewLead}
                hideLinkedNegocios
              />
            </div>
          )}

          {activeTab === 'contract' && (
            <PainelContrato
              negocio={negocio}
              propostas={propostas}
              currentUser={currentUser}
              onContratoChange={loadNegocio}
              onGoToTab={setActiveTab}
            />
          )}



          {activeTab === 'timeline' && (

            <PainelTimeline negocioId={negocio.id} />

          )}



          {activeTab === 'interacoes' && (

            <PainelInteracoes

              leadId={negocio.leadId}

              negocioId={negocio.id}

              currentUser={currentUser}

            />

          )}



          {activeTab === 'tarefas' && (

            <PainelTarefas

              leadId={negocio.leadId}

              negocioId={negocio.id}

              currentUser={currentUser}

            />

          )}



          {activeTab === 'proposals' && (

            <PainelPropostas

              negocioId={negocio.id}

              currentUser={currentUser}

              onPropostasChange={setPropostas}

            />

          )}



          {activeTab === 'documents' && (

            <div className="leadTabContent">

              {propostaRecente ? (

                <div className="documentPreview">

                  <div className="documentPreviewHeader">

                    <div>

                      <FileText size={20} />

                      <strong>{propostaRecente.titulo}</strong>

                    </div>

                    <button
                      type="button"
                      className="secondaryBtn"
                      onClick={handleDownloadPdf}
                      disabled={downloadingPdf}
                    >
                      <Download size={18} />
                      {downloadingPdf ? 'Gerando PDF...' : 'Baixar PDF'}
                    </button>
                  </div>
                  {documentError && <p className="formError">{documentError}</p>}

                  <div className="documentPreviewBody">

                    <h3>Resumo da proposta mais recente</h3>

                    <p>

                      Proposta vinculada ao negócio <strong>{negocio.titulo}</strong>.

                    </p>

                    <ul>

                      <li>Valor: {propostaRecente.valor}</li>

                      <li>Status: {propostaRecente.status}</li>

                      <li>Data: {propostaRecente.dataProposta}</li>

                      <li>Responsável: {propostaRecente.responsavel ?? negocio.responsavel}</li>

                      <li>Etapa do negócio: {negocio.etapa}</li>
                    </ul>
                  </div>

                </div>

              ) : (

                <p className="tableMessage">

                  Cadastre uma proposta na aba Propostas para visualizar o resumo aqui.

                </p>

              )}

            </div>

          )}

        </section>

      </div>

      {mudancaEtapaModal && (
        <ModalMudancaEtapaFunil
          tituloNegocio={negocio.titulo}
          etapaOrigem={mudancaEtapaModal.etapaOrigem}
          etapaDestino={mudancaEtapaModal.etapaDestino}
          etapaOrigemOrdem={mudancaEtapaModal.etapaOrigemOrdem}
          etapaDestinoOrdem={mudancaEtapaModal.etapaDestinoOrdem}
          isLead={false}
          allowHistoryCorrection
          onClose={() => setMudancaEtapaModal(null)}
          onConfirm={handleConfirmMudancaEtapa}
        />
      )}

      {showPerdaModal && (
        <ModalMarcarPerdida
          negocio={negocio}
          currentUser={currentUser}
          onClose={() => setShowPerdaModal(false)}
          onSuccess={handlePerdidaSuccess}
        />
      )}

      {showGanharModal && (
        <ModalGanharLead
          negocio={negocio}
          etapaDestinoNome={etapaPosVenda?.nome}
          etapaFunilId={etapaPosVenda?.id}
          currentUser={currentUser}
          onClose={() => setShowGanharModal(false)}
          onSuccess={async () => {
            setShowGanharModal(false)
            await loadNegocio()
          }}
        />
      )}

    </>

  )

}



export default NegocioDetails


