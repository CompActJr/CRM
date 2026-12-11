import { ExternalLink, Eye, FileCheck2 } from 'lucide-react'

const getSafeHttpUrl = (raw) => {
  const value = String(raw ?? '').trim()
  if (/^https?:\/\//i.test(value)) return value
  return null
}

const getLinkHref = (link) => {
  const direct = getSafeHttpUrl(link?.valor)
  if (direct) return direct
  const raw = String(link?.valor ?? '').trim()
  if (link?.tipo === 'Instagram') {
    const handle = raw.replace(/^@+/, '').trim()
    if (/^[a-zA-Z0-9._]+$/.test(handle)) {
      return `https://instagram.com/${handle}`
    }
  }
  return null
}

function OverviewField({ label, children, full = false }) {
  return (
    <div className={`overviewField${full ? ' fullLine' : ''}`}>
      <span className="overviewFieldLabel">{label}</span>
      <div className="overviewFieldValue">{children || '—'}</div>
    </div>
  )
}

export function NegocioVisaoGeral({ negocio, onOpenContratoTab = null }) {
  if (!negocio) return null

  const contratos = negocio.contratos ?? []
  const contratoAtual = contratos[0] ?? null
  const showContratoCard = Boolean(
    contratos.length > 0 || negocio.etapaOrdem === 6 || onOpenContratoTab
  )

  const hasPosVenda = Boolean(
    negocio.valorAcordadoFormatado ||
      negocio.macroarea ||
      negocio.escopoProjeto ||
      negocio.modalidadeProjetoLabel ||
      negocio.perfilLead ||
      negocio.etapaOrdem === 6
  )

  return (
    <div className="overviewSections">
      <div className="overviewCard">
        <div className="overviewCardHeader">
          <h3>Dados do Negócio</h3>
          {negocio.etapa && <span className="tag info">{negocio.etapa}</span>}
        </div>

        <div className="overviewGrid">
          <OverviewField label="Título">{negocio.titulo}</OverviewField>
          <OverviewField label="Etapa atual">{negocio.etapa}</OverviewField>
          <OverviewField label="Valor estimado">{negocio.valor}</OverviewField>
          <OverviewField label="Data de criação">{negocio.dataCriacao}</OverviewField>
          <OverviewField label="Possível data de início">
            {negocio.possivelDataInicio}
          </OverviewField>
          <OverviewField label="Faixa de investimento">
            {negocio.faixaInvestimento}
          </OverviewField>
          <OverviewField label="Responsáveis" full>
            {negocio.responsaveis?.length > 0 ? (
              <div className="leadSummaryTags">
                {negocio.responsaveis.map((resp) => (
                  <span key={resp.id} className="tag admin">
                    {resp.nome}
                  </span>
                ))}
              </div>
            ) : (
              negocio.responsavel || '—'
            )}
          </OverviewField>
          {negocio.motivoPerda && (
            <OverviewField label="Motivo da perda" full>
              <span className="tag danger">{negocio.motivoPerda}</span>
            </OverviewField>
          )}
        </div>

        {(negocio.comentariosNegociacao || (negocio.etapaOrdem ?? 0) >= 5) && (
          <div className="overviewSubBlock">
            <h4>Negociação</h4>
            <div className="overviewTextBlock">
              {negocio.comentariosNegociacao || 'Nenhum comentário registrado nesta etapa.'}
            </div>
          </div>
        )}

        {hasPosVenda && (
          <div className="overviewSubBlock">
            <h4>Fechamento / Pós Venda</h4>
            <div className="overviewGrid">
              <OverviewField label="Valor acordado">
                {negocio.valorAcordadoFormatado}
              </OverviewField>
              <OverviewField label="Modalidade do projeto">
                {negocio.modalidadeProjetoLabel}
              </OverviewField>
              <OverviewField label="Macroárea" full>
                {negocio.macroarea}
              </OverviewField>
              <OverviewField label="Escopo do projeto" full>
                {negocio.escopoProjeto}
              </OverviewField>
              <OverviewField label="Perfil do lead" full>
                {negocio.perfilLead}
              </OverviewField>
            </div>
          </div>
        )}

        {showContratoCard && (
          <div className="overviewSubBlock">
            <div className="overviewCardHeader">
              <h4>Contrato do Projeto</h4>
              {onOpenContratoTab && (
                <button
                  type="button"
                  className="secondaryBtn"
                  onClick={onOpenContratoTab}
                >
                  <FileCheck2 size={15} />
                  Abrir visualização do contrato
                </button>
              )}
            </div>
            {contratoAtual ? (
              <div className="overviewGrid">
                <OverviewField label="Status">
                  <span className="tag ok">
                    {contratos.length === 1
                      ? 'Contrato anexado'
                      : `${contratos.length} arquivos anexados`}
                  </span>
                </OverviewField>
                <OverviewField label="Arquivo principal">
                  {contratoAtual.nomeOriginal}
                </OverviewField>
              </div>
            ) : (
              <div className="overviewTextBlock">
                Nenhum contrato anexado ainda.
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

export function LeadVisaoGeral({
  lead,
  onViewLead = null,
  onViewNegocio = null,
  hideLinkedNegocios = false,
}) {
  if (!lead) return null

  const mapsHref = getSafeHttpUrl(lead.googleMapsUrl)
  const contatos = lead.contatos ?? []
  const links = lead.links ?? []

  const diagnosticoParticipantes =
    contatos.length > 0 && lead.diagnosticoContatosIds?.length > 0
      ? contatos
          .filter((c) => lead.diagnosticoContatosIds.map(Number).includes(Number(c.id)))
          .map((c) => (c.cargo ? `${c.nome} (${c.cargo})` : c.nome))
      : []

  const hasEntradaInfo = Boolean(lead.formaContatoEntrada || lead.semRetornoContato)
  const hasDiagnosticoInfo = Boolean(
    lead.diagnosticoCenarioEmpresa ||
      lead.diagnosticoFormaProspeccao ||
      lead.diagnosticoContatoConfirmacao ||
      diagnosticoParticipantes.length > 0
  )

  return (
    <div className="overviewSections">
      {/* 1. Dados de Mapeamento da Empresa */}
      <div className="overviewCard">
        <div className="overviewCardHeader">
          <h3>Dados da Empresa (Mapeamento)</h3>
          {onViewLead && (
            <button
              type="button"
              className="secondaryBtn"
              onClick={() => onViewLead(lead.id)}
            >
              <Eye size={15} />
              Abrir ficha do Lead
            </button>
          )}
        </div>

        <div className="overviewGrid">
          <OverviewField label="Empresa">{lead.empresa || lead.nome}</OverviewField>
          <OverviewField label="Cidade / Estado">
            {lead.cidadeEstado || lead.cidade}
          </OverviewField>
          <OverviewField label="Nicho">{lead.nicho}</OverviewField>
          <OverviewField label="Origem do mapeamento">{lead.origemMapeamento}</OverviewField>
          <OverviewField label="Google Maps">
            {mapsHref ? (
              <a href={mapsHref} target="_blank" rel="noreferrer" className="linkBtn">
                Abrir no Google Maps <ExternalLink size={13} />
              </a>
            ) : (
              lead.googleMapsUrl || '—'
            )}
          </OverviewField>
          <OverviewField label="Anos de mercado">
            {lead.anosMercado !== null && lead.anosMercado !== undefined
              ? `${lead.anosMercado} ano(s)`
              : '—'}
          </OverviewField>
          <OverviewField label="Avaliação no Google">
            {lead.avaliacaoGoogleNota !== null && lead.avaliacaoGoogleNota !== undefined
              ? `Nota ${lead.avaliacaoGoogleNota}${
                  lead.avaliacaoGoogleDestaque ? ` — ${lead.avaliacaoGoogleDestaque}` : ''
                }`
              : lead.avaliacaoGoogleDestaque || '—'}
          </OverviewField>
          <OverviewField label="Horário de funcionamento">
            {lead.horarioNaoEncontrado ? 'Não encontrado' : lead.horarioFuncionamento || '—'}
          </OverviewField>
          <OverviewField label="CNPJ">{lead.cnpj}</OverviewField>
          <OverviewField label="Data de cadastro">{lead.dataCadastro}</OverviewField>
          <OverviewField label="Responsáveis" full>
            {lead.responsaveis?.length > 0 ? (
              <div className="leadSummaryTags">
                {lead.responsaveis.map((resp) => (
                  <span key={resp.id} className="tag admin">
                    {resp.nome}
                  </span>
                ))}
              </div>
            ) : (
              lead.responsavel || '—'
            )}
          </OverviewField>
        </div>

        <div className="overviewSubBlock">
          <h4>Observações gerais</h4>
          <div className="overviewTextBlock">
            {lead.observacoes || 'Sem observações registradas.'}
          </div>
        </div>
      </div>

      {/* 2. Leads / Contatos da Empresa */}
      <div className="overviewCard">
        <div className="overviewCardHeader">
          <h3>Leads / Contatos da Empresa</h3>
        </div>
        <div className="tableCard">
          <table>
            <thead>
              <tr>
                <th>Nome</th>
                <th>Cargo</th>
                <th>E-mail</th>
                <th>Telefones / WhatsApp</th>
              </tr>
            </thead>
            <tbody>
              {contatos.length > 0 ? (
                contatos.map((contato) => (
                  <tr key={contato.id}>
                    <td>
                      {contato.nome}{' '}
                      {contato.principal && <span className="tag info">Principal</span>}
                    </td>
                    <td>{contato.cargo || '—'}</td>
                    <td>{contato.email || '—'}</td>
                    <td>
                      {contato.canais?.length > 0
                        ? contato.canais.map((c) => `${c.valor} (${c.tipo})`).join(' · ')
                        : '—'}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td>{lead.nome || '—'}</td>
                  <td>—</td>
                  <td>{lead.email || '—'}</td>
                  <td>{lead.telefone || '—'}</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 3. Sites e Redes Sociais */}
      <div className="overviewCard">
        <div className="overviewCardHeader">
          <h3>Sites e Redes Sociais</h3>
        </div>
        {links.length > 0 ? (
          <div className="tableCard">
            <table>
              <thead>
                <tr>
                  <th>Tipo</th>
                  <th>Link / @</th>
                  <th>Descrição / Observação</th>
                </tr>
              </thead>
              <tbody>
                {links.map((link) => {
                  const href = getLinkHref(link)
                  return (
                    <tr key={link.id}>
                      <td>{link.tipo}</td>
                      <td>
                        {href ? (
                          <a href={href} target="_blank" rel="noreferrer" className="linkBtn">
                            {link.valor} <ExternalLink size={13} />
                          </a>
                        ) : (
                          link.valor
                        )}
                      </td>
                      <td>{link.descricao || '—'}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="fieldHelperText">Nenhum site ou rede social cadastrado.</p>
        )}
      </div>

      {/* 4. Entrada de Contato e Diagnóstico */}
      <div className="overviewCard">
        <div className="overviewCardHeader">
          <h3>Qualificação no Funil (Entrada de Contato & Diagnóstico)</h3>
        </div>

        {!hasEntradaInfo && !hasDiagnosticoInfo ? (
          <p className="fieldHelperText">
            Nenhuma informação de Entrada de Contato ou Diagnóstico registrada ainda.
          </p>
        ) : (
          <>
            {hasEntradaInfo && (
              <div className="overviewSubBlock">
                <h4>Entrada de Contato</h4>
                <div className="overviewGrid">
                  <OverviewField label="Forma de contato">
                    {lead.formaContatoEntrada
                      ? `${lead.formaContatoEntrada}${
                          lead.canalMensagemEntrada ? ` (${lead.canalMensagemEntrada})` : ''
                        }`
                      : '—'}
                  </OverviewField>
                  <OverviewField label="Tag Sem retorno">
                    {lead.semRetornoContato ? (
                      <span className="tag task">
                        Disponível p/ prospecção
                        {lead.semRetornoPor?.nome ? ` · ${lead.semRetornoPor.nome}` : ''}
                      </span>
                    ) : (
                      'Não marcada'
                    )}
                  </OverviewField>
                </div>
              </div>
            )}

            {hasDiagnosticoInfo && (
              <div className="overviewSubBlock">
                <h4>Diagnóstico</h4>
                <div className="overviewGrid">
                  <OverviewField label="Lead(s) participante(s)" full>
                    {diagnosticoParticipantes.length > 0
                      ? diagnosticoParticipantes.join(', ')
                      : '—'}
                  </OverviewField>
                  <OverviewField label="Forma de prospecção utilizada">
                    {lead.diagnosticoFormaProspeccao
                      ? `${lead.diagnosticoFormaProspeccao}${
                          lead.diagnosticoCanalMensagem ? ` (${lead.diagnosticoCanalMensagem})` : ''
                        }`
                      : '—'}
                  </OverviewField>
                  <OverviewField label="Contato e formato para confirmação">
                    {lead.diagnosticoContatoConfirmacao || lead.diagnosticoFormatoConfirmacao
                      ? `${lead.diagnosticoFormatoConfirmacao || '—'} · ${
                          lead.diagnosticoContatoConfirmacao || '—'
                        }`
                      : '—'}
                  </OverviewField>
                  <OverviewField label="Cenário da empresa" full>
                    <div className="overviewTextBlock">
                      {lead.diagnosticoCenarioEmpresa || '—'}
                    </div>
                  </OverviewField>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* 5. Negócios vinculados (visível nos Detalhes do Lead) */}
      {!hideLinkedNegocios && lead.negocios?.length > 0 && (
        <div className="overviewCard">
          <div className="overviewCardHeader">
            <h3>Negócios Vinculados</h3>
          </div>
          <div className="overviewNegociosList">
            {lead.negocios.map((negocio) => (
              <div key={negocio.id} className="overviewNegocioItem">
                <div className="overviewNegocioItemHeader">
                  <div>
                    <strong>{negocio.titulo}</strong>
                    <div className="leadSummaryTags" style={{ marginTop: '6px' }}>
                      <span className="tag info">{negocio.etapa}</span>
                      <span className="tag ok">{negocio.valor}</span>
                      {negocio.perdida && <span className="tag danger">Perdido</span>}
                    </div>
                  </div>
                  {onViewNegocio && (
                    <button
                      type="button"
                      className="secondaryBtn"
                      onClick={() => onViewNegocio(negocio.id)}
                    >
                      <Eye size={15} />
                      Ver Negócio
                    </button>
                  )}
                </div>

                {(negocio.possivelDataInicio || negocio.faixaInvestimento) && (
                  <div className="overviewGrid" style={{ marginTop: '10px' }}>
                    {negocio.possivelDataInicio && (
                      <OverviewField label="Possível data de início">
                        {negocio.possivelDataInicio}
                      </OverviewField>
                    )}
                    {negocio.faixaInvestimento && (
                      <OverviewField label="Faixa de investimento">
                        {negocio.faixaInvestimento}
                      </OverviewField>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

