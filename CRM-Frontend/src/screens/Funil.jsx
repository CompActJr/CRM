import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  pointerWithin,
  rectIntersection,
  useDroppable,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import { ArrowUp, ArrowDown, Maximize2, Minimize2, Plus, XCircle } from 'lucide-react'
import Header from '../components/layout/Header'
import FiltroResponsavel from '../components/filtros/FiltroResponsavel'
import FunilColuna from '../components/funil/FunilColuna'
import ModalMudancaEtapaFunil from '../components/negocios/ModalMudancaEtapaFunil'
import ModalCriarNegocioProposta from '../components/negocios/ModalCriarNegocioProposta'
import ModalGanharLead from '../components/negocios/ModalGanharLead'
import ModalMarcarPerdida from '../components/negocios/ModalMarcarPerdida'
import { fetchEtapasFunil } from '../services/etapasService'
import { fetchNegociosFunil, updateNegocio } from '../services/negociosService'
import { fetchLeads, mudarEtapaLead } from '../services/leadsService'
import { createInteracaoForNegocio } from '../services/interacoesService'
import {
  FUNIL_ZONA_PERDIDO_ID,
  buildUpdatePayload,
  findEtapaOrigem,
  resolveEtapaDestino,
  getFunilCardDisplayTitle,
  getTemperaturaInfo,
  hasValidValorEstimado,
  isEtapaPerdida,
  isEtapaProposta,
  isEtapaVendida,
  isTituloGenerico,
} from '../utils/funilDrag'
import SearchableSelect, { buildUniqueSelectOptions } from '../components/common/SearchableSelect'
import { fetchNichos } from '../services/nichosService'
import { fetchUsuariosOpcoes } from '../services/usuariosService'

const etapasSemTempoMedio = new Set(['Fechado', 'Pós Venda', 'Pos Venda', 'Pós-Venda', 'Ganho', 'Vendido'])

function FunilOverlayCard({ negocio, isMinimized = false }) {
  const isLead = negocio?.tipoCard === 'lead'
  const isVendido = isEtapaVendida(negocio?.etapa)
  const temperatura = getTemperaturaInfo(negocio?.diasNaEtapa)
  const displayTitle = getFunilCardDisplayTitle(negocio)

  if (isMinimized) {
    return (
      <div className="opCard opCardOverlay opCardMinimized">
        <div className="opCardMiniRow">
          <div className="opCardMiniContent">
            {!isVendido && negocio?.diasNaEtapa !== undefined && (
              <span className={`opCardTempDot ${temperatura.key}`} />
            )}
            <div className="opCardMiniText">
              <strong className="opCardMiniTitle">{displayTitle}</strong>
              {(negocio?.valor || isLead) && (
                <span className="opCardMiniMeta">{isLead ? 'Lead' : negocio.valor}</span>
              )}
            </div>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="opCard opCardOverlay">
      {/* Etiqueta de Tempo na Etapa */}
      {!isVendido && negocio?.diasNaEtapa !== undefined && (
        <div
          className={`stageTimeTag ${temperatura.key}`}
          style={{ marginBottom: '8px' }}
        >
          {temperatura.label}
        </div>
      )}

      {isLead && (
        <div className="funilCardBadgesRow">
          <span className="tag admin" style={{ fontSize: '11px', padding: '2px 8px' }}>
            Lead
          </span>
          {negocio.semRetornoContato && (
            <span className="tag task" style={{ fontSize: '11px', padding: '2px 8px' }}>
              Sem retorno
            </span>
          )}
        </div>
      )}

      {/* Informações do Negócio ou Lead */}
      <h3>{getFunilCardDisplayTitle(negocio)}</h3>
      {negocio.empresa && negocio.lead && negocio.empresa !== negocio.lead && (
        <p>{negocio.lead}</p>
      )}
      {!isLead &&
        negocio.titulo &&
        !isTituloGenerico(negocio.titulo) &&
        negocio.titulo !== negocio.empresa &&
        negocio.titulo !== negocio.lead &&
        negocio.titulo !== `Negócio - ${negocio.empresa}` && (
          <p>{negocio.titulo}</p>
      )}

      {/* Meta */}
      <div className="cardMeta">
        <span>{negocio.responsavel}</span>
      </div>

      {/* Valor */}
      {negocio.valor && <strong>{negocio.valor}</strong>}
    </div>
  );
}

function FunilZonaPerdido({ activeCard, isBlocked = false }) {
  const { setNodeRef, isOver } = useDroppable({
    id: FUNIL_ZONA_PERDIDO_ID,
    data: { zonaPerdido: true },
  })

  const isDragging = Boolean(activeCard)
  const isLead = activeCard?.tipoCard === 'lead'

  let title = 'Marcar como perdido'
  let subtitle = 'Arraste um card ou lead até aqui'

  if (isDragging) {
    if (isBlocked) {
      title = 'Ação indisponível'
      subtitle = 'Pós Venda não pode ser perdido'
    } else if (isLead) {
      title = 'Desqualificar lead'
      subtitle = isOver ? 'Solte para selecionar o motivo' : 'Solte aqui para desqualificar'
    } else {
      title = 'Marcar como perdido'
      subtitle = isOver ? 'Solte para selecionar o motivo' : 'Solte aqui para marcar perda'
    }
  }

  const stateClass = [
    'funilLostZone',
    isDragging ? 'isDragging' : '',
    isOver && !isBlocked ? 'isOver' : '',
    isDragging && isBlocked ? 'isBlocked' : '',
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <div
      ref={setNodeRef}
      className={stateClass}
      aria-label="Área para marcar card ou lead como perdido"
    >
      <div className="funilLostZoneIcon" aria-hidden="true">
        <XCircle size={20} />
      </div>
      <div className="funilLostZoneText">
        <strong>{title}</strong>
        <span>{subtitle}</span>
      </div>
    </div>
  )
}

function Funil({
  onNewNegocio,
  onViewNegocio,
  onEditNegocio,
  onViewLead,
  onEditLead,
  currentUser,
}) {
  const [funil, setFunil] = useState({})
  const [tempoMedioPorEtapa, setTempoMedioPorEtapa] = useState({})
  const [etapas, setEtapas] = useState([])
  const [filters, setFilters] = useState({
    nome: '',
    cnpj: '',
    empresa: '',
    nicho: '',
    semRetorno: false,
    temperatura: '',
    usuarioId: ''
  })
  const appliedFiltersRef = useRef({})
  const [isAdvancedFiltersOpen, setIsAdvancedFiltersOpen] = useState(false)
  const [isCardsMinimized, setIsCardsMinimized] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [activeCard, setActiveCard] = useState(null)
  const [mudancaEtapaModal, setMudancaEtapaModal] = useState(null)
  const [criarNegocioModal, setCriarNegocioModal] = useState(null)
  const [ganharModal, setGanharModal] = useState(null)
  const [perdaModal, setPerdaModal] = useState(null)
  const [users, setUsers] = useState([])
  const [nichos, setNichos] = useState([])
  const [leadOptionsSource, setLeadOptionsSource] = useState([])

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(KeyboardSensor)
  )

  const loadFunil = useCallback(async ({ silent = false, filtersOverride } = {}) => {
    if (!silent) setLoading(true)
    setError('')
    try {
      const activeFilters = filtersOverride ?? appliedFiltersRef.current
      const [funilResponse, etapasData] = await Promise.all([
        fetchNegociosFunil(activeFilters),
        fetchEtapasFunil(),
      ])
      setFunil(funilResponse.funil ?? funilResponse)
      setTempoMedioPorEtapa(funilResponse.tempoMedioPorEtapa ?? {})
      setEtapas(etapasData.filter((etapa) => !isEtapaPerdida(etapa.nome)))
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      if (!silent) setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadFunil()
  }, [loadFunil])

  useEffect(() => {
    fetchUsuariosOpcoes().then(setUsers).catch(() => {})
    fetchNichos().then(setNichos).catch(() => {})
    fetchLeads().then(setLeadOptionsSource).catch(() => {})
  }, [])

  const nomeOptions = useMemo(
    () => buildUniqueSelectOptions(leadOptionsSource, 'nome'),
    [leadOptionsSource]
  )

  const empresaOptions = useMemo(
    () => buildUniqueSelectOptions(leadOptionsSource, 'empresa'),
    [leadOptionsSource]
  )

  const etapasAtivas = useMemo(() => {
    const ordenadas = etapas.map((etapa) => etapa.nome)
    const extras = Object.keys(funil).filter((nome) => !ordenadas.includes(nome))
    return [...ordenadas, ...extras]
  }, [etapas, funil])

  const etapaIdPorNome = useMemo(() => {
    const map = {}
    for (const etapa of etapas) {
      map[etapa.nome] = etapa.id
    }
    return map
  }, [etapas])

  const etapaOrdemPorNome = useMemo(() => {
    const map = {}
    for (const etapa of etapas) {
      map[etapa.nome] = etapa.ordem
    }
    return map
  }, [etapas])

  const bottleneckDays = useMemo(() => {
    return Math.max(
      ...etapasAtivas
        .filter((etapa) => !etapasSemTempoMedio.has(etapa))
        .map((etapa) => tempoMedioPorEtapa[etapa] ?? 0),
      0
    )
  }, [etapasAtivas, tempoMedioPorEtapa])

  const findNegocio = useCallback(
    (negocioId) => {
      for (const etapa of etapasAtivas) {
        const item = (funil[etapa] ?? []).find((o) => String(o.id) === String(negocioId))
        if (item) return item
      }
      return null
    },
    [funil, etapasAtivas]
  )

  const aplicarMudancaEtapa = useCallback(
    async (negocio, etapaOrigem, etapaDestino) => {
      const etapaFunilId = etapaIdPorNome[etapaDestino]
      if (!etapaFunilId) {
        setError('Etapa de destino não encontrada')
        return
      }

      setMudancaEtapaModal({
        negocio,
        etapaOrigem,
        etapaDestino,
        etapaOrigemOrdem: etapaOrdemPorNome[etapaOrigem] ?? null,
        etapaDestinoOrdem: etapaOrdemPorNome[etapaDestino] ?? null,
        etapaFunilId,
      })
    },
    [etapaIdPorNome]
  )

  const handleMudancaEtapaSuccess = async () => {
    setMudancaEtapaModal(null)
    await loadFunil({ silent: true })
  }

  const handleDragStart = (event) => {
    const negocio = event.active.data.current?.negocio ?? findNegocio(event.active.id)
    setActiveCard(negocio ?? null)
  }

  const handleDragCancel = () => {
    setActiveCard(null)
  }

  const collisionDetectionStrategy = useCallback((args) => {
    const lostContainers = args.droppableContainers.filter(
      (container) => container.id === FUNIL_ZONA_PERDIDO_ID
    )
    if (lostContainers.length > 0) {
      const lostCollisions = args.pointerCoordinates
        ? pointerWithin({ ...args, droppableContainers: lostContainers })
        : rectIntersection({ ...args, droppableContainers: lostContainers })
      if (lostCollisions.length > 0) {
        return lostCollisions
      }
    }

    const stageContainers = args.droppableContainers.filter(
      (container) => container.id !== FUNIL_ZONA_PERDIDO_ID
    )
    return closestCenter({ ...args, droppableContainers: stageContainers })
  }, [])

  const activeEtapaOrigem = useMemo(
    () => (activeCard ? findEtapaOrigem(activeCard.id, funil, etapasAtivas) : null),
    [activeCard, funil, etapasAtivas]
  )

  const isActiveCardPerdaBloqueada = Boolean(
    activeCard &&
      (isEtapaVendida(activeEtapaOrigem || activeCard.etapa) ||
        etapaOrdemPorNome[activeEtapaOrigem] === 6)
  )

  const podeMudarEtapa = (card, etapaOrigem, etapaDestino) => {
    const ordemOrigem = etapaOrdemPorNome[etapaOrigem]
    const ordemDestino = etapaOrdemPorNome[etapaDestino]
    if (!etapaDestino || !etapaOrigem) return false
    if (etapaDestino === etapaOrigem) return false
    // Negócios só podem existir a partir da fase de Proposta (ordem >= 4)
    if (card?.tipoCard === 'negocio' && ordemDestino < 4) {
      return false
    }

    // Retorno permitido de Entrada de Contato (2) para Mapeamento (1) mediante motivo
    if (card?.tipoCard === 'lead' && ordemOrigem === 2 && ordemDestino === 1) {
      return true
    }

    // Conversão antecipada: de Proposta (4) direto para Pós Venda / Fechado (6)
    if (
      card?.tipoCard === 'negocio' &&
      isEtapaProposta(etapaOrigem, ordemOrigem) &&
      (isEtapaVendida(etapaDestino) || ordemDestino === 6)
    ) {
      return true
    }

    if (ordemDestino === ordemOrigem + 1) return true
    return false
  }

  const handleDragEnd = async (event) => {
    setActiveCard(null)
    const { active, over } = event
    if (!over || mudancaEtapaModal || criarNegocioModal || ganharModal || perdaModal) return

    const etapaOrigem = findEtapaOrigem(active.id, funil, etapasAtivas)
    const card = active.data.current?.negocio ?? findNegocio(active.id)
    if (!card) return

    const ordemOrigem = etapaOrdemPorNome[etapaOrigem]

    if (over.id === FUNIL_ZONA_PERDIDO_ID) {
      if (isEtapaVendida(etapaOrigem || card.etapa) || ordemOrigem === 6) {
        setError(
          card.tipoCard === 'lead'
            ? 'Leads na etapa de Pós Venda / Fechado não podem ser desqualificados.'
            : 'Negócios na etapa de Pós Venda / Fechado não podem ser marcados como perdidos.'
        )
        return
      }
      setError('')
      setPerdaModal(card)
      return
    }

    const etapaDestino = resolveEtapaDestino(over.id, funil, etapasAtivas)
    const ordemDestino = etapaOrdemPorNome[etapaDestino]

    if (!podeMudarEtapa(card, etapaOrigem, etapaDestino)) {
      if (card.tipoCard === 'negocio' && ordemDestino < 4) {
        setError('Negócios só podem existir a partir da fase de Proposta.')
      } else if (ordemDestino !== undefined && ordemOrigem !== undefined && ordemDestino < ordemOrigem) {
        setError('Não é possível retroceder etapas arrastando. Para voltar de etapa, utilize a edição.')
      }
      return
    }

    setError('')

    // Se o card for um LEAD:
    if (card.tipoCard === 'lead') {
      // Se for arrastado para Proposta (ou além):
      if (ordemDestino >= 4) {
        setCriarNegocioModal({
          lead: card,
          etapaDestino,
          etapaFunilId: etapaIdPorNome[etapaDestino],
        })
        return
      }

      // Mudança normal entre etapas preliminares (< 4): abre o modal de anotações
      await aplicarMudancaEtapa(card, etapaOrigem, etapaDestino)
      return
    }

    // Se o card for um NEGÓCIO indo para Pós Venda (de Proposta ou Negociação):
    if (
      (isEtapaProposta(etapaOrigem, ordemOrigem) || ordemOrigem === 5) &&
      (isEtapaVendida(etapaDestino) || ordemDestino === 6)
    ) {
      setGanharModal({
        negocio: card,
        etapaDestino,
        etapaFunilId: etapaIdPorNome[etapaDestino],
      })
      return
    }

    if (!hasValidValorEstimado(card.valorEstimado)) {
      setError(
        'Preencha o valor estimado do negócio antes de avançar de etapa.'
      )
      return
    }

    await aplicarMudancaEtapa(card, etapaOrigem, etapaDestino)
  }

  const applyFilters = async () => {
    const nextFilters = {
      ...filters,
      usuarioId: filters.usuarioId || undefined,
    }
    appliedFiltersRef.current = nextFilters
    await loadFunil({ filtersOverride: nextFilters })
  }

  return (
    <>
      <Header title="Funil de Vendas" subtitle="Arraste os negócios entre as etapas" />
      <div className="toolbar">
        <button onClick={() => setIsAdvancedFiltersOpen((value) => !value)} className="secondaryBtn">
          {!isAdvancedFiltersOpen ? <ArrowDown size={18} /> : <ArrowUp size={18} /> }
          Filtros avançados
        </button>
        <button
          type="button"
          onClick={() => setIsCardsMinimized((value) => !value)}
          className="secondaryBtn"
          aria-pressed={isCardsMinimized}
        >
          {isCardsMinimized ? <Maximize2 size={18} /> : <Minimize2 size={18} />}
          {isCardsMinimized ? 'Expandir cards' : 'Minimizar cards'}
        </button>
        <button type="button" className="primaryBtn" onClick={onNewNegocio}>
          <Plus size={18} />
          Novo Negócio
        </button>
      </div>
      {isAdvancedFiltersOpen && (
      <section className="filtersPanel">
        <div className="formGrid">
          <SearchableSelect
            label="Nome"
            placeholder="Todos os leads"
            searchPlaceholder="Buscar por nome..."
            options={nomeOptions}
            value={filters.nome}
            onChange={(value) =>
              setFilters({
                ...filters,
                nome: value,
              })
            }
          />
          <label className="inputGroup">
            <span>CNPJ</span>
            <input
                value={filters.cnpj}
                onChange={(event) =>
                    setFilters({
                      ...filters,
                      cnpj: event.target.value,
                    })
                }
            />
          </label>
          <SearchableSelect
            label="Empresa"
            placeholder="Todas as empresas"
            searchPlaceholder="Buscar empresa..."
            options={empresaOptions}
            value={filters.empresa}
            onChange={(value) =>
              setFilters({
                ...filters,
                empresa: value,
              })
            }
          />
          <SearchableSelect
            label="Temperatura"
            options={[
              { value: 'Quente', label: 'Quente' },
              { value: 'Morno', label: 'Morno' },
              { value: 'Frio', label: 'Frio' },
            ]}
            value={filters.temperatura}
            onChange={(value) =>
              setFilters({
                ...filters,
                temperatura: value,
              })
            }
            placeholder="Selecione a temperatura"
          />
          <SearchableSelect
            label="Responsável"
            options={users.map((user) => ({ value: user.id.toString(), label: user.nome }))}
            value={filters.usuarioId}
            onChange={(value) =>
              setFilters({
                ...filters,
                usuarioId: value,
              })
            }
            placeholder="Selecione o responsável"
          />
          <SearchableSelect
            label="Nicho"
            options={nichos.map((item) => ({
              value: item.nome,
              label: item.nome,
              searchText: `${item.nome} ${(item.sinonimos ?? []).join(' ')}`,
            }))}
            value={filters.nicho}
            onChange={(value) =>
              setFilters({
                ...filters,
                nicho: value,
              })
            }
            placeholder="Todos os nichos"
          />
          <label className="checkboxLine fullLine">
            <input
              type="checkbox"
              checked={filters.semRetorno}
              onChange={(event) =>
                setFilters({
                  ...filters,
                  semRetorno: event.target.checked,
                })
              }
            />
            <span>Somente leads com tag &ldquo;Sem retorno&rdquo; (disponível para prospecção)</span>
          </label>
          <button onClick={applyFilters} className="primaryBtn fullLine">
            Filtrar
          </button>
        </div>
      </section>
      )}
      {error && <p className="formError">{error}</p>}
      {loading ? (
        <p className="tableMessage">Carregando funil...</p>
      ) : (
        <DndContext
          sensors={sensors}
          collisionDetection={collisionDetectionStrategy}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
          onDragCancel={handleDragCancel}
        >
          <div className="kanbanBoard">
            <section className="kanban">
              {etapasAtivas.map((etapa) => {
                const diasMedios = tempoMedioPorEtapa[etapa] ?? null
                const isBottleneck =
                  !etapasSemTempoMedio.has(etapa) &&
                  diasMedios !== null &&
                  diasMedios === bottleneckDays &&
                  bottleneckDays > 0

                return (
                  <FunilColuna
                    key={etapa}
                    etapa={etapa}
                    negocios={funil[etapa] ?? []}
                    isBottleneck={isBottleneck}
                    diasMedios={diasMedios}
                    showTempoMedio={!etapasSemTempoMedio.has(etapa)}
                    isMinimized={isCardsMinimized}
                    onViewNegocio={onViewNegocio}
                    onEditNegocio={onEditNegocio}
                    onViewLead={onViewLead}
                    onEditLead={onEditLead}
                  />
                )
              })}
            </section>
          </div>
          <FunilZonaPerdido activeCard={activeCard} isBlocked={isActiveCardPerdaBloqueada} />
          <DragOverlay dropAnimation={null}>
            {activeCard ? <FunilOverlayCard negocio={activeCard} isMinimized={isCardsMinimized} /> : null}
          </DragOverlay>
        </DndContext>
      )}
      {perdaModal && (
        <ModalMarcarPerdida
          negocio={perdaModal}
          currentUser={currentUser}
          onClose={() => setPerdaModal(null)}
          onSuccess={async () => {
            setPerdaModal(null)
            await loadFunil({ silent: true })
          }}
        />
      )}
      {criarNegocioModal && (
        <ModalCriarNegocioProposta
          lead={criarNegocioModal.lead}
          etapaDestino={criarNegocioModal.etapaDestino}
          etapaFunilId={criarNegocioModal.etapaFunilId}
          users={users}
          currentUser={currentUser}
          onClose={() => setCriarNegocioModal(null)}
          onSuccess={async () => {
            setCriarNegocioModal(null)
            await loadFunil({ silent: true })
          }}
        />
      )}
      {ganharModal && (
        <ModalGanharLead
          negocio={ganharModal.negocio}
          etapaDestinoNome={ganharModal.etapaDestino}
          etapaFunilId={ganharModal.etapaFunilId}
          currentUser={currentUser}
          onClose={() => setGanharModal(null)}
          onSuccess={async () => {
            setGanharModal(null)
            await loadFunil({ silent: true })
          }}
        />
      )}
      {mudancaEtapaModal && (
        <ModalMudancaEtapaFunil
          tituloNegocio={mudancaEtapaModal.negocio.titulo}
          etapaOrigem={mudancaEtapaModal.etapaOrigem}
          etapaDestino={mudancaEtapaModal.etapaDestino}
          etapaOrigemOrdem={mudancaEtapaModal.etapaOrigemOrdem}
          etapaDestinoOrdem={mudancaEtapaModal.etapaDestinoOrdem}
          lead={mudancaEtapaModal.negocio.tipoCard === 'lead' ? mudancaEtapaModal.negocio : null}
          isLead={mudancaEtapaModal.negocio.tipoCard === 'lead'}
          onClose={() => setMudancaEtapaModal(null)}
          onConfirm={async (interacao, registrarHistoricoEtapa, extraPayload = {}) => {
            const { negocio, etapaFunilId } = mudancaEtapaModal
            if (negocio.tipoCard === 'lead') {
              await mudarEtapaLead(negocio.leadId, {
                etapaFunilId,
                registrarHistoricoEtapa,
                ...extraPayload,
                interacao,
              })
            } else {
              await updateNegocio(
                negocio.id,
                {
                  ...buildUpdatePayload(negocio, etapaFunilId),
                  ...(extraPayload.comentariosNegociacao !== undefined
                    ? { comentariosNegociacao: extraPayload.comentariosNegociacao }
                    : {}),
                  registrarHistoricoEtapa,
                }
              )
              await createInteracaoForNegocio(negocio.id, {
                ...interacao,
                usuarioId: currentUser?.id,
              })
            }
            await handleMudancaEtapaSuccess()
          }}
        />
      )}
    </>
  )
}

export default Funil
