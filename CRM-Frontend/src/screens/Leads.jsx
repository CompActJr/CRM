import { useCallback, useEffect, useMemo, useState } from 'react'
import { AlertTriangle, CheckCircle2, Download, Edit, Eye, Plus, Search, Trash2, Upload, ArrowDown, ArrowUp } from 'lucide-react'
import Header from '../components/layout/Header'
import TarefaPendenteTag from '../components/tarefas/TarefaPendenteTag'
import {
  deleteLead,
  downloadLeadsImportTemplate,
  fetchLeads,
  importLeads,
} from '../services/leadsService'
import SearchableSelect, { buildUniqueSelectOptions } from '../components/common/SearchableSelect'
import { fetchNichos } from '../services/nichosService'
import { fetchUsuariosOpcoes } from '../services/usuariosService'

const ImportRules = {
  upsert: 'upsert',
  create_only: 'create_only',
  update_only: 'update_only',
}

function Leads({ setScreen, onEditLead, onNewLead, onViewLead }) {
  const [leads, setLeads] = useState([])
  const [search, setSearch] = useState('')
  const [filters, setFilters] = useState({
    nome: '',
    cnpj: '',
    empresa: '',
    usuarioId: '',
    cidade: '',
    dataInicio: '',
    dataFim: '',
    status: '',
    nicho: '',
    semRetorno: false,
  })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [isAdvancedFiltersOpen, setIsAdvancedFiltersOpen] = useState(false)
  const [isImportOpen, setIsImportOpen] = useState(false)
  const [importFile, setImportFile] = useState(null)
  const [importRule, setImportRule] = useState(ImportRules.upsert)
  const [importing, setImporting] = useState(false)
  const [importError, setImportError] = useState('')
  const [importSummary, setImportSummary] = useState(null)
  const [downloadingTemplate, setDownloadingTemplate] = useState(false)
  const [users, setUsers] = useState([])
  const [nichos, setNichos] = useState([])
  const [leadOptionsSource, setLeadOptionsSource] = useState([])

  const loadLeads = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const data = await fetchLeads()
      setLeads(data)
      setLeadOptionsSource(data)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setLoading(false)
    }
  }, [])

  const nomeOptions = useMemo(
    () => buildUniqueSelectOptions(leadOptionsSource, 'nome'),
    [leadOptionsSource]
  )

  const empresaOptions = useMemo(
    () => buildUniqueSelectOptions(leadOptionsSource, 'empresa'),
    [leadOptionsSource]
  )

  useEffect(() => {
    loadLeads()
    fetchUsuariosOpcoes().then(setUsers).catch(() => {})
    fetchNichos().then(setNichos).catch(() => {})
  }, [loadLeads])

  const filteredLeads = useMemo(() => {
    const term = search.trim().toLowerCase()
    if (!term) return leads
    return leads.filter(
      (lead) =>
        lead.nome?.toLowerCase().includes(term) ||
        lead.empresa?.toLowerCase().includes(term) ||
        lead.cidade?.toLowerCase().includes(term) ||
        lead.estado?.toLowerCase().includes(term) ||
        lead.nicho?.toLowerCase().includes(term) ||
        (lead.contatos ?? []).some((c) => c.nome?.toLowerCase().includes(term))
    )
  }, [leads, search])

  const handleDelete = async (lead) => {
    const confirmed = window.confirm(`Excluir o lead "${lead.nome}"?`)
    if (!confirmed) return
    try {
      await deleteLead(lead.id)
      await loadLeads()
    } catch (requestError) {
      window.alert(requestError.message)
    }
  }

  const handleDownloadTemplate = async () => {
    setDownloadingTemplate(true)
    setImportError('')
    try {
      await downloadLeadsImportTemplate()
    } catch (requestError) {
      setImportError(requestError.message)
    } finally {
      setDownloadingTemplate(false)
    }
  }

  const handleImport = async () => {
    if (!importFile) {
      setImportError('Selecione um arquivo .xlsx ou .csv')
      return
    }

    setImporting(true)
    setImportError('')
    setImportSummary(null)

    try {
      const summary = await importLeads(importFile, importRule)
      setImportSummary(summary)
      await loadLeads()
    } catch (requestError) {
      setImportError(requestError.message)
    } finally {
      setImporting(false)
    }
  }
  const applyFilters = async () => {
    const data = await fetchLeads(filters)
    setLeads(data)
  }

  return (
    <>
      <Header title="Leads" subtitle="Cadastro e acompanhamento de potenciais clientes" />
      <div className="toolbar">
        <div className="searchBox">
          <Search size={18} />
          <input
            placeholder="Buscar lead..."
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <button onClick={() => setIsAdvancedFiltersOpen((value) => !value)} className="secondaryBtn">
          {!isAdvancedFiltersOpen ? <ArrowDown size={18} /> : <ArrowUp size={18} /> }
          Filtros avançados
        </button>
        <button onClick={() => setIsImportOpen((value) => !value)} className="secondaryBtn">
          <Upload size={18} />
          Importar planilha
        </button>
        <button onClick={onNewLead} className="primaryBtn">
          <Plus size={18} />
          Novo Lead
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
            <label className="inputGroup">
              <span>Cidade</span>
              <input
                value={filters.cidade}
                onChange={(event) =>
                  setFilters({
                    ...filters,
                    cidade: event.target.value,
                  })
                }
              />
            </label>
            <SearchableSelect
              label="Nicho"
              placeholder="Todos os nichos"
              searchPlaceholder="Buscar nicho..."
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
            />
            <label className="inputGroup">
              <span>Data Inicio</span>
              <input
                type="date"
                value={filters.dataInicio}
                onChange={(event) =>
                  setFilters({
                    ...filters,
                    dataInicio: event.target.value,
                  })
                }
              />
            </label>
            <label className="inputGroup">
              <span>Data Fim</span>
              <input
                  type="date"
                  value={filters.dataFim}
                  onChange={(event) =>
                      setFilters({
                        ...filters,
                        dataFim: event.target.value,
                      })
                  }
              />
            </label>
            <SearchableSelect
              label="Status"
              options={[
                { value: '', label: 'Todos' },
                { value: 'Ativo', label: 'Ativo' },
                { value: 'Inativo', label: 'Inativo' },
              ]}
              value={filters.status}
              onChange={(value) =>
                setFilters({
                  ...filters,
                  status: value,
                })
              }
              placeholder="Selecione o status"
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
              <span>Somente empresas com tag &ldquo;Sem retorno&rdquo; (disponível para prospecção)</span>
            </label>
            <button onClick={applyFilters} className="primaryBtn fullLine">
              Filtrar
            </button>
          </div>
        </section>
      )}
      {error && <p className="formError">{error}</p>}
      {isImportOpen && (
        <section className="importPanel">
          <div className="importPanelHeader">
            <h3>Importação de leads por planilha</h3>
            <button className="secondaryBtn" onClick={() => setIsImportOpen(false)}>
              Fechar
            </button>
          </div>
          <p className="importHint">
            Use Excel (.xlsx) para melhor resultado. A coluna <strong>nome</strong> é obrigatória. O
            campo <strong>responsavel</strong> aceita e-mail ou nome do usuário cadastrado.
          </p>
          <div className="formGrid">
            <label className="inputGroup">
              <span>Arquivo</span>
              <input
                type="file"
                accept=".csv,.xlsx,.xls"
                onChange={(event) => {
                  setImportFile(event.target.files?.[0] ?? null)
                  setImportSummary(null)
                  setImportError('')
                }}
              />
            </label>
            <label className="inputGroup">
              <span>Regra de importação</span>
              <select value={importRule} onChange={(event) => setImportRule(event.target.value)}>
                <option value={ImportRules.upsert}>Criar novos e atualizar existentes</option>
                <option value={ImportRules.create_only}>Criar somente novos</option>
                <option value={ImportRules.update_only}>Atualizar somente existentes</option>
              </select>
            </label>
          </div>
          <div className="importActions">
            <button
              type="button"
              className="secondaryBtn"
              onClick={handleDownloadTemplate}
              disabled={downloadingTemplate}
            >
              <Download size={18} />
              {downloadingTemplate ? 'Baixando modelo...' : 'Baixar modelo Excel'}
            </button>
            <button
              type="button"
              className="primaryBtn"
              onClick={handleImport}
              disabled={importing}
            >
              {importing ? 'Processando...' : 'Processar planilha'}
            </button>
          </div>
          {importError && <p className="formError">{importError}</p>}
          {importSummary && (
            <>
              <div className="importResultGrid">
                <div className="importResultCard">
                  <CheckCircle2 size={18} />
                  <div>
                    <strong>{importSummary.created}</strong>
                    <span>Leads criados</span>
                  </div>
                </div>
                <div className="importResultCard">
                  <CheckCircle2 size={18} />
                  <div>
                    <strong>{importSummary.updated}</strong>
                    <span>Leads atualizados</span>
                  </div>
                </div>
                <div className="importResultCard">
                  <AlertTriangle size={18} />
                  <div>
                    <strong>{importSummary.duplicated}</strong>
                    <span>Duplicados ignorados</span>
                  </div>
                </div>
                <div className="importResultCard">
                  <AlertTriangle size={18} />
                  <div>
                    <strong>{importSummary.errors}</strong>
                    <span>Linhas com erro</span>
                  </div>
                </div>
              </div>
              {importSummary.details?.length > 0 && (
                <ul className="importErrorList">
                  {importSummary.details.map((item) => (
                    <li key={`${item.line}-${item.message}`}>
                      Linha {item.line}: {item.message}
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </section>
      )}
      <div className="tableCard">
        {loading ? (
          <p className="tableMessage">Carregando leads...</p>
        ) : (
          <table style={{ minWidth: '980px' }}>
            <thead>
              <tr>
                <th style={{ minWidth: '220px' }}>Empresa / Lead</th>
                <th style={{ minWidth: '150px' }}>CNPJ</th>
                <th style={{ minWidth: '130px' }}>Responsável</th>
                <th style={{ minWidth: '110px' }}>Cidade</th>
                <th style={{ minWidth: '110px' }}>Nicho</th>
                <th style={{ minWidth: '120px' }}>Data de cadastro</th>
                <th style={{ minWidth: '90px' }}>Status</th>
                <th style={{ minWidth: '108px' }}>Ações</th>
              </tr>
            </thead>
            <tbody>
              {filteredLeads.length === 0 ? (
                <tr>
                  <td colSpan={8} className="tableMessage">
                    Nenhum lead encontrado.
                  </td>
                </tr>
              ) : (
                filteredLeads.map((lead) => (
                  <tr key={lead.id}>
                    <td>
                      <div className="tableTitleCell">
                        <div className="tableTitleCellText">
                          <strong>{lead.empresa || lead.nome}</strong>
                          {lead.empresa && lead.nome && (
                            <span>{lead.nome}</span>
                          )}
                        </div>
                        {lead.semRetornoContato && (
                          <span className="tag task" title="Não houve retorno — disponível para prospecção">
                            Sem retorno
                          </span>
                        )}
                        <TarefaPendenteTag
                          count={lead.tarefasPendentes}
                          prazoMaisProximo={lead.prazoMaisProximo}
                          onClick={() => onViewLead(lead.id, 'tarefas')}
                        />
                      </div>
                    </td>
                    <td>{lead.cnpj}</td>
                    <td>{lead.responsavel}</td>
                    <td>{lead.cidadeEstado || lead.cidade}</td>
                    <td>{lead.nicho}</td>
                    <td>{lead.dataCadastro}</td>
                    <td>
                      <span className={lead.status === 'Ativo' ? 'tag ok' : 'tag danger'}>{lead.status}</span>
                    </td>
                    <td>
                      <div className="actions">
                        <Eye size={16} onClick={() => onViewLead(lead.id)} />
                        <Edit size={16} onClick={() => onEditLead(lead.id)} />
                        <Trash2 size={16} onClick={() => handleDelete(lead)} />
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        )}
      </div>
    </>
  )
}

export default Leads
