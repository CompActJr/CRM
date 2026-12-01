import PDFDocument from 'pdfkit'

const MARGIN = 44

const colors = {
  text: '#0f172a',
  secondary: '#334155',
  muted: '#64748b',
  rule: '#cbd5e1',
  hairline: '#e2e8f0',
  red: '#dc2626',
  amber: '#c2410c',
  tableHeader: '#eff6ff',
  bottleneckFill: '#2563eb',
  bottleneckText: '#ffffff',
  coldBadgeFill: '#fff7ed',
  coldBadgeText: '#c2410c',
}

const isLeadColdAtMapping = (item, alertDays) => (
  item.tipo === 'Lead'
  && item.etapaAtual?.trim().toLocaleLowerCase('pt-BR') === 'mapeamento'
  && (item.porEtapa?.Mapeamento?.dias ?? 0) >= alertDays
)

const drawColdBadge = (doc, x, y) => {
  doc.save()
    .roundedRect(x, y, 24, 10, 4)
    .fill(colors.coldBadgeFill)
  doc.font('Helvetica-Bold').fontSize(5.5).fillColor(colors.coldBadgeText)
    .text('FRIO', x, y + 2.2, { width: 24, align: 'center', lineBreak: false })
  doc.restore()
}

const formatDateBr = (isoDate) => {
  if (!isoDate || !isoDate.includes('-')) return isoDate || '-'
  const [year, month, day] = isoDate.split('-')
  return `${day}/${month}/${year}`
}

const formatDateTimeBr = (value) => {
  if (!value) return 'Ainda não sincronizado'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'Data indisponível'
  return date.toLocaleString('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    dateStyle: 'short',
    timeStyle: 'short',
  })
}

const drawRule = (doc, y, width, color = colors.hairline, lineWidth = 0.5) => {
  doc
    .save()
    .lineWidth(lineWidth)
    .strokeColor(color)
    .moveTo(MARGIN, y)
    .lineTo(MARGIN + width, y)
    .stroke()
    .restore()
}

const ensureSpace = (doc, neededHeight) => {
  const bottomLimit = doc.page.height - MARGIN - 24
  if (doc.y + neededHeight > bottomLimit) {
    doc.addPage()
    doc.y = MARGIN
    return true
  }
  return false
}

const drawSectionTitle = (doc, title, pageWidth) => {
  ensureSpace(doc, 48)
  doc.y += 14
  doc
    .font('Helvetica-Bold')
    .fontSize(10)
    .fillColor(colors.text)
    .text(title.toUpperCase(), MARGIN, doc.y, { characterSpacing: 0.4 })
  const ruleY = doc.y + 4
  drawRule(doc, ruleY, pageWidth, colors.text, 0.8)
  doc.y = ruleY + 10
}

const drawSummaryStrip = (doc, items, pageWidth) => {
  const stripHeight = 52
  ensureSpace(doc, stripHeight + 8)

  const startY = doc.y
  const colWidth = pageWidth / items.length

  items.forEach((item, index) => {
    const x = MARGIN + index * colWidth
    const innerWidth = colWidth - 10

    if (index > 0) {
      doc
        .save()
        .lineWidth(0.5)
        .strokeColor(colors.hairline)
        .moveTo(x - 4, startY + 2)
        .lineTo(x - 4, startY + stripHeight - 6)
        .stroke()
        .restore()
    }

    doc
      .font('Helvetica')
      .fontSize(7.5)
      .fillColor(colors.muted)
      .text(item.label, x, startY, { width: innerWidth, lineBreak: false, ellipsis: true })

    doc
      .font('Helvetica-Bold')
      .fontSize(15)
      .fillColor(colors.text)
      .text(String(item.value), x, startY + 14, { width: innerWidth, lineBreak: false, ellipsis: true })

    if (item.caption) {
      doc
        .font('Helvetica')
        .fontSize(7)
        .fillColor(colors.muted)
        .text(item.caption, x, startY + 35, { width: innerWidth, lineBreak: false, ellipsis: true })
    }
  })

  drawRule(doc, startY + stripHeight, pageWidth, colors.hairline, 0.5)
  doc.y = startY + stripHeight + 6
}

const drawTableHeader = (doc, columns, pageWidth, { fillColor = null, fontSize = 7.5 } = {}) => {
  const headerY = doc.y
  if (fillColor) {
    doc.save().fillColor(fillColor).rect(MARGIN, headerY - 3, pageWidth, 18).fill().restore()
  }
  columns.forEach((col) => {
    doc
      .font('Helvetica-Bold')
      .fontSize(fontSize)
      .fillColor(colors.muted)
      .text(col.label.toUpperCase(), col.x, headerY, {
        width: col.width,
        align: col.align || 'left',
        lineBreak: false,
      })
  })
  const ruleY = headerY + 14
  drawRule(doc, ruleY, pageWidth, colors.rule, 0.75)
  doc.y = ruleY + 6
}

export const buildRelatorioPdfBuffer = (relatorio) =>
  new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: MARGIN, bufferPages: true })
    const chunks = []
    doc.on('data', (chunk) => chunks.push(chunk))
    doc.on('end', () => resolve(Buffer.concat(chunks)))
    doc.on('error', reject)

    const pageWidth = doc.page.width - MARGIN * 2

    // Cabeçalho minimalista
    const headerTop = MARGIN
    doc
      .font('Helvetica-Bold')
      .fontSize(16)
      .fillColor(colors.text)
      .text('Relatório Comercial', MARGIN, headerTop)

    doc
      .font('Helvetica')
      .fontSize(8.5)
      .fillColor(colors.muted)
      .text('CRM CompAct.Jr', MARGIN, headerTop + 20)

    const rightColX = MARGIN + pageWidth * 0.5
    const rightColWidth = pageWidth * 0.5
    doc
      .font('Helvetica-Bold')
      .fontSize(8.5)
      .fillColor(colors.text)
      .text(
        `Período: ${formatDateBr(relatorio.periodo.dataInicio)} a ${formatDateBr(relatorio.periodo.dataFim)}`,
        rightColX,
        headerTop + 3,
        { width: rightColWidth, align: 'right' }
      )

    doc
      .font('Helvetica')
      .fontSize(8)
      .fillColor(colors.muted)
      .text(`Gerado em ${new Date().toLocaleDateString('pt-BR')}`, rightColX, headerTop + 18, {
        width: rightColWidth,
        align: 'right',
      })

    const headerRuleY = headerTop + 38
    drawRule(doc, headerRuleY, pageWidth, colors.text, 1)
    doc.y = headerRuleY + 12

    // Parâmetros e filtros (esquemático, sem caixas)
    const filtros = relatorio.filtros ?? {}
    const filtrosAtivos = [
      filtros.tipoMeta ? `Meta: ${filtros.tipoMeta}` : null,
      filtros.nomeLead ? `Lead: ${filtros.nomeLead}` : null,
      filtros.empresa ? `Empresa: ${filtros.empresa}` : null,
      filtros.cidade ? `Cidade: ${filtros.cidade}` : null,
      filtros.nicho ? `Nicho: ${filtros.nicho}` : null,
      filtros.status ? `Status: ${filtros.status}` : null,
      filtros.visualizacaoPerdas ? `Visualização: ${filtros.visualizacaoPerdas}` : null,
      relatorio.termometroMej ? 'Termômetro MEJ: Sim' : null,
    ].filter(Boolean)

    const metaY = doc.y
    doc.font('Helvetica-Bold').fontSize(8.5).fillColor(colors.muted).text('Responsável:', MARGIN, metaY, {
      continued: true,
    })
    doc.font('Helvetica-Bold').fontSize(8.5).fillColor(colors.text).text(` ${relatorio.responsavel}`)

    if (filtrosAtivos.length > 0) {
      doc.y += 2
      doc
        .font('Helvetica-Bold')
        .fontSize(8)
        .fillColor(colors.muted)
        .text('Filtros:', MARGIN, doc.y, { continued: true })
      doc
        .font('Helvetica')
        .fontSize(8)
        .fillColor(colors.secondary)
        .text(` ${filtrosAtivos.join('  ·  ')}`, { width: pageWidth })
    }

    drawRule(doc, doc.y + 8, pageWidth, colors.hairline, 0.5)
    doc.y += 14

    // Indicadores do período
    drawSectionTitle(doc, 'Indicadores do período', pageWidth)
    const negociosCriados = relatorio.negociosCriadas ?? relatorio.oportunidadesCriadas ?? 0
    const negociosAbertos = relatorio.negociosAbertas ?? relatorio.oportunidadesAbertas ?? 0
    const negociosFechados = relatorio.negociosFechadas ?? relatorio.oportunidadesFechadas ?? 0
    const visualizacaoPerdas = relatorio.visualizacaoPerdas ?? 'tudo'
    const mostrarEstatisticasPerdas = visualizacaoPerdas !== 'sem_perdas'
    const mostrarEstatisticasComerciais = visualizacaoPerdas !== 'apenas_perdas'

    drawSummaryStrip(
      doc,
      [
        ...(mostrarEstatisticasComerciais ? [
          { label: 'Leads no período', value: relatorio.leadsNoPeriodo ?? 0, caption: 'cadastrados' },
          { label: 'Negócios criados', value: negociosCriados, caption: 'no período' },
          { label: 'Negócios abertos', value: negociosAbertos, caption: 'em andamento' },
          { label: 'Negócios fechados', value: negociosFechados, caption: 'concluídos' },
          { label: 'Taxa de conversão', value: `${relatorio.taxaConversao ?? 0}%`, caption: 'fechados / criados' },
        ] : []),
        ...(mostrarEstatisticasPerdas ? [
          { label: 'Negócios perdidos', value: relatorio.perdasNoPeriodo ?? 0, caption: 'no período' },
        ] : []),
      ],
      pageWidth
    )

    if (mostrarEstatisticasPerdas) {
      drawSectionTitle(doc, 'Perdas por período', pageWidth)
      const perdasCols = [
        { label: 'Período', x: MARGIN, width: pageWidth * 0.72, align: 'left' },
        { label: 'Quantidade', x: MARGIN + pageWidth * 0.72, width: pageWidth * 0.28, align: 'right' },
      ]
      const perdasPorPeriodo = relatorio.perdasPorPeriodo ?? []
      if (perdasPorPeriodo.length === 0) {
        doc.font('Helvetica').fontSize(8.5).fillColor(colors.muted)
          .text('Nenhuma perda no período selecionado.', MARGIN, doc.y)
        doc.y += 14
      } else {
        drawTableHeader(doc, perdasCols, pageWidth)
        perdasPorPeriodo.forEach((item) => {
          if (ensureSpace(doc, 24)) drawTableHeader(doc, perdasCols, pageWidth)
          const y = doc.y
          doc.font('Helvetica').fontSize(8.5).fillColor(colors.text)
            .text(item.periodo, perdasCols[0].x, y, { width: perdasCols[0].width })
          doc.font('Helvetica-Bold').fontSize(8.5).fillColor(colors.red)
            .text(String(item.quantidade), perdasCols[1].x, y, { width: perdasCols[1].width, align: 'right' })
          drawRule(doc, y + 16, pageWidth, colors.hairline, 0.4)
          doc.y = y + 20
        })
      }

      drawSectionTitle(doc, 'Perdas por motivo', pageWidth)
      const motivos = relatorio.perdasPorMotivo ?? []
      const motivoCols = [
        { label: 'Motivo', x: MARGIN, width: pageWidth * 0.58, align: 'left' },
        { label: 'Quantidade', x: MARGIN + pageWidth * 0.58, width: pageWidth * 0.22, align: 'right' },
        { label: 'Percentual', x: MARGIN + pageWidth * 0.80, width: pageWidth * 0.20, align: 'right' },
      ]
      if (motivos.length === 0) {
        doc.font('Helvetica').fontSize(8.5).fillColor(colors.muted)
          .text('Nenhum motivo de perda informado no período.', MARGIN, doc.y)
        doc.y += 14
      } else {
        drawTableHeader(doc, motivoCols, pageWidth)
        motivos.forEach((item) => {
          if (ensureSpace(doc, 24)) drawTableHeader(doc, motivoCols, pageWidth)
          const y = doc.y
          doc.font('Helvetica').fontSize(8.5).fillColor(colors.text)
            .text(item.motivo, motivoCols[0].x, y, { width: motivoCols[0].width - 6 })
          doc.text(String(item.quantidade), motivoCols[1].x, y, { width: motivoCols[1].width, align: 'right' })
          doc.text(`${item.percentual}%`, motivoCols[2].x, y, { width: motivoCols[2].width, align: 'right' })
          drawRule(doc, y + 16, pageWidth, colors.hairline, 0.4)
          doc.y = y + 20
        })
      }
    }

    if (mostrarEstatisticasComerciais) {
      // As grades de etapas e itens precisam de mais largura para preservar os cabeçalhos.
      doc.addPage({ size: 'A4', layout: 'landscape', margin: MARGIN })
      const analysisPageWidth = doc.page.width - MARGIN * 2
      const ensureLandscapeSpace = (neededHeight) => {
        const bottomLimit = doc.page.height - MARGIN - 24
        if (doc.y + neededHeight <= bottomLimit) return false
        doc.addPage({ size: 'A4', layout: 'landscape', margin: MARGIN })
        doc.y = MARGIN
        return true
      }
      const stages = relatorio.tempoMedioPorEtapa ?? []
      const drawStageHeader = (columns) => drawTableHeader(doc, columns, analysisPageWidth, {
        fillColor: colors.tableHeader,
        fontSize: 7,
      })

      drawSectionTitle(doc, 'Análise de gargalos por etapa', analysisPageWidth)
      if (stages.length === 0) {
        doc.font('Helvetica').fontSize(8.5).fillColor(colors.muted)
          .text('Não há etapas para exibir neste relatório.', MARGIN, doc.y)
        doc.y += 14
      } else {
        doc.font('Helvetica').fontSize(8).fillColor(colors.secondary)
          .text(`Gargalo: ${relatorio.etapaGargalo ?? '—'} · Volume = concluídos no período + itens no funil hoje. Tempos concluídos, avanço e perda consideram movimentações do período. Estagnação a partir de ${relatorio.limiteAlertaDias ?? 7} dias.`, MARGIN, doc.y, { width: analysisPageWidth })
        doc.y += 6
        const stageColumnSpecs = [
          ['Etapa', 0.13, 'left'],
          ['Volume', 0.055, 'right'],
          ['Concl.', 0.07, 'right'],
          ['Funil', 0.06, 'right'],
          ['Média', 0.065, 'right'],
          ['Mediana', 0.07, 'right'],
          ['Máximo', 0.065, 'right'],
          ['Média parada', 0.085, 'right'],
          ['Mediana parada', 0.085, 'right'],
          ['Máx. parada', 0.075, 'right'],
          [`≥ ${relatorio.limiteAlertaDias ?? 7}d`, 0.06, 'right'],
          ['Avanço n/%', 0.09, 'right'],
          ['Perda n/%', 0.09, 'right'],
        ]
        const stageCols = []
        let stageOffset = 0
        for (const [label, ratio, align] of stageColumnSpecs) {
          const width = analysisPageWidth * ratio
          stageCols.push({ label, x: MARGIN + stageOffset, width, align })
          stageOffset += width
        }
        const drawStageTableHeader = () => drawStageHeader(stageCols)
        drawStageTableHeader()
        const rowHeight = 24
        stages.forEach((item) => {
          if (ensureLandscapeSpace(rowHeight + 4)) drawStageTableHeader()
          const y = doc.y
          if (item.gargalo) {
            doc.save().fillColor(colors.bottleneckFill)
              .rect(MARGIN, y - 2, analysisPageWidth, rowHeight).fill().restore()
          }
          const values = [
            item.gargalo ? `${item.etapa} · GARGALO` : item.etapa,
            String(item.volume),
            String(item.concluidas),
            String(item.permanecemNelaHoje),
            item.tempoMedioFormatado,
            item.tempoMedianoFormatado,
            item.tempoMaximoFormatado,
            item.tempoMedioParadoFormatado,
            item.tempoMedianoParadoFormatado,
            item.tempoMaximoParadoFormatado,
            String(item.estagnados),
            `${item.avancaram} / ${item.taxaAvanco === null ? '—' : `${item.taxaAvanco}%`}`,
            `${item.perdidos} / ${item.taxaPerda === null ? '—' : `${item.taxaPerda}%`}`,
          ]
          values.forEach((value, index) => {
            const column = stageCols[index]
            doc.font(item.gargalo && index === 0 ? 'Helvetica-Bold' : 'Helvetica')
              .fontSize(7)
              .fillColor(item.gargalo ? colors.bottleneckText : colors.text)
              .text(value ?? '—', column.x, y + 4, {
                width: column.width - 5,
                align: column.align,
                lineBreak: false,
                ellipsis: true,
              })
          })
          if (!item.gargalo) drawRule(doc, y + rowHeight - 2, analysisPageWidth, colors.hairline, 0.4)
          doc.y = y + rowHeight
        })
      }

      const details = relatorio.detalhesPorItem ?? []
      ensureLandscapeSpace(72)
      drawSectionTitle(doc, 'Detalhamento por lead e negócio', analysisPageWidth)
      if (details.length === 0) {
        doc.font('Helvetica').fontSize(8.5).fillColor(colors.muted)
          .text('Nenhum lead ou negócio encontrado no período selecionado.', MARGIN, doc.y)
        doc.y += 14
      } else {
        const fixedColumns = [
          ['Tipo / item', 0.24, 'left'],
          ['Etapa atual', 0.14, 'left'],
          ['Tempo total', 0.08, 'right'],
          ['Tempo parado', 0.08, 'right'],
        ]
        const stageWidth = stages.length ? 0.46 / stages.length : 0
        const detailColumnSpecs = [
          ...fixedColumns,
          ...stages.map((stage) => [
            stage.etapa.replace(/ de /i, ' '),
            stageWidth,
            'right',
          ]),
        ]
        const detailCols = []
        let detailOffset = 0
        for (const [label, ratio, align] of detailColumnSpecs) {
          const width = analysisPageWidth * ratio
          detailCols.push({ label, x: MARGIN + detailOffset, width, align })
          detailOffset += width
        }
        const drawDetailTableHeader = () => drawTableHeader(doc, detailCols, analysisPageWidth, {
          fillColor: colors.tableHeader,
          fontSize: 7,
        })
        drawDetailTableHeader()
        const detailRowHeight = 24
        details.forEach((item, index) => {
          if (ensureLandscapeSpace(detailRowHeight + 4)) drawDetailTableHeader()
          const y = doc.y
          if (index % 2 === 1) {
            doc.save().fillColor('#f8fafc')
              .rect(MARGIN, y - 2, analysisPageWidth, detailRowHeight).fill().restore()
          }
          const leadFrioEmMapeamento = isLeadColdAtMapping(item, relatorio.limiteAlertaDias ?? 7)
          const values = [
            item.etapaAtual,
            item.totalFormatado,
            item.paradoFormatado,
            ...stages.map((stage) => item.porEtapa?.[stage.etapa]?.formatado ?? '—'),
          ]
          const itemColumn = detailCols[0]
          doc.font('Helvetica').fontSize(6.2).fillColor(colors.muted)
            .text(item.tipo.toUpperCase(), itemColumn.x, y + 1, {
              width: itemColumn.width - 5,
              lineBreak: false,
              ellipsis: true,
            })
          if (leadFrioEmMapeamento) {
            const typeWidth = doc.widthOfString(item.tipo.toUpperCase())
            drawColdBadge(doc, itemColumn.x + typeWidth + 5, y)
          }
          doc.font('Helvetica-Bold').fontSize(7.2).fillColor(colors.text)
            .text(item.nome, itemColumn.x, y + 11, {
              width: itemColumn.width - 5,
              lineBreak: false,
              ellipsis: true,
            })
          values.forEach((value, valueIndex) => {
            const columnIndex = valueIndex + 1
            const column = detailCols[columnIndex]
            doc.font('Helvetica')
              .fontSize(7.2)
              .fillColor(colors.text)
              .text(value ?? '—', column.x, y + 7, {
                width: column.width - 5,
                align: column.align,
                lineBreak: false,
                ellipsis: true,
              })
          })
          drawRule(doc, y + detailRowHeight - 2, analysisPageWidth, colors.hairline, 0.4)
          doc.y = y + detailRowHeight
        })
      }

      if (relatorio.metas?.metas?.length || relatorio.termometroMej) {
        doc.addPage({ size: 'A4', layout: 'portrait', margin: MARGIN })
        doc.y = MARGIN
      }

    // Metas comerciais
    if (relatorio.metas?.metas?.length) {
      drawSectionTitle(doc, 'Metas comerciais no período', pageWidth)
      const metaCols = [
        { label: 'Vendedor', x: MARGIN, width: pageWidth * 0.25, align: 'left' },
        { label: 'Meta', x: MARGIN + pageWidth * 0.25, width: pageWidth * 0.27, align: 'left' },
        { label: 'Período', x: MARGIN + pageWidth * 0.52, width: pageWidth * 0.20, align: 'left' },
        { label: 'Realizado / Alvo', x: MARGIN + pageWidth * 0.72, width: pageWidth * 0.16, align: 'right' },
        { label: 'Progresso', x: MARGIN + pageWidth * 0.88, width: pageWidth * 0.12, align: 'right' },
      ]

      drawTableHeader(doc, metaCols, pageWidth)
      const rowHeight = 21
      relatorio.metas.metas.forEach((item) => {
        if (ensureSpace(doc, rowHeight + 4)) {
          drawTableHeader(doc, metaCols, pageWidth)
        }
        const y = doc.y
        const periodoStr =
          item.periodoInicio && item.periodoFim
            ? `${formatDateBr(item.periodoInicio)} a ${formatDateBr(item.periodoFim)}`
            : '-'

        doc
          .font('Helvetica-Bold')
          .fontSize(8.5)
          .fillColor(colors.text)
          .text(item.usuarioNome, metaCols[0].x, y + 2, { width: metaCols[0].width - 6, lineBreak: false, ellipsis: true })
        doc
          .font('Helvetica')
          .fontSize(8)
          .fillColor(colors.secondary)
          .text(item.tipoLabel, metaCols[1].x, y + 2, { width: metaCols[1].width - 6, lineBreak: false, ellipsis: true })
        doc
          .font('Helvetica')
          .fontSize(7.5)
          .fillColor(colors.muted)
          .text(periodoStr, metaCols[2].x, y + 3, { width: metaCols[2].width - 6, lineBreak: false, ellipsis: true })
        doc
          .font('Helvetica')
          .fontSize(8.5)
          .fillColor(colors.text)
          .text(`${item.valorRealizado} / ${item.valorAlvo}`, metaCols[3].x, y + 2, {
            width: metaCols[3].width,
            align: 'right',
            lineBreak: false,
          })
        doc
          .font('Helvetica-Bold')
          .fontSize(8.5)
          .fillColor(colors.text)
          .text(`${item.progressoPercentual}%`, metaCols[4].x, y + 2, {
            width: metaCols[4].width,
            align: 'right',
            lineBreak: false,
          })

        drawRule(doc, y + rowHeight - 2, pageWidth, colors.hairline, 0.4)
        doc.y = y + rowHeight
      })
    }

    // Termômetro MEJ
    if (relatorio.termometroMej) {
      const tm = relatorio.termometroMej
      drawSectionTitle(doc, `Termômetro MEJ · Faturamento ${tm.ano}`, pageWidth)

      if (!tm.disponivel) {
        doc
          .font('Helvetica')
          .fontSize(8.5)
          .fillColor(colors.muted)
          .text('Nenhuma leitura do Portal Brasil Júnior foi salva até o momento.', MARGIN, doc.y)
        doc.y += 14
      } else {
        const percentualNum = Number(tm.percentual ?? 0)
        const percentualText = `${percentualNum.toFixed(1).replace('.', ',')}%`

        drawSummaryStrip(
          doc,
          [
            { label: 'Faturamento alcançado', value: tm.alcancadoFormatado, caption: 'Portal Brasil Júnior' },
            { label: 'Meta anual', value: tm.metaFormatada, caption: `exercício ${tm.ano}` },
            { label: 'Gap para a meta', value: tm.gapFormatado, caption: 'restante' },
            { label: 'Percentual atingido', value: percentualText, caption: 'da meta anual' },
          ],
          pageWidth
        )

        doc
          .font('Helvetica')
          .fontSize(7.5)
          .fillColor(colors.muted)
          .text(`Última atualização: ${formatDateTimeBr(tm.coletadoEm)}`, MARGIN, doc.y)
        doc.y += 10
      }
    }
    }

    // Rodapé em todas as páginas
    const range = doc.bufferedPageRange()
    for (let index = range.start; index < range.start + range.count; index += 1) {
      doc.switchToPage(index)
      const prevBottom = doc.page.margins.bottom
      doc.page.margins.bottom = 0
      const footerPageWidth = doc.page.width - MARGIN * 2
      const footerY = doc.page.height - 28
      drawRule(doc, footerY - 8, footerPageWidth, colors.hairline, 0.5)
      doc
        .font('Helvetica')
        .fontSize(7.5)
        .fillColor(colors.muted)
        .text('CRM CompAct.Jr · Relatório Comercial', MARGIN, footerY, {
          width: footerPageWidth / 2,
          lineBreak: false,
        })
        .text(`Página ${index + 1} de ${range.count}`, MARGIN + footerPageWidth / 2, footerY, {
          width: footerPageWidth / 2,
          align: 'right',
          lineBreak: false,
        })
      doc.page.margins.bottom = prevBottom
    }

    doc.end()
  })
