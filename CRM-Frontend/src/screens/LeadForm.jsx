import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  CheckSquare,
  DollarSign,
  Eye,
  MapPin,
  MessageSquare,
  Plus,
  Save,
  Settings2,
  Trash2,
  X,
} from 'lucide-react'
import Field from '../components/common/Field'
import SearchableSelect from '../components/common/SearchableSelect'
import ModalGerenciarNichos from '../components/leads/ModalGerenciarNichos'
import Header from '../components/layout/Header'
import {
  CANAL_CONTATO_TIPOS,
  LINK_TIPOS,
  ORIGENS_MAPEAMENTO,
} from '../constants/leadOptions'
import { useSession } from '../context/SessionContext'
import { createLead, fetchLeadById, updateLead } from '../services/leadsService'
import { fetchLocalidades, parseGoogleMapsLocation } from '../services/localidadesService'
import { fetchNichos } from '../services/nichosService'
import { fetchUsuariosOpcoes } from '../services/usuariosService'
import { isAdministrador } from '../utils/userAccess'

const createEmptyCanal = (principal = false) => ({
  tipo: 'WhatsApp',
  valor: '',
  principal,
})

const createEmptyContato = (principal = false) => ({
  id: null,
  nome: '',
  cargo: '',
  email: '',
  principal,
  canais: [createEmptyCanal(true)],
})

const createEmptyLink = () => ({
  tipo: 'Site',
  valor: '',
  descricao: '',
})

const EmptyForm = {
  cnpj: '',
  empresa: '',
  cidade: '',
  estado: '',
  origemMapeamento: '',
  nichoId: '',
  nicho: '',
  googleMapsUrl: '',
  anosMercado: '',
  avaliacaoGoogleNota: '',
  avaliacaoGoogleDestaque: '',
  horarioFuncionamento: '',
  horarioNaoEncontrado: false,
  observacoes: '',
  status: 'Ativo',
  dataCadastro: '',
  responsaveisIds: [],
  etapaFunilId: '',
  etapa: '',
  etapaOrdem: 1,
  contatos: [createEmptyContato(true)],
  links: [],
}

const toInputDate = (brDate) => {
  if (!brDate) return ''
  const [day, month, year] = brDate.split('/')
  return `${year}-${month}-${day}`
}

const buildCidadeEstadoKey = (cidade, estado) =>
  cidade && estado ? `${cidade}|${estado}` : ''

const LEGACY_NICHO_VALUE = '__LEGACY_NICHO__'

function LeadForm({ setScreen, leadId, onViewLead }) {
  const currentUser = useSession()
  const isAdmin = isAdministrador(currentUser)
  const [form, setForm] = useState(EmptyForm)
  const [usuarios, setUsuarios] = useState([])
  const [nichos, setNichos] = useState([])
  const [savedNicho, setSavedNicho] = useState({ id: '', nome: '' })
  const [municipios, setMunicipios] = useState([])
  const [showGerenciarNichos, setShowGerenciarNichos] = useState(false)
  const [parsingMaps, setParsingMaps] = useState(false)
  const [mapsHint, setMapsHint] = useState('')
  const [loading, setLoading] = useState(Boolean(leadId))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const isEditing = Boolean(leadId)

  const handleNichosUpdated = useCallback(async (allNichos) => {
    try {
      const catalog = Array.isArray(allNichos) ? allNichos : await fetchNichos()
      const active = catalog.filter((item) => item.ativo)
      setNichos(active)
      setForm((current) => {
        if (!current.nichoId && !current.nicho) return current
        if (current.nichoId) {
          const activeMatch = active.find((item) => String(item.id) === String(current.nichoId))
          if (activeMatch) {
            return { ...current, nicho: activeMatch.nome }
          }
          const existsInCatalog = catalog.some((item) => String(item.id) === String(current.nichoId))
          if (isEditing && String(current.nichoId) === savedNicho.id) {
            return existsInCatalog
              ? current
              : { ...current, nichoId: '', nicho: savedNicho.nome || current.nicho }
          }
          return { ...current, nichoId: '', nicho: '' }
        }
        const exactMatch = active.find(
          (item) => item.nome.trim().toLowerCase() === current.nicho.trim().toLowerCase()
        )
        if (exactMatch) {
          return { ...current, nichoId: String(exactMatch.id), nicho: exactMatch.nome }
        }
        return current
      })
    } catch {
      setNichos([])
    }
  }, [isEditing, savedNicho])

  const handleNavigateToView = (tab = 'negocios', action = null) => {
    if (onViewLead && leadId) {
      onViewLead(leadId, tab, action)
    } else if (setScreen) {
      setScreen('leadDetails')
    }
  }

  useEffect(() => {
    const loadFormData = async () => {
      setError('')
      try {
        const [usuariosData, nichosData, localidadesData] = await Promise.all([
          fetchUsuariosOpcoes(),
          fetchNichos(true),
          fetchLocalidades(),
        ])
        setUsuarios(usuariosData)
        setNichos(nichosData)
        setMunicipios(localidadesData.municipios ?? [])

        if (!leadId) {
          const initialUserIds = currentUser?.id ? [Number(currentUser.id)] : []
          setSavedNicho({ id: '', nome: '' })
          setForm({
            ...EmptyForm,
            dataCadastro: new Date().toISOString().slice(0, 10),
            responsaveisIds: initialUserIds,
            contatos: [createEmptyContato(true)],
          })
          setLoading(false)
          return
        }

        const lead = await fetchLeadById(leadId)
        setSavedNicho({
          id: lead.nichoId ? String(lead.nichoId) : '',
          nome: lead.nicho ?? '',
        })
        const initialResponsaveis =
          lead.responsaveisIds && lead.responsaveisIds.length > 0
            ? lead.responsaveisIds.map(Number)
            : lead.usuarioId
              ? [Number(lead.usuarioId)]
              : []

        const contatosMapeados =
          lead.contatos && lead.contatos.length > 0
            ? lead.contatos.map((contato, idx) => ({
                id: contato.id ?? null,
                nome: contato.nome ?? '',
                cargo: contato.cargo ?? '',
                email: contato.email ?? '',
                principal: Boolean(contato.principal) || idx === 0,
                canais:
                  contato.canais && contato.canais.length > 0
                    ? contato.canais.map((canal, cIdx) => ({
                        tipo: canal.tipo ?? 'WhatsApp',
                        valor: canal.valor ?? '',
                        principal: Boolean(canal.principal) || cIdx === 0,
                      }))
                    : [createEmptyCanal(true)],
              }))
            : [
                {
                  id: null,
                  nome: lead.nome ?? '',
                  cargo: '',
                  email: lead.email ?? '',
                  principal: true,
                  canais: [
                    {
                      tipo: 'WhatsApp',
                      valor: lead.telefone ?? '',
                      principal: true,
                    },
                  ],
                },
              ]

        setForm({
          cnpj: lead.cnpj ?? '',
          empresa: lead.empresa ?? '',
          cidade: lead.cidade ?? '',
          estado: lead.estado ?? '',
          origemMapeamento: lead.origemMapeamento ?? '',
          nichoId: lead.nichoId ? String(lead.nichoId) : '',
          nicho: lead.nicho ?? '',
          googleMapsUrl: lead.googleMapsUrl ?? '',
          anosMercado:
            lead.anosMercado !== null && lead.anosMercado !== undefined
              ? String(lead.anosMercado)
              : '',
          avaliacaoGoogleNota:
            lead.avaliacaoGoogleNota !== null && lead.avaliacaoGoogleNota !== undefined
              ? String(lead.avaliacaoGoogleNota)
              : '',
          avaliacaoGoogleDestaque: lead.avaliacaoGoogleDestaque ?? '',
          horarioFuncionamento: lead.horarioFuncionamento ?? '',
          horarioNaoEncontrado: Boolean(lead.horarioNaoEncontrado),
          observacoes: lead.observacoes ?? '',
          status: lead.status ?? 'Ativo',
          dataCadastro: toInputDate(lead.dataCadastro),
          responsaveisIds: initialResponsaveis,
          etapaFunilId: String(lead.etapaFunilId ?? ''),
          etapa: lead.etapa ?? 'Mapeamento',
          etapaOrdem: lead.etapaOrdem ?? 1,
          contatos: contatosMapeados,
          links: (lead.links ?? []).map((link) => ({
            tipo: link.tipo ?? 'Site',
            valor: link.valor ?? '',
            descricao: link.descricao ?? '',
          })),
        })
      } catch (requestError) {
        setError(requestError.message)
      } finally {
        setLoading(false)
      }
    }
    loadFormData()
  }, [leadId, currentUser])

  const handleChange = (event) => {
    const { name, value, type, checked } = event.target
    setForm((current) => ({
      ...current,
      [name]: type === 'checkbox' ? checked : value,
    }))
  }

  const handleCnpjChange = (event) => {
    const digits = event.target.value.replace(/\D/g, '').slice(0, 14)
    const formatted = digits
      .replace(/(\d{2})(\d)/, '$1.$2')
      .replace(/(\d{2})\.(\d{3})(\d)/, '$1.$2.$3')
      .replace(/(\.\d{3})(\d)/, '$1/$2')
      .replace(/(\d{4})(\d)/, '$1-$2')
    setForm((current) => ({ ...current, cnpj: formatted }))
  }

  const handleExtractFromMaps = async ({ silent = false } = {}) => {
    if (!form.googleMapsUrl?.trim() && !form.empresa?.trim()) return
    setParsingMaps(true)
    if (!silent) setMapsHint('')
    try {
      const parsed = await parseGoogleMapsLocation({
        url: form.googleMapsUrl,
        nomeEmpresa: form.empresa,
      })
      setForm((current) => ({
        ...current,
        empresa: current.empresa.trim() ? current.empresa : parsed.nomeEmpresa || current.empresa,
        cidade: parsed.cidade || current.cidade,
        estado: parsed.estado || current.estado,
      }))
      if (parsed.cidade && parsed.estado) {
        setMapsHint(`Localidade detectada automaticamente: ${parsed.cidade} - ${parsed.estado}`)
      } else if (!silent) {
        setMapsHint('Não foi possível extrair cidade/estado deste link. Selecione manualmente abaixo.')
      }
    } catch {
      if (!silent) {
        setMapsHint('Não foi possível ler o link automaticamente. Selecione cidade e estado abaixo.')
      }
    } finally {
      setParsingMaps(false)
    }
  }

  const updateContatoField = (index, field, value) => {
    setForm((current) => {
      const next = [...current.contatos]
      next[index] = { ...next[index], [field]: value }
      return { ...current, contatos: next }
    })
  }

  const addContato = () => {
    setForm((current) => ({
      ...current,
      contatos: [...current.contatos, createEmptyContato(false)],
    }))
  }

  const removeContato = (index) => {
    setForm((current) => {
      if (current.contatos.length <= 1) return current
      const next = current.contatos.filter((_, i) => i !== index)
      if (!next.some((c) => c.principal) && next[0]) {
        next[0] = { ...next[0], principal: true }
      }
      return { ...current, contatos: next }
    })
  }

  const updateCanalField = (contatoIndex, canalIndex, field, value) => {
    setForm((current) => {
      const nextContatos = [...current.contatos]
      const canais = [...nextContatos[contatoIndex].canais]
      canais[canalIndex] = { ...canais[canalIndex], [field]: value }
      nextContatos[contatoIndex] = { ...nextContatos[contatoIndex], canais }
      return { ...current, contatos: nextContatos }
    })
  }

  const addCanal = (contatoIndex) => {
    setForm((current) => {
      const nextContatos = [...current.contatos]
      nextContatos[contatoIndex] = {
        ...nextContatos[contatoIndex],
        canais: [...nextContatos[contatoIndex].canais, createEmptyCanal(false)],
      }
      return { ...current, contatos: nextContatos }
    })
  }

  const removeCanal = (contatoIndex, canalIndex) => {
    setForm((current) => {
      const nextContatos = [...current.contatos]
      const canais = nextContatos[contatoIndex].canais
      if (canais.length <= 1) return current
      const nextCanais = canais.filter((_, i) => i !== canalIndex)
      if (!nextCanais.some((c) => c.principal) && nextCanais[0]) {
        nextCanais[0] = { ...nextCanais[0], principal: true }
      }
      nextContatos[contatoIndex] = { ...nextContatos[contatoIndex], canais: nextCanais }
      return { ...current, contatos: nextContatos }
    })
  }

  const addLink = () => {
    setForm((current) => ({
      ...current,
      links: [...current.links, createEmptyLink()],
    }))
  }

  const updateLinkField = (index, field, value) => {
    setForm((current) => {
      const next = [...current.links]
      next[index] = { ...next[index], [field]: value }
      return { ...current, links: next }
    })
  }

  const removeLink = (index) => {
    setForm((current) => ({
      ...current,
      links: current.links.filter((_, i) => i !== index),
    }))
  }

  const usuarioOptions = useMemo(() => {
    return usuarios.map((usuario) => ({
      value: usuario.id,
      label: usuario.nome,
      subtitle: usuario.cargo || usuario.email || '',
    }))
  }, [usuarios])

  const nichoOptions = useMemo(() => {
    const base = nichos.map((item) => ({
      value: String(item.id),
      label: item.nome,
      subtitle: item.sinonimos?.length ? `Também conhecido como: ${item.sinonimos.join(', ')}` : '',
      searchText: `${item.nome} ${(item.sinonimos ?? []).join(' ')}`,
    }))
    if (form.nichoId && form.nicho && !base.some((item) => item.value === String(form.nichoId))) {
      base.unshift({
        value: String(form.nichoId),
        label: form.nicho,
        subtitle: 'Nicho atual (inativo)',
        searchText: form.nicho,
      })
    } else if (!form.nichoId && form.nicho) {
      base.unshift({
        value: LEGACY_NICHO_VALUE,
        label: form.nicho,
        subtitle: 'Nicho atual (excluído do catálogo)',
        searchText: form.nicho,
      })
    }
    return base
  }, [nichos, form.nichoId, form.nicho])

  const municipioOptions = useMemo(() => {
    return municipios.map((item) => ({
      value: `${item.cidade}|${item.estado}`,
      label: `${item.cidade} - ${item.estado}`,
      searchText: `${item.cidade} ${item.estado}`,
    }))
  }, [municipios])

  const handleSubmit = async (event) => {
    event.preventDefault()
    setError('')

    if (!form.empresa.trim()) {
      setError('Nome da empresa é obrigatório.')
      return
    }
    if (!form.cidade || !form.estado) {
      setError('Selecione a cidade e o estado da empresa.')
      return
    }
    if (!form.origemMapeamento) {
      setError('Selecione a origem do mapeamento.')
      return
    }
    if (!form.nichoId && !form.nicho) {
      setError('Selecione um nicho cadastrado.')
      return
    }
    if (!form.responsaveisIds || form.responsaveisIds.length === 0) {
      setError('Selecione pelo menos um responsável.')
      return
    }

    const contatosValidos = form.contatos.some(
      (c) => c.nome.trim() && c.canais.some((canal) => canal.valor.trim())
    )
    if (!contatosValidos) {
      setError('Informe pelo menos um nome de lead com telefone ou WhatsApp.')
      return
    }

    setSaving(true)
    try {
      const payload = {
        empresa: form.empresa.trim(),
        cidade: form.cidade,
        estado: form.estado,
        origemMapeamento: form.origemMapeamento,
        nichoId: form.nichoId ? Number(form.nichoId) : undefined,
        nicho: form.nicho,
        googleMapsUrl: form.googleMapsUrl.trim() || null,
        anosMercado: form.anosMercado !== '' ? Number(form.anosMercado) : null,
        avaliacaoGoogleNota: form.avaliacaoGoogleNota !== '' ? form.avaliacaoGoogleNota : null,
        avaliacaoGoogleDestaque: form.avaliacaoGoogleDestaque.trim() || null,
        horarioFuncionamento: form.horarioNaoEncontrado
          ? null
          : form.horarioFuncionamento.trim() || null,
        horarioNaoEncontrado: form.horarioNaoEncontrado,
        cnpj: form.cnpj.trim() || null,
        observacoes: form.observacoes.trim() || null,
        status: form.status,
        dataCadastro: form.dataCadastro,
        responsaveisIds: form.responsaveisIds,
        usuarioId: form.responsaveisIds[0],
        contatos: form.contatos,
        links: form.links,
      }
      if (isEditing) {
        await updateLead(leadId, payload)
      } else {
        await createLead(payload)
      }
      setScreen('leads')
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return (
      <>
        <Header
          title={isEditing ? 'Editar Empresa / Lead' : 'Cadastro de Empresa / Lead'}
          subtitle="Carregando dados do formulário"
        />
        <p className="tableMessage">Carregando...</p>
      </>
    )
  }

  return (
    <>
      <Header
        title={isEditing ? 'Editar Empresa / Lead' : 'Cadastro de Empresa / Lead'}
        subtitle="Preencha os dados da empresa mapeada e seus contatos"
      />
      {isEditing && (
        <div className="leadActionBar">
          {form.etapaOrdem >= 3 && (
            <button
              type="button"
              className="secondaryBtn"
              onClick={() => handleNavigateToView('negocios', 'criarProposta')}
              title="Criar proposta para este lead"
            >
              <DollarSign size={18} />
              Criar Proposta
            </button>
          )}
          <button
            type="button"
            className="secondaryBtn"
            onClick={() => handleNavigateToView('interacoes', 'criarInteracao')}
            title="Registrar nova interação com este lead"
          >
            <MessageSquare size={18} />
            Criar Interação
          </button>
          <button
            type="button"
            className="secondaryBtn"
            onClick={() => handleNavigateToView('tarefas', 'criarTarefa')}
            title="Agendar nova tarefa para este lead"
          >
            <CheckSquare size={18} />
            Criar Tarefa
          </button>
          <button
            type="button"
            className="secondaryBtn"
            onClick={() => handleNavigateToView('negocios')}
            title="Ver detalhes do lead"
            style={{ marginLeft: 'auto' }}
          >
            <Eye size={18} />
            Visualizar Lead
          </button>
        </div>
      )}
      <section className="formPanel">
        <form onSubmit={handleSubmit}>
          <div className="formGrid">
            <Field
              label="Nome da empresa *"
              name="empresa"
              placeholder="Nome da empresa"
              value={form.empresa}
              onChange={handleChange}
              required
            />
            <SearchableSelect
              label="Cidade e Estado"
              placeholder="Selecione cidade e UF"
              searchPlaceholder="Digite o nome da cidade..."
              options={municipioOptions}
              value={buildCidadeEstadoKey(form.cidade, form.estado)}
              onChange={(val) => {
                if (!val) {
                  setForm((current) => ({ ...current, cidade: '', estado: '' }))
                  return
                }
                const [cidade, estado] = String(val).split('|')
                setForm((current) => ({ ...current, cidade, estado }))
              }}
              maxVisibleOptions={80}
              required
            />
            <SearchableSelect
              label="Origem do mapeamento"
              placeholder="Selecione a origem"
              searchPlaceholder="Buscar origem..."
              options={ORIGENS_MAPEAMENTO.map((item) => ({ value: item, label: item }))}
              value={form.origemMapeamento}
              onChange={(val) => setForm((current) => ({ ...current, origemMapeamento: val }))}
              required
            />
            <div className="inputGroup">
              <SearchableSelect
                label="Nicho"
                placeholder="Selecione o nicho"
                searchPlaceholder="Digite para buscar nicho ou sinônimo..."
                options={nichoOptions}
                value={form.nichoId || (form.nicho ? LEGACY_NICHO_VALUE : '')}
                onChange={(val) => {
                  if (val === LEGACY_NICHO_VALUE) {
                    setForm((current) => ({
                      ...current,
                      nichoId: '',
                      nicho: savedNicho.nome || current.nicho,
                    }))
                    return
                  }
                  const selected = nichos.find((item) => String(item.id) === String(val))
                  setForm((current) => ({
                    ...current,
                    nichoId: val,
                    nicho: selected?.nome ?? '',
                  }))
                }}
                required
              />
              {isAdmin && (
                <button
                  type="button"
                  className="linkBtn"
                  onClick={() => setShowGerenciarNichos(true)}
                >
                  <Settings2 size={15} />
                  Gerenciar nichos
                </button>
              )}
            </div>

            <div className="inputGroup fullLine">
              <span>Link do Google Maps</span>
              <div className="inlineInputWithAction">
                <input
                  type="url"
                  name="googleMapsUrl"
                  placeholder="https://maps.app.goo.gl/... ou https://www.google.com/maps/place/..."
                  value={form.googleMapsUrl}
                  onChange={handleChange}
                  onBlur={() => {
                    if ((!form.cidade || !form.estado) && form.googleMapsUrl.trim()) {
                      handleExtractFromMaps({ silent: true })
                    }
                  }}
                />
                <button
                  type="button"
                  className="secondaryBtn"
                  onClick={() => handleExtractFromMaps({ silent: false })}
                  disabled={parsingMaps || (!form.googleMapsUrl.trim() && !form.empresa.trim())}
                >
                  <MapPin size={16} />
                  {parsingMaps ? 'Analisando...' : 'Puxar Cidade/UF'}
                </button>
              </div>
              {mapsHint && <small className="fieldHelperText">{mapsHint}</small>}
            </div>

            <Field
              label="Anos de mercado"
              name="anosMercado"
              type="number"
              min="0"
              placeholder="Ex: 5"
              value={form.anosMercado}
              onChange={handleChange}
            />
            <Field
              label="Nota no Google"
              name="avaliacaoGoogleNota"
              type="number"
              step="0.1"
              min="0"
              max="5"
              placeholder="Ex: 4.7"
              value={form.avaliacaoGoogleNota}
              onChange={handleChange}
            />
            <Field
              label="Destaque da avaliação"
              name="avaliacaoGoogleDestaque"
              placeholder="Ex: Reclamações de demora no atendimento"
              value={form.avaliacaoGoogleDestaque}
              onChange={handleChange}
            />

            <div className="inputGroup">
              <span>Horário de funcionamento</span>
              <input
                name="horarioFuncionamento"
                placeholder="Ex: Seg a Sex 08:00–18:00"
                value={form.horarioFuncionamento}
                onChange={handleChange}
                disabled={form.horarioNaoEncontrado}
              />
              <label className="checkboxLine">
                <input
                  type="checkbox"
                  name="horarioNaoEncontrado"
                  checked={form.horarioNaoEncontrado}
                  onChange={handleChange}
                />
                <small>Não encontrado</small>
              </label>
            </div>

            <Field
              label="CNPJ"
              name="cnpj"
              placeholder="00.000.000/0000-00"
              value={form.cnpj}
              onChange={handleCnpjChange}
            />
            <Field
              label="Data de cadastro *"
              name="dataCadastro"
              type="date"
              value={form.dataCadastro}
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
            <label className="inputGroup">
              <span>Status</span>
              <select name="status" value={form.status} onChange={handleChange}>
                <option value="Ativo">Ativo</option>
                <option value="Inativo">Inativo</option>
              </select>
            </label>
            {isEditing && (
              <div className="inputGroup">
                <span>Etapa atual no funil</span>
                <div className="readOnlyStageBox">
                  <span className="tag info">{form.etapa}</span>
                  <small>Para avançar ou voltar etapas, utilize o Funil ou os Detalhes do Lead.</small>
                </div>
              </div>
            )}
          </div>

          {/* Seção de Leads / Contatos (múltiplos nomes + múltiplos telefones/WhatsApp) */}
          <div className="formRepeatSection">
            <div className="formRepeatHeader">
              <div>
                <h3>Leads / Contatos da Empresa *</h3>
                <small>Informe pelo menos 1 nome de lead e 1 telefone ou WhatsApp.</small>
              </div>
              <button type="button" className="secondaryBtn" onClick={addContato}>
                <Plus size={16} />
                Adicionar lead
              </button>
            </div>

            <div className="formRepeatList">
              {form.contatos.map((contato, cIndex) => (
                <div key={contato.id ?? `contato-${cIndex}`} className="formRepeatCard">
                  <div className="formRepeatCardHeader">
                    <strong>{cIndex === 0 ? 'Contato principal' : `Contato ${cIndex + 1}`}</strong>
                    {form.contatos.length > 1 && (
                      <button
                        type="button"
                        className="iconBtn dangerIcon"
                        onClick={() => removeContato(cIndex)}
                        title="Remover contato"
                      >
                        <Trash2 size={16} />
                      </button>
                    )}
                  </div>
                  <div className="formGrid">
                    <label className="inputGroup">
                      <span>Nome do lead *</span>
                      <input
                        value={contato.nome}
                        placeholder="Nome do responsável/decisor"
                        onChange={(e) => updateContatoField(cIndex, 'nome', e.target.value)}
                        required
                      />
                    </label>
                    <label className="inputGroup">
                      <span>E-mail</span>
                      <input
                        type="email"
                        value={contato.email}
                        placeholder="email@empresa.com"
                        onChange={(e) => updateContatoField(cIndex, 'email', e.target.value)}
                      />
                    </label>
                    <label className="inputGroup">
                      <span>Cargo</span>
                      <input
                        value={contato.cargo}
                        placeholder="Ex: Sócio, Gerente"
                        onChange={(e) => updateContatoField(cIndex, 'cargo', e.target.value)}
                      />
                    </label>
                  </div>

                  <div className="subRepeatBlock">
                    <div className="subRepeatHeader">
                      <span>Telefones / WhatsApp *</span>
                      <button
                        type="button"
                        className="linkBtn"
                        onClick={() => addCanal(cIndex)}
                      >
                        <Plus size={14} />
                        Adicionar telefone/WhatsApp
                      </button>
                    </div>
                    {contato.canais.map((canal, canalIndex) => (
                      <div key={`canal-${cIndex}-${canalIndex}`} className="subRepeatRow">
                        <select
                          value={canal.tipo}
                          onChange={(e) => updateCanalField(cIndex, canalIndex, 'tipo', e.target.value)}
                        >
                          {CANAL_CONTATO_TIPOS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                        <input
                          value={canal.valor}
                          placeholder="(55) 99999-9999"
                          onChange={(e) => updateCanalField(cIndex, canalIndex, 'valor', e.target.value)}
                          required
                        />
                        {contato.canais.length > 1 && (
                          <button
                            type="button"
                            className="iconBtn dangerIcon"
                            onClick={() => removeCanal(cIndex, canalIndex)}
                            title="Remover telefone"
                          >
                            <Trash2 size={16} />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Seção de Sites / Instagram / Outros links */}
          <div className="formRepeatSection">
            <div className="formRepeatHeader">
              <div>
                <h3>Site, Instagram e Outros Links</h3>
                <small>Adicione @, links e uma breve descrição do conteúdo.</small>
              </div>
              <button type="button" className="secondaryBtn" onClick={addLink}>
                <Plus size={16} />
                Adicionar link
              </button>
            </div>

            {form.links.length > 0 && (
              <div className="formRepeatList">
                {form.links.map((link, lIndex) => (
                  <div key={`link-${lIndex}`} className="formRepeatCard">
                    <div className="formRepeatCardHeader">
                      <strong>Link {lIndex + 1}</strong>
                      <button
                        type="button"
                        className="iconBtn dangerIcon"
                        onClick={() => removeLink(lIndex)}
                        title="Remover link"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                    <div className="formGrid">
                      <label className="inputGroup">
                        <span>Tipo</span>
                        <select
                          value={link.tipo}
                          onChange={(e) => updateLinkField(lIndex, 'tipo', e.target.value)}
                        >
                          {LINK_TIPOS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="inputGroup">
                        <span>Site ou @ do Instagram</span>
                        <input
                          value={link.valor}
                          placeholder={link.tipo === 'Instagram' ? '@empresa' : 'https://...'}
                          onChange={(e) => updateLinkField(lIndex, 'valor', e.target.value)}
                        />
                      </label>
                      <label className="inputGroup fullLine">
                        <span>Breve descrição / observação</span>
                        <input
                          value={link.descricao}
                          placeholder="Resumo do conteúdo publicado ou observações"
                          onChange={(e) => updateLinkField(lIndex, 'descricao', e.target.value)}
                        />
                      </label>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <label className="inputGroup fullLine">
            <span>Observações gerais</span>
            <textarea
              name="observacoes"
              placeholder="Informações adicionais que julgar importantes"
              value={form.observacoes}
              onChange={handleChange}
            />
          </label>
          {error && <p className="formError">{error}</p>}
          <div className="formActions">
            <button type="button" className="secondaryBtn" onClick={() => setScreen('leads')}>
              <X size={18} />
              Cancelar
            </button>
            <button type="submit" className="primaryBtn" disabled={saving}>
              <Save size={18} />
              {saving ? 'Salvando...' : 'Salvar Empresa / Lead'}
            </button>
          </div>
        </form>
      </section>

      {showGerenciarNichos && isAdmin && (
        <ModalGerenciarNichos
          onClose={() => setShowGerenciarNichos(false)}
          onUpdated={handleNichosUpdated}
        />
      )}
    </>
  )
}

export default LeadForm
