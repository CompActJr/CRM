import { useEffect, useState, useCallback, useMemo } from 'react'
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronRight,
  Edit,
  ExternalLink,
  Plus,
  RotateCcw,
  Tag,
  Trophy,
  UserX,
} from 'lucide-react'
import PainelInteracoes from '../components/interacoes/PainelInteracoes'
import PainelTarefas from '../components/tarefas/PainelTarefas'
import PainelTimeline from '../components/timeline/PainelTimeline'
import ModalCriarNegocioProposta from '../components/negocios/ModalCriarNegocioProposta'
import ModalGanharLead from '../components/negocios/ModalGanharLead'
import ModalMudancaEtapaFunil from '../components/negocios/ModalMudancaEtapaFunil'
import ModalMarcarPerdida from '../components/negocios/ModalMarcarPerdida'
import Header from '../components/layout/Header'
import { LeadVisaoGeral } from '../components/common/VisaoGeralSections'
import { fetchLeadById, mudarEtapaLead, toggleSemRetornoLead } from '../services/leadsService'
import { fetchEtapasFunil } from '../services/etapasService'
import { fetchUsuariosOpcoes } from '../services/usuariosService'
import { findEtapaPosVenda, isEtapaPerdida, isEtapaProposta, isEtapaVendida } from '../utils/funilDrag'

const normalizeLeadTab = (tab) => {
  if (!tab || tab === 'contact' || tab === 'notes') return 'overview'
  return tab
}

function LeadDetails({
  setScreen,
  leadId,
  initialTab = 'overview',
  initialAction = null,
  onViewNegocio,
  onEditLead,
  currentUser,
}) {
  const [activeTab, setActiveTab] = useState(() => normalizeLeadTab(initialTab))
  const [lead, setLead] = useState(null)
  const [showCriarNegocio, setShowCriarNegocio] = useState(initialAction === 'criarProposta')
  const [etapaPropostaId, setEtapaPropostaId] = useState(4)
  const [etapas, setEtapas] = useState([])
  const [mudancaEtapaModal, setMudancaEtapaModal] = useState(null)
  const [showPerdidaModal, setShowPerdidaModal] = useState(false)
  const [ganharNegocioModal, setGanharNegocioModal] = useState(null)
  const [actionLoading, setActionLoading] = useState(false)
  const [users, setUsers] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [stageError, setStageError] = useState('')

  const loadLead = useCallback(async () => {
    if (!leadId) {
      setLoading(false)
      return
    }
    setLoading(true)
    setError('')
    setStageError('')
    try {
      const data = await fetchLeadById(leadId)
      setLead(data)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setLoading(false)
    }
  }, [leadId])

  useEffect(() => {
    loadLead()
  }, [loadLead])

  useEffect(() => {
    fetchEtapasFunil()
      .then((etapasData) => {
        const sorted = [...etapasData].sort((a, b) => a.ordem - b.ordem)
        setEtapas(sorted)
        const proposta =
          sorted.find((e) => e.ordem === 4) ||
          sorted.find((e) => e.nome === 'Proposta')
        if (proposta) setEtapaPropostaId(proposta.id)
      })
      .catch(() => {})

    fetchUsuariosOpcoes().then(setUsers).catch(() => {})
  }, [])

  useEffect(() => {
    setActiveTab(normalizeLeadTab(initialTab))
    if (initialAction === 'criarProposta') {
      setShowCriarNegocio(true)
    }
  }, [leadId, initialTab, initialAction])

  const leadStages = useMemo(() => {
    return etapas.filter((e) => !isEtapaPerdida(e.nome) && e.ordem <= 4)
  }, [etapas])

  const currentEtapa = useMemo(() => {
    if (!lead) return null
    return (
      etapas.find((e) => e.id === lead.etapaFunilId) || {
        id: lead.etapaFunilId,
        nome: lead.etapa || 'Mapeamento',
        ordem: lead.etapaOrdem ?? 1,
      }
    )
  }, [lead, etapas])

  const currentOrdem = currentEtapa?.ordem ?? 1
  const isLeadInativo = lead?.status === 'Inativo'
  const etapaPosVenda = useMemo(() => findEtapaPosVenda(etapas), [etapas])
  const etapaMapeamento = useMemo(() => etapas.find((e) => e.ordem === 1) ?? null, [etapas])

  const isPosVenda = useMemo(() => {
    if (!lead || isLeadInativo) return false
    return (
      isEtapaVendida(currentEtapa?.nome || lead.etapa) ||
      currentOrdem === 6 ||
      (lead.negocios ?? []).some((n) => !n.perdida && isEtapaVendida(n.etapa))
    )
  }, [lead, isLeadInativo, currentEtapa, currentOrdem])

  const negocioEmProposta = useMemo(() => {
    if (!lead || isLeadInativo || !isEtapaProposta(currentEtapa?.nome || lead.etapa, currentOrdem)) {
      return null
    }
    return (lead.negocios ?? []).find((n) => !n.perdida && isEtapaProposta(n.etapa)) ?? null
  }, [lead, isLeadInativo, currentEtapa, currentOrdem])

  const proximaEtapa = useMemo(() => {
    if (isLeadInativo) return null
    return etapas.find((e) => e.ordem === currentOrdem + 1 && !isEtapaPerdida(e.nome))
  }, [etapas, currentOrdem, isLeadInativo])

  const canMoveToStage = (targetEtapa) => {
    if (!targetEtapa) return false
    if (isLeadInativo) return targetEtapa.ordem === 1
    if (targetEtapa.ordem === currentOrdem) return false
    if (currentOrdem === 1) return targetEtapa.ordem === 2
    if (currentOrdem === 2) return targetEtapa.ordem === 1 || targetEtapa.ordem === 3
    if (currentOrdem === 3) return targetEtapa.ordem === 4
    return targetEtapa.ordem === 4 && currentOrdem >= 3
  }

  const handleAvancarPara = (targetEtapa) => {
    if (!targetEtapa || !lead) return
    setStageError('')
    if (targetEtapa.ordem >= 4) {
      if (currentOrdem < 3) {
        setStageError('Avance o lead até a etapa de Diagnóstico antes de criar uma proposta/negócio.')
        return
      }
      setShowCriarNegocio(true)
      return
    }
    if (!canMoveToStage(targetEtapa)) {
      if (currentOrdem === 2) {
        setStageError(
          'Na etapa Entrada de Contato só é permitido avançar para Diagnóstico, voltar para Mapeamento ou desqualificar.'
        )
      }
      return
    }
    setMudancaEtapaModal({
      etapaOrigem: isLeadInativo ? 'Desqualificado' : currentEtapa?.nome || 'Etapa anterior',
      etapaDestino: targetEtapa.nome,
      etapaOrigemOrdem: isLeadInativo ? 0 : currentOrdem,
      etapaDestinoOrdem: targetEtapa.ordem,
      etapaFunilId: targetEtapa.id,
    })
  }

  const handleReativarLead = () => {
    const primeiraEtapa = etapas.find((e) => e.ordem === 1) || etapas[0]
    if (!primeiraEtapa) return
    setMudancaEtapaModal({
      etapaOrigem: 'Desqualificado',
      etapaDestino: primeiraEtapa.nome,
      etapaOrigemOrdem: 0,
      etapaDestinoOrdem: primeiraEtapa.ordem,
      etapaFunilId: primeiraEtapa.id,
    })
  }

  const handleConfirmMudancaEtapa = async (interacao, registrarHistoricoEtapa, extraPayload = {}) => {
    if (!mudancaEtapaModal || !lead) return
    setActionLoading(true)
    setStageError('')
    try {
      await mudarEtapaLead(lead.id, {
        etapaFunilId: mudancaEtapaModal.etapaFunilId,
        registrarHistoricoEtapa,
        ...extraPayload,
        interacao: {
          ...interacao,
          ...(currentUser?.id ? { usuarioId: Number(currentUser.id) } : {}),
        },
        ...(currentUser?.id ? { usuarioId: Number(currentUser.id) } : {}),
      })
      setMudancaEtapaModal(null)
      await loadLead()
    } catch (err) {
      setStageError(err.message)
      throw err
    } finally {
      setActionLoading(false)
    }
  }

  const handleToggleSemRetorno = async () => {
    if (!lead || actionLoading) return
    setActionLoading(true)
    setStageError('')
    try {
      await toggleSemRetornoLead(lead.id, !lead.semRetornoContato)
      await loadLead()
    } catch (err) {
      setStageError(err.message)
    } finally {
      setActionLoading(false)
    }
  }

  const handlePerdidaSuccess = async () => {
    setShowPerdidaModal(false)
    await loadLead()
  }

  const tabs = [
    { id: 'overview', label: 'Visão Geral' },
    { id: 'negocios', label: 'Negócios' },
    { id: 'timeline', label: 'Histórico' },
    { id: 'interacoes', label: 'Interações' },
    { id: 'tarefas', label: 'Tarefas' },
  ]

  if (loading) {
    return (
      <>
        <Header title="Detalhes do Lead" subtitle="Carregando informações do lead" />
        <p className="tableMessage">Carregando...</p>
      </>
    )
  }

  if (error || !lead) {
    return (
      <>
        <Header title="Detalhes do Lead" subtitle="Não foi possível carregar o lead" />
        <p className="formError">{error || 'Lead não encontrado.'}</p>
        <button type="button" className="secondaryBtn" onClick={() => setScreen('leads')}>
          Voltar para Leads
        </button>
      </>
    )
  }

  return (
    <>
      <Header title="Detalhes da Empresa / Lead" subtitle="Acompanhe dados comerciais, etapas e negócios vinculados" />

      <div className="leadActionBar">
        <button
          type="button"
          className="secondaryBtn"
          onClick={() => (onEditLead ? onEditLead(lead.id) : setScreen && setScreen('leadForm'))}
          title="Editar dados deste lead"
          style={{ marginLeft: 'auto' }}
        >
          <Edit size={18} />
          Editar Empresa / Lead
        </button>
      </div>

      {/* Controle de Etapas do Funil */}
      <section className="leadStagePanel">
        <div className="leadStageHeader">
          <div className="leadStageMeta">
            <span className="leadStageEyebrow">Etapa de Vendas</span>
            <div className="leadStageTitle">
              {isLeadInativo ? (
                <>
                  <span className="tag danger">Desqualificado</span>
                  {lead.motivoPerda && (
                    <span className="leadStageSubInfo">Motivo: {lead.motivoPerda}</span>
                  )}
                </>
              ) : (
                <>
                  <span>{currentEtapa?.nome || lead.etapa}</span>
                  {currentOrdem >= 4 && (
                    <span className="tag ok">Fase de Negócio</span>
                  )}
                  {lead.semRetornoContato && (
                    <span className="tag task">
                      Sem retorno · Disponível p/ prospecção
                      {lead.semRetornoPor?.nome ? ` (${lead.semRetornoPor.nome})` : ''}
                    </span>
                  )}
                </>
              )}
            </div>
          </div>

          <div className="leadStageActions">
            {isLeadInativo ? (
              <button
                type="button"
                className="primaryBtn"
                onClick={handleReativarLead}
                disabled={actionLoading}
              >
                <RotateCcw size={16} />
                Reativar Lead
              </button>
            ) : (
              <>
                {currentOrdem === 2 && (
                  <>
                    <button
                      type="button"
                      className={lead.semRetornoContato ? 'primaryBtn' : 'secondaryBtn'}
                      onClick={handleToggleSemRetorno}
                      disabled={actionLoading}
                      title="Sinaliza para toda a equipe que não houve retorno e pode ser prospectado por outro membro"
                    >
                      <Tag size={16} />
                      {lead.semRetornoContato ? 'Remover tag Sem retorno' : 'Marcar Sem retorno'}
                    </button>
                    {etapaMapeamento && (
                      <button
                        type="button"
                        className="secondaryBtn"
                        onClick={() => handleAvancarPara(etapaMapeamento)}
                        disabled={actionLoading}
                      >
                        <ArrowLeft size={16} />
                        Voltar para Mapeamento
                      </button>
                    )}
                  </>
                )}

                {negocioEmProposta && etapaPosVenda && (
                  <button
                    type="button"
                    className="successBtn"
                    onClick={() => setGanharNegocioModal(negocioEmProposta)}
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
                    {proximaEtapa.ordem >= 4
                      ? 'Avançar para Proposta (Criar Negócio)'
                      : `Avançar para ${proximaEtapa.nome}`}
                  </button>
                )}

                {currentOrdem >= 4 && !proximaEtapa && !isPosVenda && (
                  <button
                    type="button"
                    className="primaryBtn"
                    onClick={() => setShowCriarNegocio(true)}
                  >
                    <Plus size={16} />
                    Novo Negócio / Proposta
                  </button>
                )}

                {!isPosVenda && (
                  <button
                    type="button"
                    className="secondaryBtn"
                    onClick={() => setShowPerdidaModal(true)}
                    title="Desqualificar lead no funil"
                  >
                    <UserX size={16} />
                    Desqualificar
                  </button>
                )}
              </>
            )}
          </div>
        </div>

        {/* Aviso de fluxo de cadência na etapa Entrada de Contato */}
        {!isLeadInativo && currentOrdem === 2 && (
          <div className="cadenceAlertBanner" role="status">
            <AlertTriangle size={18} />
            <span>
              Seu processo comercial <strong>{lead.empresa || lead.nome}</strong> está parado a{' '}
              <strong>{lead.diasNaEtapa ?? 0}</strong> dias: verifique a ação correspondente no fluxo
              de cadência!
            </span>
          </div>
        )}

        {/* Stepper visual com as etapas do funil */}
        <div className="leadStageStepper">
          {leadStages.map((stage, index) => {
            const isCompleted = !isLeadInativo && currentOrdem > stage.ordem
            const isActive = !isLeadInativo && currentOrdem === stage.ordem
            const isClickable = !actionLoading && canMoveToStage(stage)

            let stepClass = 'leadStageStep'
            if (isCompleted) stepClass += ' completed'
            else if (isActive) stepClass += ' active'

            return (
              <div key={stage.id} style={{ display: 'contents' }}>
                <button
                  type="button"
                  className={stepClass}
                  disabled={!isClickable}
                  onClick={() => isClickable && handleAvancarPara(stage)}
                  title={
                    !isClickable
                      ? isActive
                        ? 'Etapa atual'
                        : 'Avance etapa por etapa seguindo as regras do funil'
                      : stage.ordem >= 4
                        ? 'Criar proposta comercial / negócio'
                        : `Mover para ${stage.nome}`
                  }
                >
                  <span className="leadStageStepNumber">
                    {isCompleted ? <Check size={12} strokeWidth={3} /> : stage.ordem}
                  </span>
                  <span>{stage.nome}</span>
                </button>
                {index < leadStages.length - 1 && (
                  <ChevronRight size={16} className="leadStageStepArrow" />
                )}
              </div>
            )
          })}
        </div>
        {stageError && <p className="formError">{stageError}</p>}
      </section>

      <div className="leadDetailsLayout">
        <aside className="leadSummaryCard">
          <h2>{lead.empresa || lead.nome}</h2>
          <div className="leadSummaryTags">
            <span className={lead.status === 'Ativo' ? 'tag ok' : 'tag danger'}>{lead.status}</span>
            {!isLeadInativo && lead.etapa && (
              <span className="tag info">{lead.etapa}</span>
            )}
            {lead.semRetornoContato && (
              <span className="tag task">Sem retorno</span>
            )}
          </div>
          <div className="leadSummaryList">
            <div>
              <strong>Etapa do funil</strong>
              <p>{isLeadInativo ? 'Desqualificado / Perdido' : (lead.etapa || '—')}</p>
            </div>
            <div>
              <strong>Lead principal</strong>
              <p>{lead.nome}</p>
            </div>
            <div>
              <strong>Telefone / WhatsApp</strong>
              <p>{lead.telefone || '—'}</p>
            </div>
            <div>
              <strong>Cidade / Estado</strong>
              <p>{lead.cidadeEstado || lead.cidade || '—'}</p>
            </div>
            <div>
              <strong>Origem do mapeamento</strong>
              <p>{lead.origemMapeamento || '—'}</p>
            </div>
            <div>
              <strong>Nicho</strong>
              <p>{lead.nicho || '—'}</p>
            </div>
            <div>
              <strong>Google Maps</strong>
              {lead.googleMapsUrl ? (
                <p>
                  <a href={lead.googleMapsUrl} target="_blank" rel="noreferrer" className="linkBtn">
                    Abrir no Maps <ExternalLink size={13} />
                  </a>
                </p>
              ) : (
                <p>—</p>
              )}
            </div>
            <div>
              <strong>Avaliação no Google</strong>
              <p>
                {lead.avaliacaoGoogleNota !== null && lead.avaliacaoGoogleNota !== undefined
                  ? `Nota ${lead.avaliacaoGoogleNota}${
                      lead.avaliacaoGoogleDestaque ? ` — ${lead.avaliacaoGoogleDestaque}` : ''
                    }`
                  : lead.avaliacaoGoogleDestaque || '—'}
              </p>
            </div>
            <div>
              <strong>Anos de mercado</strong>
              <p>
                {lead.anosMercado !== null && lead.anosMercado !== undefined
                  ? `${lead.anosMercado} ano(s)`
                  : '—'}
              </p>
            </div>
            <div>
              <strong>Horário de funcionamento</strong>
              <p>
                {lead.horarioNaoEncontrado
                  ? 'Não encontrado'
                  : lead.horarioFuncionamento || '—'}
              </p>
            </div>
            <div>
              <strong>Data de cadastro</strong>
              <p>{lead.dataCadastro}</p>
            </div>
            <div>
              <strong>Responsáveis</strong>
              {lead.responsaveis && lead.responsaveis.length > 0 ? (
                <div className="leadSummaryTags">
                  {lead.responsaveis.map((resp) => (
                    <span key={resp.id} className="tag admin">
                      {resp.nome}
                    </span>
                  ))}
                </div>
              ) : (
                <p>{lead.responsavel || '—'}</p>
              )}
            </div>
          </div>
          <div className="leadSummaryActions">
            <button
              type="button"
              className="secondaryBtn"
              onClick={() => (onEditLead ? onEditLead(lead.id) : setScreen && setScreen('leadForm'))}
            >
              <Edit size={16} />
              Editar Lead
            </button>
            <button type="button" className="secondaryBtn" onClick={() => setScreen('leads')}>
              Voltar para Leads
            </button>
          </div>
        </aside>

        <section className="leadWorkspaceCard">
          <div className="leadTabs">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                className={activeTab === tab.id ? 'leadTab active' : 'leadTab'}
                onClick={() => setActiveTab(tab.id)}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {activeTab === 'overview' && (
            <div className="leadTabContent">
              <LeadVisaoGeral lead={lead} onViewNegocio={onViewNegocio} />
            </div>
          )}

          {activeTab === 'negocios' && (
            <div className="leadTabContent">
              <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '16px' }}>
                {currentOrdem >= 3 ? (
                  <button
                    type="button"
                    className="primaryBtn"
                    onClick={() => setShowCriarNegocio(true)}
                  >
                    <Plus size={16} />
                    Novo Negócio
                  </button>
                ) : (
                  <small className="fieldHelperText">
                    Negócios só podem ser criados a partir da etapa de Diagnóstico ao avançar para Proposta.
                  </small>
                )}
              </div>
              {lead.negocios?.length === 0 ? (
                <p className="tableMessage">Nenhum negócio vinculado a este lead.</p>
              ) : (
                <div className="tableCard">
                  <table>
                    <thead>
                      <tr>
                        <th>Título</th>
                        <th>Etapa</th>
                        <th>Valor</th>
                        <th>Ação</th>
                      </tr>
                    </thead>
                    <tbody>
                      {lead.negocios.map((negocio) => (
                        <tr key={negocio.id}>
                          <td>{negocio.titulo}</td>
                          <td>{negocio.etapa}</td>
                          <td>{negocio.valor}</td>
                          <td>
                            <button
                              type="button"
                              className="secondaryBtn"
                              onClick={() => onViewNegocio(negocio.id)}
                            >
                              Ver
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {activeTab === 'timeline' && <PainelTimeline leadId={lead.id} />}

          {activeTab === 'interacoes' && (
            <PainelInteracoes
              leadId={lead.id}
              negocios={lead.negocios ?? []}
              currentUser={currentUser}
              initialOpenForm={initialAction === 'criarInteracao'}
            />
          )}

          {activeTab === 'tarefas' && (
            <PainelTarefas
              leadId={lead.id}
              currentUser={currentUser}
              initialOpenForm={initialAction === 'criarTarefa'}
            />
          )}
        </section>
      </div>

      {mudancaEtapaModal && (
        <ModalMudancaEtapaFunil
          tituloNegocio={lead.empresa || lead.nome}
          etapaOrigem={mudancaEtapaModal.etapaOrigem}
          etapaDestino={mudancaEtapaModal.etapaDestino}
          etapaOrigemOrdem={mudancaEtapaModal.etapaOrigemOrdem}
          etapaDestinoOrdem={mudancaEtapaModal.etapaDestinoOrdem}
          lead={lead}
          isLead={true}
          allowHistoryCorrection
          onClose={() => setMudancaEtapaModal(null)}
          onConfirm={handleConfirmMudancaEtapa}
        />
      )}

      {showPerdidaModal && (
        <ModalMarcarPerdida
          negocio={{
            leadId: lead.id,
            tipoCard: 'lead',
            titulo: lead.empresa || lead.nome,
          }}
          currentUser={currentUser}
          onClose={() => setShowPerdidaModal(false)}
          onSuccess={handlePerdidaSuccess}
        />
      )}

      {showCriarNegocio && (
        <ModalCriarNegocioProposta
          lead={{
            leadId: lead.id,
            lead: lead.nome,
            empresa: lead.empresa,
            usuarioId: lead.usuarioId,
          }}
          etapaDestino="Proposta"
          etapaFunilId={etapaPropostaId}
          users={users}
          currentUser={currentUser}
          onClose={() => setShowCriarNegocio(false)}
          onSuccess={async () => {
            setShowCriarNegocio(false)
            await loadLead()
          }}
        />
      )}

      {ganharNegocioModal && (
        <ModalGanharLead
          negocio={ganharNegocioModal}
          etapaDestinoNome={etapaPosVenda?.nome}
          etapaFunilId={etapaPosVenda?.id}
          currentUser={currentUser}
          onClose={() => setGanharNegocioModal(null)}
          onSuccess={async () => {
            setGanharNegocioModal(null)
            await loadLead()
          }}
        />
      )}
    </>
  )
}

export default LeadDetails
