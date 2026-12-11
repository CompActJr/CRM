import { useEffect, useMemo, useState } from 'react'
import { Save, X } from 'lucide-react'
import Field from '../components/common/Field'
import SearchableSelect from '../components/common/SearchableSelect'
import Header from '../components/layout/Header'
import ModalGanharLead from '../components/negocios/ModalGanharLead'
import ModalMudancaEtapaFunil from '../components/negocios/ModalMudancaEtapaFunil'
import { useSession } from '../context/SessionContext'
import { createInteracaoForNegocio } from '../services/interacoesService'
import { fetchEtapasFunil } from '../services/etapasService'
import { fetchLeads } from '../services/leadsService'
import {
  createNegocio,
  fetchNegocioById,
  updateNegocio,
} from '../services/negociosService'
import { fetchUsuariosOpcoes } from '../services/usuariosService'
import { formatValorFromAmount, maskValorInput, parseValorInputToAmount } from '../utils/currencyInput'
import { hasValidValorEstimado, isEtapaPerdida, isEtapaVendida } from '../utils/funilDrag'

const EmptyForm = {
  leadId: '',
  titulo: '',
  responsaveisIds: [],
  valorEstimado: '',
  possivelDataInicio: '',
  faixaInvestimento: '',
  etapaFunilId: '',
}

function NegocioForm({ setScreen, negocioId }) {
  const currentUser = useSession()
  const [form, setForm] = useState(EmptyForm)
  const [negocioDetalhe, setNegocioDetalhe] = useState(null)
  const [leads, setLeads] = useState([])
  const [usuarios, setUsuarios] = useState([])
  const [etapas, setEtapas] = useState([])
  const [etapaOriginalId, setEtapaOriginalId] = useState('')
  const [mudancaEtapaModal, setMudancaEtapaModal] = useState(null)
  const [ganharModal, setGanharModal] = useState(null)
  const [pendingPayload, setPendingPayload] = useState(null)
  const [loading, setLoading] = useState(Boolean(negocioId))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const isEditing = Boolean(negocioId)

  useEffect(() => {
    const loadFormData = async () => {
      setError('')
      try {
        const [leadsData, usuariosData, etapasData] = await Promise.all([
          fetchLeads(),
          fetchUsuariosOpcoes(),
          fetchEtapasFunil(),
        ])
        const etapasNegocios = etapasData.filter(
          (etapa) => etapa.ordem >= 4 && !isEtapaPerdida(etapa.nome)
        )
        setLeads(leadsData)
        setUsuarios(usuariosData)
        setEtapas(etapasNegocios)

        if (!negocioId) {
          const initialUserIds = currentUser?.id ? [Number(currentUser.id)] : []
          const etapaProposta = etapasNegocios.find((e) => e.ordem === 4) || etapasNegocios[0]
          setForm({
            ...EmptyForm,
            responsaveisIds: initialUserIds,
            etapaFunilId: etapaProposta ? String(etapaProposta.id) : '',
          })
          setLoading(false)
          return
        }

        const negocio = await fetchNegocioById(negocioId)
        setNegocioDetalhe(negocio)
        const etapaId = String(negocio.etapaFunilId ?? '')
        setEtapaOriginalId(etapaId)

        const initialResponsaveis =
          negocio.responsaveisIds && negocio.responsaveisIds.length > 0
            ? negocio.responsaveisIds.map(Number)
            : negocio.usuarioId
              ? [Number(negocio.usuarioId)]
              : []

        setForm({
          leadId: String(negocio.leadId ?? ''),
          titulo: negocio.titulo ?? '',
          responsaveisIds: initialResponsaveis,
          valorEstimado: formatValorFromAmount(negocio.valorEstimado),
          possivelDataInicio: negocio.possivelDataInicioIso ?? '',
          faixaInvestimento: negocio.faixaInvestimento ?? '',
          etapaFunilId: etapaId,
        })
      } catch (requestError) {
        setError(requestError.message)
      } finally {
        setLoading(false)
      }
    }
    loadFormData()
  }, [negocioId, currentUser])

  const handleChange = (event) => {
    const { name, value } = event.target
    setForm((current) => ({ ...current, [name]: value }))
  }

  const handleValorChange = (event) => {
    const masked = maskValorInput(event.target.value)
    setForm((current) => ({ ...current, valorEstimado: masked }))
  }

  const leadOptions = useMemo(() => {
    const elegiveis = isEditing
      ? leads
      : leads.filter((lead) => lead.status === 'Ativo' && (lead.etapaOrdem ?? 1) >= 3)

    return elegiveis.map((lead) => ({
      value: String(lead.id),
      label: lead.empresa || lead.nome,
      subtitle: lead.empresa ? `${lead.nome} · ${lead.etapa || ''}` : lead.email || '',
    }))
  }, [leads, isEditing])

  const usuarioOptions = useMemo(() => {
    return usuarios.map((usuario) => ({
      value: usuario.id,
      label: usuario.nome,
      subtitle: usuario.cargo || usuario.email || '',
    }))
  }, [usuarios])

  const getEtapaMeta = (etapaId) =>
    etapas.find((etapa) => String(etapa.id) === String(etapaId)) ?? null

  const salvarNegocio = async (payload) => {
    if (isEditing) {
      await updateNegocio(negocioId, payload)
    } else {
      await createNegocio(payload)
    }
    setScreen('negocios')
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    setError('')

    if (!form.leadId) {
      setError('Selecione um lead na etapa de Diagnóstico ou superior.')
      return
    }

    if (!form.responsaveisIds || form.responsaveisIds.length === 0) {
      setError('Selecione pelo menos um responsável.')
      return
    }

    const valorEstimado = parseValorInputToAmount(form.valorEstimado)
    if (!hasValidValorEstimado(valorEstimado)) {
      setError('Informe um valor estimado maior que zero.')
      return
    }

    const payload = {
      leadId: Number(form.leadId),
      titulo: form.titulo,
      responsaveisIds: form.responsaveisIds,
      usuarioId: form.responsaveisIds[0],
      etapaFunilId: Number(form.etapaFunilId),
      valorEstimado,
      possivelDataInicio: form.possivelDataInicio || null,
      faixaInvestimento: form.faixaInvestimento.trim() || null,
    }

    const etapaAlterada = isEditing && form.etapaFunilId !== etapaOriginalId

    if (etapaAlterada) {
      const origemMeta = getEtapaMeta(etapaOriginalId)
      const destinoMeta = getEtapaMeta(form.etapaFunilId)

      if (destinoMeta && (isEtapaVendida(destinoMeta.nome) || destinoMeta.ordem === 6)) {
        setGanharModal({
          negocio: {
            ...(negocioDetalhe ?? {}),
            id: Number(negocioId),
            titulo: form.titulo,
            etapa: origemMeta?.nome ?? negocioDetalhe?.etapa,
            valorEstimado,
          },
          etapaDestinoNome: destinoMeta.nome,
          etapaFunilId: destinoMeta.id,
        })
        return
      }

      setPendingPayload(payload)
      setMudancaEtapaModal({
        etapaOrigem: origemMeta?.nome ?? '',
        etapaDestino: destinoMeta?.nome ?? '',
        etapaOrigemOrdem: origemMeta?.ordem ?? null,
        etapaDestinoOrdem: destinoMeta?.ordem ?? null,
      })
      return
    }

    setSaving(true)
    try {
      await salvarNegocio(payload)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setSaving(false)
    }
  }

  const handleMudancaEtapaConfirm = async (interacao, registrarHistoricoEtapa, extraPayload = {}) => {
    if (!pendingPayload) return
    setSaving(true)
    setError('')
    try {
      await updateNegocio(negocioId, {
        ...pendingPayload,
        ...(extraPayload.comentariosNegociacao !== undefined
          ? { comentariosNegociacao: extraPayload.comentariosNegociacao }
          : {}),
        registrarHistoricoEtapa,
      })
      await createInteracaoForNegocio(negocioId, {
        ...interacao,
        usuarioId: currentUser?.id,
      })
      setMudancaEtapaModal(null)
      setPendingPayload(null)
      setScreen('negocios')
    } catch (requestError) {
      setError(requestError.message)
      throw requestError
    } finally {
      setSaving(false)
    }
  }

  const handleMudancaEtapaClose = () => {
    setMudancaEtapaModal(null)
    setPendingPayload(null)
  }

  if (loading) {
    return (
      <>
        <Header
          title={isEditing ? 'Editar Negócio' : 'Cadastro de Negócio'}
          subtitle="Carregando dados do formulário"
        />
        <p className="tableMessage">Carregando...</p>
      </>
    )
  }

  return (
    <>
      <Header
        title={isEditing ? 'Editar Negócio' : 'Cadastro de Negócio'}
        subtitle="Negócios são criados na etapa de Proposta para leads em Diagnóstico ou superior"
      />
      <section className="formPanel">
        <form onSubmit={handleSubmit}>
          <div className="formGrid">
            <SearchableSelect
              label="Empresa / Lead"
              placeholder={
                leadOptions.length === 0
                  ? 'Nenhum lead em Diagnóstico disponível'
                  : 'Selecione um lead'
              }
              searchPlaceholder="Buscar por empresa ou nome..."
              options={leadOptions}
              value={form.leadId}
              onChange={(nextLeadId) =>
                setForm((current) => ({ ...current, leadId: nextLeadId }))
              }
              disabled={isEditing}
              required
            />
            <Field
              label="Título do negócio *"
              name="titulo"
              placeholder="Ex: Negócio - Empresa Exemplo"
              value={form.titulo}
              onChange={handleChange}
              required
            />
            <SearchableSelect
              label="Responsáveis"
              placeholder="Selecione os responsáveis"
              searchPlaceholder="Buscar responsável por nome..."
              options={usuarioOptions}
              value={form.responsaveisIds}
              onChange={(nextResponsaveis) =>
                setForm((current) => ({ ...current, responsaveisIds: nextResponsaveis }))
              }
              multiple
              required
            />
            <SearchableSelect
              label="Etapa do funil"
              placeholder="Selecione uma etapa"
              searchPlaceholder="Buscar etapa..."
              options={etapas.map((etapa) => ({
                value: String(etapa.id),
                label: etapa.nome,
              }))}
              value={form.etapaFunilId}
              onChange={(nextEtapaId) =>
                setForm((current) => ({ ...current, etapaFunilId: nextEtapaId }))
              }
              required
            />
            <label className="inputGroup">
              <span>Valor estimado *</span>
              <input
                type="text"
                inputMode="numeric"
                name="valorEstimado"
                placeholder="R$ 0,00"
                value={form.valorEstimado}
                onChange={handleValorChange}
                required
              />
            </label>
            <Field
              label="Possível data de início"
              name="possivelDataInicio"
              type="date"
              value={form.possivelDataInicio}
              onChange={handleChange}
            />
            <Field
              label="Faixa de investimento"
              name="faixaInvestimento"
              placeholder="Ex: R$ 5.000 a R$ 10.000"
              value={form.faixaInvestimento}
              onChange={handleChange}
            />
          </div>
          {error && <p className="formError">{error}</p>}
          <div className="formActions">
            <button type="button" className="secondaryBtn" onClick={() => setScreen('negocios')}>
              <X size={18} />
              Cancelar
            </button>
            <button type="submit" className="primaryBtn" disabled={saving}>
              <Save size={18} />
              {saving ? 'Salvando...' : 'Salvar Negócio'}
            </button>
          </div>
        </form>
      </section>
      {mudancaEtapaModal && (
        <ModalMudancaEtapaFunil
          tituloNegocio={form.titulo}
          etapaOrigem={mudancaEtapaModal.etapaOrigem}
          etapaDestino={mudancaEtapaModal.etapaDestino}
          etapaOrigemOrdem={mudancaEtapaModal.etapaOrigemOrdem}
          etapaDestinoOrdem={mudancaEtapaModal.etapaDestinoOrdem}
          allowHistoryCorrection
          onClose={handleMudancaEtapaClose}
          onConfirm={handleMudancaEtapaConfirm}
        />
      )}
      {ganharModal && (
        <ModalGanharLead
          negocio={ganharModal.negocio}
          etapaDestinoNome={ganharModal.etapaDestinoNome}
          etapaFunilId={ganharModal.etapaFunilId}
          currentUser={currentUser}
          onClose={() => setGanharModal(null)}
          onSuccess={() => {
            setGanharModal(null)
            setScreen('negocios')
          }}
        />
      )}
    </>
  )
}

export default NegocioForm
