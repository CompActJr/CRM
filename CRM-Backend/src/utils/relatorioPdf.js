import PDFDocument from 'pdfkit'

const MARGIN = 44

const colors = {
  text: '#0f172a',
  secondary: '#334155',
  muted: '#64748b',
  rule: '#cbd5e1',
  hairline: '#e2e8f0',
  red: '#dc2626',
  redSoft: '#fee2e2',
  amber: '#c2410c',
  tableHeader: '#eff6ff',
  bottleneckBg: '#eff6ff',
  bottleneckBorder: '#bfdbfe',
  bottleneckAccent: '#2563eb',
  bottleneckText: '#1d4ed8',
  coldBadgeFill: '#fff7ed',
  coldBadgeText: '#c2410c',
  legendBg: '#f8fafc',
}

const isLeadColdAtMapping = (item, alertDays) => (
  item.tipo === 'Lead'
  && item.etapaAtual?.trim().toLocaleLowerCase('pt-BR') === 'mapeamento'
  && (item.porEtapa?.Mapeamento?.dias ?? 0) >= alertDays
)

const drawBadge = (doc, label, x, y, { fill, textColor, width = 34, fontSize = 5.5, height = 10 } = {}) => {
  doc.save()
    .roundedRect(x, y, width, height, 3.5)
    .fill(fill)
  doc.font('Helvetica-Bold').fontSize(fontSize).fillColor(textColor)
    .text(label, x, y + (height - fontSize) / 2 - 0.5, { width, align: 'center', lineBreak: false })
  doc.restore()
}

const drawColdBadge = (doc, x, y) =>
  drawBadge(doc, 'FRIO', x, y, {
    fill: colors.coldBadgeFill,
    textColor: colors.coldBadgeText,
    width: 24,
  })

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
  if (!items || items.length === 0) return

  const maxPerRow = items.length > 5 ? 4 : items.length
  const rows = []
  for (let i = 0; i < items.length; i += maxPerRow) {
    rows.push(items.slice(i, i + maxPerRow))
  }

  rows.forEach((rowItems, rowIndex) => {
    const colWidth = pageWidth / rowItems.length
    const innerWidth = Math.max(40, colWidth - 10)

    const measured = rowItems.map((item) => {
      const valueStr = String(item.value ?? '0')
      const valueFontSize = valueStr.length > 22 ? 10.5 : valueStr.length > 12 ? 12 : 15

      doc.font('Helvetica').fontSize(7.5)
      const labelHeight = doc.heightOfString(String(item.label ?? ''), { width: innerWidth })

      doc.font('Helvetica-Bold').fontSize(valueFontSize)
      const valueHeight = doc.heightOfString(valueStr, { width: innerWidth })

      let captionHeight = 0
      if (item.caption) {
        doc.font('Helvetica').fontSize(7)
        captionHeight = doc.heightOfString(String(item.caption), { width: innerWidth })
      }

      return { item, valueStr, valueFontSize, labelHeight, valueHeight, captionHeight }
    })

    const maxLabelH = Math.max(10, ...measured.map((m) => m.labelHeight))
    const maxValueH = Math.max(16, ...measured.map((m) => m.valueHeight))
    const maxCaptionH = Math.max(0, ...measured.map((m) => m.captionHeight))
    const valueOffset = maxLabelH + 4
    const captionOffset = valueOffset + maxValueH + 3
    const stripHeight = captionOffset + (maxCaptionH > 0 ? maxCaptionH + 6 : 4)

    ensureSpace(doc, stripHeight + 8)
    const startY = doc.y

    measured.forEach((m, index) => {
      const x = MARGIN + index * colWidth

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
        .text(m.item.label, x, startY, { width: innerWidth })

      doc
        .font('Helvetica-Bold')
        .fontSize(m.valueFontSize)
        .fillColor(colors.text)
        .text(m.valueStr, x, startY + valueOffset, { width: innerWidth })

      if (m.item.caption) {
        doc
          .font('Helvetica')
          .fontSize(7)
          .fillColor(colors.muted)
          .text(m.item.caption, x, startY + captionOffset, { width: innerWidth })
      }
    })

    drawRule(
      doc,
      startY + stripHeight,
      pageWidth,
      colors.hairline,
      rowIndex === rows.length - 1 ? 0.5 : 0.4
    )
    doc.y = startY + stripHeight + (rowIndex === rows.length - 1 ? 6 : 8)
  })
}

const buildColumns = (specs, totalWidth) => {
  let offset = 0
  return specs.map(([label, ratio, align = 'left']) => {
    const width = totalWidth * ratio
    const column = { label, x: MARGIN + offset, width, align }
    offset += width
    return column
  })
}

const drawTableHeader = (
  doc,
  columns,
  pageWidth,
  { fillColor = null, fontSize = 7.5, allowWrap = false } = {}
) => {
  const headerY = doc.y
  doc.font('Helvetica-Bold').fontSize(fontSize)
  const textHeight = allowWrap
    ? Math.max(
        11,
        ...columns.map((col) =>
          doc.heightOfString(col.label.toUpperCase(), { width: Math.max(12, col.width - 5) })
        )
      )
    : 11
  const boxHeight = textHeight + 7

  if (fillColor) {
    doc.save().fillColor(fillColor).rect(MARGIN, headerY - 3, pageWidth, boxHeight).fill().restore()
  }

  columns.forEach((col) => {
    const padLeft = col.padLeft ?? 0
    doc
      .font('Helvetica-Bold')
      .fontSize(fontSize)
      .fillColor(colors.muted)
      .text(col.label.toUpperCase(), col.x + padLeft, headerY, {
        width: Math.max(12, col.width - 7 - padLeft),
        align: col.align || 'left',
        lineBreak: allowWrap,
      })
  })

  const ruleY = headerY + textHeight + 4
  drawRule(doc, ruleY, pageWidth, colors.rule, 0.75)
  doc.y = ruleY + 6
}

const drawGenericTable = (doc, { title, subtitle, emptyMessage, columnSpecs, rows, pageWidth, ensurePageSpace }) => {
  drawSectionTitle(doc, title, pageWidth)
  if (subtitle) {
    doc.font('Helvetica').fontSize(7.5).fillColor(colors.muted)
      .text(subtitle, MARGIN, doc.y, { width: pageWidth })
    doc.y += 4
  }
  if (!rows || rows.length === 0) {
    doc.font('Helvetica').fontSize(8.5).fillColor(colors.muted)
      .text(emptyMessage, MARGIN, doc.y)
    doc.y += 14
    return
  }

  const cols = buildColumns(columnSpecs, pageWidth)
  const drawHeader = () => drawTableHeader(doc, cols, pageWidth, {
    fillColor: colors.tableHeader,
    fontSize: 7.2,
    allowWrap: true,
  })
  drawHeader()

  const rowHeight = 19
  rows.forEach((values, rowIndex) => {
    if (ensurePageSpace(rowHeight + 3)) drawHeader()
    const y = doc.y
    if (rowIndex % 2 === 1) {
      doc.save().fillColor('#f8fafc').rect(MARGIN, y - 2, pageWidth, rowHeight).fill().restore()
    }
    values.forEach((value, idx) => {
      const col = cols[idx]
      doc.font(idx === 0 ? 'Helvetica-Bold' : 'Helvetica')
        .fontSize(7.8)
        .fillColor(colors.text)
        .text(value ?? '—', col.x + (idx === 0 ? 4 : 0), y + 3, {
          width: col.width - 7,
          align: col.align,
          lineBreak: false,
          ellipsis: true,
        })
    })
    drawRule(doc, y + rowHeight - 2, pageWidth, colors.hairline, 0.4)
    doc.y = y + rowHeight
  })
  doc.y += 6
}

const drawPerdasSection = (doc, relatorio, pageWidth) => {
  const perdasComValor = (relatorio.perdasPorPeriodo ?? []).filter((item) => item.quantidade > 0)
  const motivos = relatorio.perdasPorMotivo ?? []
  const analise = relatorio.analiseDesqualificacoes ?? null
  const ensurePortraitSpace = (needed) => ensureSpace(doc, needed)

  if (perdasComValor.length === 0 && motivos.length === 0) {
    drawSectionTitle(doc, 'Perdas e desqualificações no período', pageWidth)
    doc.font('Helvetica').fontSize(8.5).fillColor(colors.muted)
      .text('Nenhuma perda ou desqualificação registrada no período selecionado.', MARGIN, doc.y)
    doc.y += 14
    return
  }

  drawSectionTitle(doc, 'Perdas e desqualificações por período', pageWidth)
  if (perdasComValor.length === 0) {
    doc.font('Helvetica').fontSize(8.5).fillColor(colors.muted)
      .text('Nenhum registro nos intervalos do período.', MARGIN, doc.y)
    doc.y += 14
  } else {
    const totalPerdas = perdasComValor.reduce((sum, item) => sum + item.quantidade, 0)
    const maxPerda = Math.max(1, ...perdasComValor.map((item) => item.quantidade))
    const perdasCols = buildColumns(
      [
        ['Período', 0.28, 'left'],
        ['Leads', 0.13, 'right'],
        ['Negócios', 0.13, 'right'],
        ['Total', 0.12, 'right'],
        ['% total', 0.12, 'right'],
        ['Proporção', 0.22, 'left'],
      ],
      pageWidth
    )
    perdasCols[5].padLeft = 10
    drawTableHeader(doc, perdasCols, pageWidth)
    perdasComValor.forEach((item) => {
      if (ensureSpace(doc, 24)) drawTableHeader(doc, perdasCols, pageWidth)
      const y = doc.y
      const percentual = totalPerdas > 0 ? ((item.quantidade / totalPerdas) * 100).toFixed(1).replace('.', ',') : '0,0'
      doc.font('Helvetica').fontSize(8.5).fillColor(colors.text)
        .text(item.periodo, perdasCols[0].x, y, { width: perdasCols[0].width - 6 })
      doc.font('Helvetica').fontSize(8.5).fillColor(colors.secondary)
        .text(String(item.leads ?? 0), perdasCols[1].x, y, { width: perdasCols[1].width - 7, align: 'right' })
      doc.text(String(item.negocios ?? item.quantidade), perdasCols[2].x, y, { width: perdasCols[2].width - 7, align: 'right' })
      doc.font('Helvetica-Bold').fontSize(8.5).fillColor(colors.red)
        .text(String(item.quantidade), perdasCols[3].x, y, { width: perdasCols[3].width - 7, align: 'right' })
      doc.font('Helvetica').fontSize(8.5).fillColor(colors.secondary)
        .text(`${percentual}%`, perdasCols[4].x, y, { width: perdasCols[4].width - 7, align: 'right' })

      const barX = perdasCols[5].x + 10
      const barWidth = Math.max(24, perdasCols[5].width - 14)
      const barY = y + 3
      doc.save().roundedRect(barX, barY, barWidth, 5, 2.5).fill(colors.redSoft)
      doc.roundedRect(barX, barY, Math.max(4, barWidth * (item.quantidade / maxPerda)), 5, 2.5).fill(colors.red)
      doc.restore()

      drawRule(doc, y + 16, pageWidth, colors.hairline, 0.4)
      doc.y = y + 20
    })
  }

  if (analise) {
    drawSectionTitle(doc, 'Análise de desqualificações e perdas', pageWidth)
    drawSummaryStrip(
      doc,
      [
        {
          label: 'Total geral',
          value: analise.total ?? 0,
          caption: `${analise.totalLeads ?? 0} leads · ${analise.totalNegocios ?? 0} negócios`,
        },
        {
          label: 'Motivo líder (Leads)',
          value: analise.principalMotivoLeads?.motivo ?? '—',
          caption: analise.principalMotivoLeads
            ? `${analise.principalMotivoLeads.quantidade} (${analise.principalMotivoLeads.percentual}%)`
            : 'sem ocorrências',
        },
        {
          label: 'Etapa mais crítica',
          value: analise.etapaCritica?.etapa ?? '—',
          caption: analise.etapaCritica
            ? `${analise.etapaCritica.total} (${analise.etapaCritica.percentual}%)`
            : 'sem ocorrências',
        },
        {
          label: 'Valor perdido (Negócios)',
          value: analise.valorPerdidoEstimadoFormatado ?? 'R$ 0,00',
          caption: 'soma estimada',
        },
      ],
      pageWidth
    )

    if (analise.porEtapa?.length > 0) {
      drawGenericTable(doc, {
        title: 'Perdas e desqualificações por etapa do funil',
        subtitle: 'Etapa em que o lead ou negócio estava no momento da perda/desqualificação.',
        emptyMessage: 'Sem dados por etapa.',
        pageWidth,
        ensurePageSpace: ensurePortraitSpace,
        columnSpecs: [
          ['Etapa', 0.25, 'left'],
          ['Leads', 0.11, 'right'],
          ['Negócios', 0.13, 'right'],
          ['Total', 0.11, 'right'],
          ['%', 0.10, 'right'],
          ['Principal motivo', 0.30, 'left'],
        ],
        rows: analise.porEtapa.map((item) => [
          item.etapa,
          String(item.leads),
          String(item.negocios),
          String(item.total),
          `${item.percentual}%`,
          item.principalMotivo ?? '—',
        ]),
      })
    }
  }

  drawGenericTable(doc, {
    title: 'Motivos de desqualificação e perda',
    subtitle: 'Distribuição unificada de desqualificações de leads e perdas de negócios.',
    emptyMessage: 'Nenhum motivo de perda ou desqualificação informado no período.',
    pageWidth,
    ensurePageSpace: ensurePortraitSpace,
    columnSpecs: [
      ['Motivo', 0.33, 'left'],
      ['Leads', 0.11, 'right'],
      ['Negócios', 0.13, 'right'],
      ['Total', 0.11, 'right'],
      ['%', 0.10, 'right'],
      ['Etapa principal', 0.22, 'left'],
    ],
    rows: motivos.map((item) => [
      item.motivo,
      String(item.leads ?? 0),
      String(item.negocios ?? item.quantidade),
      String(item.quantidade),
      `${item.percentual}%`,
      item.etapaPrincipal ?? '—',
    ]),
  })
}

const drawBottleneckCallout = (doc, gargaloStage, alertDays, pageWidth) => {
  if (!gargaloStage) return
  const boxHeight = 32
  const y = doc.y
  doc.save()
    .roundedRect(MARGIN, y, pageWidth, boxHeight, 4)
    .fillAndStroke(colors.bottleneckBg, colors.bottleneckBorder)
  doc.rect(MARGIN, y, 3, boxHeight).fill(colors.bottleneckAccent)
  doc.restore()

  doc.font('Helvetica-Bold').fontSize(8.2).fillColor(colors.bottleneckText)
    .text(`ETAPA GARGALO IDENTIFICADA: ${gargaloStage.etapa}`, MARGIN + 12, y + 5, {
      width: pageWidth - 20,
      lineBreak: false,
      ellipsis: true,
    })

  const taxaPerda = gargaloStage.taxaPerda === null ? '—' : `${gargaloStage.taxaPerda}%`
  const summaryLine = [
    `No funil hoje: ${gargaloStage.permanecemNelaHoje}`,
    `Estagnados (>= ${alertDays}d): ${gargaloStage.estagnados}`,
    `Média parada: ${gargaloStage.tempoMedioParadoFormatado}`,
    `Média concluída: ${gargaloStage.tempoMedioFormatado}`,
    `Taxa de perda: ${taxaPerda}`,
  ].join('  ·  ')

  doc.font('Helvetica').fontSize(7.6).fillColor(colors.secondary)
    .text(summaryLine, MARGIN + 12, y + 18, {
      width: pageWidth - 20,
      lineBreak: false,
      ellipsis: true,
    })

  doc.y = y + boxHeight + 7
}

const drawStageSubtable = (
  doc,
  { title, subtitle, stages, columnSpecs, getValues, getCellStyle, pageWidth, ensurePageSpace }
) => {
  ensurePageSpace(72)
  doc.font('Helvetica-Bold').fontSize(8.8).fillColor(colors.text)
    .text(title, MARGIN, doc.y, { width: pageWidth })
  if (subtitle) {
    doc.font('Helvetica').fontSize(7.5).fillColor(colors.muted)
      .text(subtitle, MARGIN, doc.y + 1, { width: pageWidth })
  }
  doc.y += 4

  const cols = buildColumns(columnSpecs, pageWidth)
  const drawHeader = () => drawTableHeader(doc, cols, pageWidth, {
    fillColor: colors.tableHeader,
    fontSize: 7.2,
    allowWrap: true,
  })
  drawHeader()

  const rowHeight = 19
  stages.forEach((item) => {
    if (ensurePageSpace(rowHeight + 3)) drawHeader()
    const y = doc.y
    if (item.gargalo) {
      doc.save()
        .fillColor(colors.bottleneckBg)
        .rect(MARGIN, y - 2, pageWidth, rowHeight)
        .fill()
        .fillColor(colors.bottleneckAccent)
        .rect(MARGIN, y - 2, 2.5, rowHeight)
        .fill()
        .restore()
    }

    const values = getValues(item)
    values.forEach((value, index) => {
      const column = cols[index]
      const style = getCellStyle?.(item, index) ?? {}
      const font = style.font ?? (index === 0 || item.gargalo ? 'Helvetica-Bold' : 'Helvetica')
      const color = style.color ?? (item.gargalo && index === 0 ? colors.bottleneckText : colors.text)

      if (index === 0 && item.gargalo) {
        const badgeWidth = 36
        const maxNameWidth = Math.max(24, column.width - badgeWidth - 10)
        doc.font(font).fontSize(7.8).fillColor(color)
        const textWidth = Math.min(doc.widthOfString(String(value ?? '—')), maxNameWidth)
        doc.text(value ?? '—', column.x + 5, y + 3, {
          width: maxNameWidth,
          align: 'left',
          lineBreak: false,
          ellipsis: true,
        })
        drawBadge(doc, 'GARGALO', column.x + 5 + textWidth + 5, y + 2.5, {
          fill: colors.bottleneckAccent,
          textColor: '#ffffff',
          width: badgeWidth,
          height: 10,
        })
        return
      }

      doc.font(font).fontSize(7.8).fillColor(color)
        .text(value ?? '—', column.x + (index === 0 ? 5 : 0), y + 3, {
          width: column.width - 7,
          align: column.align,
          lineBreak: false,
          ellipsis: true,
        })
    })

    drawRule(doc, y + rowHeight - 2, pageWidth, item.gargalo ? colors.bottleneckBorder : colors.hairline, 0.4)
    doc.y = y + rowHeight
  })

  doc.y += 4
}

const drawBottleneckLegend = (doc, alertDays, pageWidth, ensurePageSpace) => {
  const leftItems = [
    ['Volume', 'itens que concluíram a etapa no período + itens nela hoje.'],
    ['Concluídos', 'passagens finalizadas pela etapa dentro do período.'],
    ['Média / Mediana / Máximo', 'duração apenas das passagens concluídas no período.'],
    ['Avanço (n / %)', 'itens do volume que avançaram à próxima etapa e percentual.'],
    ['Perda (n / %)', 'itens do volume perdidos ou desqualificados nessa etapa.'],
  ]
  const rightItems = [
    ['No funil hoje', 'leads e negócios ativos atualmente nesta etapa (visão de agora).'],
    ['Média / Mediana / Máx. parado', 'tempo de espera dos itens ativos que ainda estão na etapa.'],
    [`Estagnados (>= ${alertDays}d)`, `itens ativos hoje na etapa há ${alertDays} dias ou mais.`],
    ['Gargalo', 'etapa não terminal com maior índice de tempo, acúmulo e perda.'],
    ['— (traço)', 'indica ausência de movimentações ou histórico para o cálculo.'],
  ]

  const padding = 8
  const colGap = 18
  const colWidth = (pageWidth - padding * 2 - colGap) / 2
  const measureColumnHeight = (entries) => {
    doc.font('Helvetica-Bold').fontSize(7)
    return entries.reduce((total, [term, desc]) => (
      total + doc.heightOfString(`${term}: ${desc}`, { width: colWidth }) + 2
    ), 0)
  }

  const contentHeight = Math.max(measureColumnHeight(leftItems), measureColumnHeight(rightItems))
  const boxHeight = contentHeight + 21
  ensurePageSpace(boxHeight + 4)

  const boxY = doc.y
  doc.save()
    .roundedRect(MARGIN, boxY, pageWidth, boxHeight, 4)
    .fillAndStroke(colors.legendBg, colors.hairline)
    .restore()

  doc.font('Helvetica-Bold').fontSize(7.5).fillColor(colors.text)
    .text('LEGENDA DAS COLUNAS', MARGIN + padding, boxY + 6, { width: pageWidth - padding * 2 })

  const drawColumn = (entries, x) => {
    let cursorY = boxY + 17
    entries.forEach(([term, desc]) => {
      const lineText = `${term}: ${desc}`
      doc.font('Helvetica-Bold').fontSize(7).fillColor(colors.text)
        .text(`${term}:`, x, cursorY, { width: colWidth, continued: true })
      doc.font('Helvetica').fontSize(7).fillColor(colors.secondary)
        .text(` ${desc}`, { width: colWidth })
      cursorY += doc.heightOfString(lineText, { width: colWidth }) + 2
    })
  }

  drawColumn(leftItems, MARGIN + padding)
  drawColumn(rightItems, MARGIN + padding + colWidth + colGap)
  doc.y = boxY + boxHeight + 6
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
          { label: 'Leads desqualificados', value: relatorio.desqualificacoesNoPeriodo ?? 0, caption: 'no funil' },
        ] : []),
      ],
      pageWidth
    )

    if (mostrarEstatisticasPerdas) {
      drawPerdasSection(doc, relatorio, pageWidth)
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
      const alertDays = relatorio.limiteAlertaDias ?? 7

      drawSectionTitle(doc, 'Análise de gargalos por etapa', analysisPageWidth)
      if (stages.length === 0) {
        doc.font('Helvetica').fontSize(8.5).fillColor(colors.muted)
          .text('Não há etapas para exibir neste relatório.', MARGIN, doc.y)
        doc.y += 14
      } else {
        const gargaloStage = stages.find((stage) => stage.gargalo) ?? null
        drawBottleneckCallout(doc, gargaloStage, alertDays, analysisPageWidth)

        drawStageSubtable(doc, {
          title: '1. Fluxo e conversão no período',
          subtitle: 'Passagens concluídas, volume movimentado, avanço para a etapa seguinte e perdas registradas no período.',
          stages,
          pageWidth: analysisPageWidth,
          ensurePageSpace: ensureLandscapeSpace,
          columnSpecs: [
            ['Etapa', 0.22, 'left'],
            ['Volume', 0.09, 'right'],
            ['Concluídos', 0.10, 'right'],
            ['Média', 0.10, 'right'],
            ['Mediana', 0.10, 'right'],
            ['Máximo', 0.10, 'right'],
            ['Avanço (n / %)', 0.145, 'right'],
            ['Perda (n / %)', 0.145, 'right'],
          ],
          getValues: (item) => [
            item.etapa,
            String(item.volume),
            String(item.concluidas),
            item.tempoMedioFormatado,
            item.tempoMedianoFormatado,
            item.tempoMaximoFormatado,
            `${item.avancaram} / ${item.taxaAvanco === null ? '—' : `${item.taxaAvanco}%`}`,
            `${item.perdidos} / ${item.taxaPerda === null ? '—' : `${item.taxaPerda}%`}`,
          ],
        })

        drawStageSubtable(doc, {
          title: '2. Permanência atual no funil (itens parados hoje)',
          subtitle: `Retrato em tempo real dos itens que ainda estão em cada etapa hoje (alerta de estagnação a partir de ${alertDays} dias).`,
          stages,
          pageWidth: analysisPageWidth,
          ensurePageSpace: ensureLandscapeSpace,
          columnSpecs: [
            ['Etapa', 0.30, 'left'],
            ['No funil hoje', 0.14, 'right'],
            ['Média parado', 0.14, 'right'],
            ['Mediana parado', 0.14, 'right'],
            ['Máx. parado', 0.14, 'right'],
            [`Estagnados (>= ${alertDays}d)`, 0.14, 'right'],
          ],
          getValues: (item) => [
            item.etapa,
            String(item.permanecemNelaHoje),
            item.tempoMedioParadoFormatado,
            item.tempoMedianoParadoFormatado,
            item.tempoMaximoParadoFormatado,
            String(item.estagnados),
          ],
          getCellStyle: (item, index) => (
            index === 5 && item.estagnados > 0
              ? { font: 'Helvetica-Bold', color: colors.amber }
              : {}
          ),
        })

        drawBottleneckLegend(doc, alertDays, analysisPageWidth, ensureLandscapeSpace)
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
        const detailCols = buildColumns(
          [
            ...fixedColumns,
            ...stages.map((stage) => [
              stage.etapa.replace(/ de /i, ' '),
              stageWidth,
              'right',
            ]),
          ],
          analysisPageWidth
        )
        const drawDetailTableHeader = () => drawTableHeader(doc, detailCols, analysisPageWidth, {
          fillColor: colors.tableHeader,
          fontSize: 6.8,
          allowWrap: true,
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

      doc.addPage({ size: 'A4', layout: 'portrait', margin: MARGIN })
      doc.y = MARGIN

      const ensurePortrait = (needed) => ensureSpace(doc, needed)

      drawGenericTable(doc, {
        title: 'Conversão por origem do mapeamento',
        subtitle: 'Desempenho dos leads cadastrados no período por origem até Diagnóstico, Negócio e Fechamento.',
        emptyMessage: 'Nenhum lead cadastrado no período para agrupar por origem.',
        pageWidth,
        ensurePageSpace: ensurePortrait,
        columnSpecs: [
          ['Origem', 0.25, 'left'],
          ['Leads', 0.10, 'right'],
          ['Diagnóstico', 0.16, 'right'],
          ['Negócio', 0.16, 'right'],
          ['Fechados', 0.16, 'right'],
          ['Desqual./Perd.', 0.17, 'right'],
        ],
        rows: (relatorio.conversaoPorOrigem ?? []).map((item) => [
          item.origem,
          String(item.totalLeads),
          `${item.chegaramDiagnostico} (${item.taxaDiagnostico}%)`,
          `${item.viraramNegocio} (${item.taxaNegocio}%)`,
          `${item.fechados} (${item.taxaConversao}%)`,
          String(item.perdidosDesqualificados),
        ]),
      })

      drawGenericTable(doc, {
        title: 'Conversão por canal — Entrada de Contato',
        subtitle: 'Efetividade da abordagem inicial para levar leads ao Diagnóstico e ao Fechamento.',
        emptyMessage: 'Nenhuma passagem registrada em Entrada de Contato no período.',
        pageWidth,
        ensurePageSpace: ensurePortrait,
        columnSpecs: [
          ['Canal', 0.25, 'left'],
          ['Abord.', 0.10, 'right'],
          ['S/ ret.', 0.10, 'right'],
          ['Diagnóstico', 0.18, 'right'],
          ['Negócio', 0.18, 'right'],
          ['Fechados', 0.19, 'right'],
        ],
        rows: (relatorio.conversaoPorCanalProspeccao?.porEntradaContato ?? []).map((item) => [
          item.canal,
          String(item.total),
          String(item.semRetorno),
          `${item.avancaramDiagnostico} (${item.taxaDiagnostico}%)`,
          `${item.viraramNegocio} (${item.taxaNegocio}%)`,
          `${item.fechados} (${item.taxaConversao}%)`,
        ]),
      })

      drawGenericTable(doc, {
        title: 'Conversão por canal — Prospecção no Diagnóstico',
        subtitle: 'Canais usados na marcação do Diagnóstico que mais avançam para Negócio e Fechamento.',
        emptyMessage: 'Nenhuma passagem registrada em Diagnóstico no período.',
        pageWidth,
        ensurePageSpace: ensurePortrait,
        columnSpecs: [
          ['Canal', 0.30, 'left'],
          ['Diagnósticos', 0.15, 'right'],
          ['Viraram Negócio', 0.20, 'right'],
          ['Fechados', 0.20, 'right'],
          ['Perd./Desqual.', 0.15, 'right'],
        ],
        rows: (relatorio.conversaoPorCanalProspeccao?.porDiagnostico ?? []).map((item) => [
          item.canal,
          String(item.total),
          `${item.viraramNegocio} (${item.taxaNegocio}%)`,
          `${item.fechados} (${item.taxaConversao}%)`,
          String(item.perdidosDesqualificados),
        ]),
      })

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
