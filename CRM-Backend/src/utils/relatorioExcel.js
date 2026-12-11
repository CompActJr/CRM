import ExcelJS from 'exceljs'

const Styles = {
  titleFill: 'FF1E40AF',
  titleFont: 'FFFFFFFF',
  subtitleFill: 'FFEFF6FF',
  sectionFill: 'FFE2E8F0',
  sectionFont: 'FF1E293B',
  headerFill: 'FFF8FAFC',
  zebraFill: 'FFF8FAFC',
  bottleneckFill: 'FF2563EB',
  bottleneckFont: 'FFFFFFFF',
  borderColor: 'FF94A3B8',
  fontName: 'Calibri',
}

const formatDateBr = (isoDate) => {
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

const isLeadColdAtMapping = (item, alertDays) => (
  item.tipo === 'Lead'
  && item.etapaAtual?.trim().toLocaleLowerCase('pt-BR') === 'mapeamento'
  && (item.porEtapa?.Mapeamento?.dias ?? 0) >= alertDays
)

const applyBorder = (cell) => {
  cell.border = {
    top: { style: 'thin', color: { argb: Styles.borderColor } },
    left: { style: 'thin', color: { argb: Styles.borderColor } },
    bottom: { style: 'thin', color: { argb: Styles.borderColor } },
    right: { style: 'thin', color: { argb: Styles.borderColor } },
  }
}

const forEachCellInRange = (sheet, rowNumber, fromCol, toCol, callback) => {
  for (let col = fromCol; col <= toCol; col += 1) {
    callback(sheet.getRow(rowNumber).getCell(col), col)
  }
}

const mergeAndStyleRow = (sheet, rowNumber, fromCol, toCol, value, style) => {
  sheet.mergeCells(rowNumber, fromCol, rowNumber, toCol)
  const cell = sheet.getRow(rowNumber).getCell(fromCol)
  cell.value = value
  style(cell)
  forEachCellInRange(sheet, rowNumber, fromCol, toCol, (target) => {
    style(target)
    applyBorder(target)
  })
}

const appendExcelAnalyticsSection = (sheet, startRow, { title, headers, rows }) => {
  const totalCols = headers.length
  let rowCursor = startRow

  mergeAndStyleRow(sheet, rowCursor, 1, totalCols, title, (cell) => {
    cell.font = { name: Styles.fontName, bold: true, size: 12, color: { argb: Styles.sectionFont } }
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: Styles.sectionFill } }
    cell.alignment = { horizontal: 'left', vertical: 'middle' }
  })
  sheet.getRow(rowCursor).height = 24
  rowCursor += 1

  const headerRow = sheet.getRow(rowCursor)
  headers.forEach((h, idx) => {
    headerRow.getCell(idx + 1).value = h
  })
  forEachCellInRange(sheet, rowCursor, 1, totalCols, (cell) => {
    cell.font = { name: Styles.fontName, bold: true, size: 10, color: { argb: Styles.sectionFont } }
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: Styles.headerFill } }
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true }
    applyBorder(cell)
  })
  headerRow.height = 26
  rowCursor += 1

  if (rows.length === 0) {
    mergeAndStyleRow(sheet, rowCursor, 1, totalCols, 'Nenhum dado disponível no período selecionado.', (cell) => {
      cell.font = { name: Styles.fontName, size: 10, color: { argb: Styles.sectionFont } }
      cell.alignment = { horizontal: 'left', vertical: 'middle' }
      applyBorder(cell)
    })
    return rowCursor + 2
  }

  rows.forEach((values, index) => {
    const row = sheet.getRow(rowCursor)
    values.forEach((val, idx) => {
      row.getCell(idx + 1).value = val ?? '—'
    })
    forEachCellInRange(sheet, rowCursor, 1, totalCols, (cell, col) => {
      cell.font = { name: Styles.fontName, size: 10, color: { argb: Styles.sectionFont } }
      if (index % 2 === 0) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: Styles.zebraFill } }
      }
      cell.alignment = {
        horizontal: col === 1 ? 'left' : 'center',
        vertical: 'middle',
        wrapText: col === 1,
      }
      applyBorder(cell)
    })
    row.height = 22
    rowCursor += 1
  })

  return rowCursor + 1
}

export const buildRelatorioExcelBuffer = async (relatorio) => {
  const visualizacaoPerdas = relatorio.visualizacaoPerdas ?? 'tudo'
  const mostrarEstatisticasComerciais = visualizacaoPerdas !== 'apenas_perdas'
  const mostrarEstatisticasPerdas = visualizacaoPerdas !== 'sem_perdas'
  const workbook = new ExcelJS.Workbook()
  workbook.creator = 'CRM CompAct.Jr'
  workbook.created = new Date()

  const sheet = workbook.addWorksheet('Relatório', {
    views: [{ showGridLines: false, state: 'frozen', ySplit: 4 }],
    properties: { defaultRowHeight: 22 },
  })

  sheet.columns = [{ width: 42 }, { width: 24 }, { width: 24 }]

  mergeAndStyleRow(sheet, 1, 1, 3, 'CRM Compact.Jr — Relatório Comercial', (cell) => {
    cell.font = { name: Styles.fontName, bold: true, size: 18, color: { argb: Styles.titleFont } }
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: Styles.titleFill } }
    cell.alignment = { horizontal: 'center', vertical: 'middle' }
  })
  sheet.getRow(1).height = 36

  mergeAndStyleRow(
    sheet,
    2,
    1,
    3,
    `Período: ${formatDateBr(relatorio.periodo.dataInicio)} a ${formatDateBr(relatorio.periodo.dataFim)}`,
    (cell) => {
      cell.font = { name: Styles.fontName, bold: true, size: 11, color: { argb: Styles.sectionFont } }
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: Styles.subtitleFill } }
      cell.alignment = { horizontal: 'center', vertical: 'middle' }
    }
  )
  sheet.getRow(2).height = 24

  mergeAndStyleRow(
    sheet,
    3,
    1,
    3,
    `Responsável: ${relatorio.responsavel}`,
    (cell) => {
      cell.font = { name: Styles.fontName, bold: true, size: 11, color: { argb: Styles.sectionFont } }
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: Styles.subtitleFill } }
      cell.alignment = { horizontal: 'center', vertical: 'middle' }
    }
  )
  sheet.getRow(3).height = 24

  const filtros = relatorio.filtros ?? {}
  const filtrosAtivos = [
    filtros.tipoMeta ? `Meta: ${filtros.tipoMeta}` : null,
    filtros.nomeLead ? `Lead: ${filtros.nomeLead}` : null,
    filtros.empresa ? `Empresa: ${filtros.empresa}` : null,
    filtros.cidade ? `Cidade: ${filtros.cidade}` : null,
    filtros.nicho ? `Nicho: ${filtros.nicho}` : null,
    filtros.status ? `Status: ${filtros.status}` : null,
    filtros.visualizacaoPerdas ? `Visualização: ${filtros.visualizacaoPerdas}` : null,
  ].filter(Boolean)
  mergeAndStyleRow(
    sheet,
    4,
    1,
    3,
    `Filtros adicionais: ${filtrosAtivos.length > 0 ? filtrosAtivos.join(' | ') : 'Nenhum'}`,
    (cell) => {
      cell.font = { name: Styles.fontName, size: 10, color: { argb: Styles.sectionFont } }
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: Styles.subtitleFill } }
      cell.alignment = { horizontal: 'left', vertical: 'middle', wrapText: true }
    }
  )
  sheet.getRow(4).height = filtrosAtivos.length > 2 ? 36 : 24
  sheet.getRow(5).height = 8

  let currentRow = 6

  mergeAndStyleRow(
    sheet,
    currentRow,
    1,
    3,
    visualizacaoPerdas === 'apenas_perdas' ? 'Estatísticas de perdas' : 'Indicadores do período',
    (cell) => {
    cell.font = { name: Styles.fontName, bold: true, size: 12, color: { argb: Styles.sectionFont } }
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: Styles.sectionFill } }
    cell.alignment = { horizontal: 'left', vertical: 'middle' }
    }
  )
  currentRow += 1

  const indicadoresHeaderRow = sheet.getRow(currentRow)
  indicadoresHeaderRow.getCell(1).value = 'Indicador'
  indicadoresHeaderRow.getCell(2).value = 'Valor'
  sheet.mergeCells(currentRow, 2, currentRow, 3)
  forEachCellInRange(sheet, currentRow, 1, 3, (cell) => {
    cell.font = { name: Styles.fontName, bold: true, size: 11, color: { argb: Styles.sectionFont } }
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: Styles.headerFill } }
    cell.alignment = { horizontal: 'center', vertical: 'middle' }
    applyBorder(cell)
  })
  indicadoresHeaderRow.height = 24
  currentRow += 1

  const indicadores = [
    ...(mostrarEstatisticasComerciais
      ? [
          ['Leads no período', relatorio.leadsNoPeriodo],
          ['Negócios criados no período', relatorio.negociosCriadas],
          ['Negócios abertos no período', relatorio.negociosAbertas],
          ['Negócios fechados no período', relatorio.negociosFechadas],
          ['Taxa de conversão', `${relatorio.taxaConversao}%`],
        ]
      : []),
    ...(mostrarEstatisticasPerdas
      ? [
          ['Negócios perdidos no período', relatorio.perdasNoPeriodo ?? 0],
          ['Leads desqualificados no período', relatorio.desqualificacoesNoPeriodo ?? 0],
          ['Total de perdas e desqualificações', relatorio.totalPerdasGerais ?? relatorio.perdasNoPeriodo ?? 0],
        ]
      : []),
  ]

  indicadores.forEach(([label, value], index) => {
    const row = sheet.getRow(currentRow)
    row.getCell(1).value = label
    row.getCell(2).value = value
    sheet.mergeCells(currentRow, 2, currentRow, 3)

    const isZebra = index % 2 === 0
    forEachCellInRange(sheet, currentRow, 1, 3, (cell, col) => {
      cell.font = { name: Styles.fontName, size: 11, color: { argb: Styles.sectionFont } }
      if (isZebra) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: Styles.zebraFill } }
      }
      cell.alignment = {
        horizontal: col === 1 ? 'left' : 'center',
        vertical: 'middle',
        wrapText: col === 1,
      }
      applyBorder(cell)
    })
    row.height = 22
    currentRow += 1
  })

  if (mostrarEstatisticasPerdas) {
    currentRow += 1
    mergeAndStyleRow(sheet, currentRow, 1, 3, 'Perdas por período', (cell) => {
      cell.font = { name: Styles.fontName, bold: true, size: 12, color: { argb: Styles.sectionFont } }
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: Styles.sectionFill } }
      cell.alignment = { horizontal: 'left', vertical: 'middle' }
    })
    currentRow += 1

    const perdasPeriodoList = (relatorio.perdasPorPeriodo ?? []).filter((item) => item.quantidade > 0)
    if (perdasPeriodoList.length === 0) {
      mergeAndStyleRow(sheet, currentRow, 1, 3, 'Nenhuma perda ou desqualificação no período selecionado.', (cell) => {
        cell.font = { name: Styles.fontName, size: 10, color: { argb: Styles.sectionFont } }
        cell.alignment = { horizontal: 'left', vertical: 'middle' }
        applyBorder(cell)
      })
      currentRow += 1
    } else {
      const perdasHeader = sheet.getRow(currentRow)
      perdasHeader.getCell(1).value = relatorio.agrupamentoPerdas === 'dia' ? 'Dia' : 'Mês'
      perdasHeader.getCell(2).value = 'Total (Leads / Negócios)'
      sheet.mergeCells(currentRow, 2, currentRow, 3)
      forEachCellInRange(sheet, currentRow, 1, 3, (cell) => {
        cell.font = { name: Styles.fontName, bold: true, size: 11, color: { argb: Styles.sectionFont } }
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: Styles.headerFill } }
        cell.alignment = { horizontal: 'center', vertical: 'middle' }
        applyBorder(cell)
      })
      currentRow += 1

      perdasPeriodoList.forEach((item, index) => {
        const row = sheet.getRow(currentRow)
        row.getCell(1).value = item.periodo
        row.getCell(2).value = `${item.quantidade} (${item.leads ?? 0} leads / ${item.negocios ?? item.quantidade} negócios)`
        sheet.mergeCells(currentRow, 2, currentRow, 3)
        forEachCellInRange(sheet, currentRow, 1, 3, (cell, col) => {
          cell.font = { name: Styles.fontName, size: 11, color: { argb: Styles.sectionFont } }
          if (index % 2 === 0) {
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: Styles.zebraFill } }
          }
          cell.alignment = { horizontal: col === 1 ? 'left' : 'center', vertical: 'middle' }
          applyBorder(cell)
        })
        currentRow += 1
      })
    }

    currentRow += 1
    mergeAndStyleRow(sheet, currentRow, 1, 3, 'Perdas por motivo', (cell) => {
      cell.font = { name: Styles.fontName, bold: true, size: 12, color: { argb: Styles.sectionFont } }
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: Styles.sectionFill } }
      cell.alignment = { horizontal: 'left', vertical: 'middle' }
    })
    currentRow += 1

    const motivos = relatorio.perdasPorMotivo ?? []
    if (motivos.length === 0) {
      mergeAndStyleRow(sheet, currentRow, 1, 3, 'Nenhum motivo de perda no período selecionado.', (cell) => {
        cell.font = { name: Styles.fontName, size: 10, color: { argb: Styles.sectionFont } }
        cell.alignment = { horizontal: 'left', vertical: 'middle' }
        applyBorder(cell)
      })
      currentRow += 1
    } else {
      const motivoHeader = sheet.getRow(currentRow)
      motivoHeader.getCell(1).value = 'Motivo'
      motivoHeader.getCell(2).value = 'Quantidade'
      motivoHeader.getCell(3).value = 'Percentual'
      forEachCellInRange(sheet, currentRow, 1, 3, (cell) => {
        cell.font = { name: Styles.fontName, bold: true, size: 11, color: { argb: Styles.sectionFont } }
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: Styles.headerFill } }
        cell.alignment = { horizontal: 'center', vertical: 'middle' }
        applyBorder(cell)
      })
      currentRow += 1

      motivos.forEach((item, index) => {
        const row = sheet.getRow(currentRow)
        row.getCell(1).value = item.motivo
        row.getCell(2).value = item.quantidade
        row.getCell(3).value = `${item.percentual}%`
        forEachCellInRange(sheet, currentRow, 1, 3, (cell, col) => {
          cell.font = { name: Styles.fontName, size: 11, color: { argb: Styles.sectionFont } }
          if (index % 2 === 0) {
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: Styles.zebraFill } }
          }
          cell.alignment = { horizontal: col === 1 ? 'left' : 'center', vertical: 'middle', wrapText: col === 1 }
          applyBorder(cell)
        })
        currentRow += 1
      })
    }
  }

  if (mostrarEstatisticasComerciais) {
    currentRow += 1

    mergeAndStyleRow(sheet, currentRow, 1, 3, 'Resumo: tempo médio concluído por etapa', (cell) => {
      cell.font = { name: Styles.fontName, bold: true, size: 12, color: { argb: Styles.sectionFont } }
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: Styles.sectionFill } }
      cell.alignment = { horizontal: 'left', vertical: 'middle' }
    })
    currentRow += 1

    const etapasHeaderRow = sheet.getRow(currentRow)
    etapasHeaderRow.getCell(1).value = 'Etapa'
    etapasHeaderRow.getCell(2).value = 'Tempo médio'
    sheet.mergeCells(currentRow, 2, currentRow, 3)
    forEachCellInRange(sheet, currentRow, 1, 3, (cell) => {
      cell.font = { name: Styles.fontName, bold: true, size: 11, color: { argb: Styles.sectionFont } }
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: Styles.headerFill } }
      cell.alignment = { horizontal: 'center', vertical: 'middle' }
      applyBorder(cell)
    })
    etapasHeaderRow.height = 24
    currentRow += 1

    ;(relatorio.tempoMedioPorEtapa ?? []).forEach((item, index) => {
      const row = sheet.getRow(currentRow)
      row.getCell(1).value = item.etapa
      row.getCell(2).value = item.tempoMedioFormatado ?? '—'
      sheet.mergeCells(currentRow, 2, currentRow, 3)

      const isZebra = index % 2 === 0
      forEachCellInRange(sheet, currentRow, 1, 3, (cell, col) => {
        cell.font = { name: Styles.fontName, size: 11, color: { argb: Styles.sectionFont } }
        if (isZebra) {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: Styles.zebraFill } }
        }
        cell.alignment = {
          horizontal: col === 1 ? 'left' : 'center',
          vertical: 'middle',
        }
        applyBorder(cell)
      })
      currentRow += 1
    })

    mergeAndStyleRow(sheet, currentRow, 1, 3,
      'Análise completa disponível nas abas “Gargalos por etapa” e “Tempo por lead e negócio”.',
      (cell) => {
        cell.font = { name: Styles.fontName, size: 10, color: { argb: Styles.sectionFont } }
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: Styles.subtitleFill } }
        cell.alignment = { horizontal: 'left', vertical: 'middle', wrapText: true }
      })
    currentRow += 1

    if (relatorio.metas?.metas?.length) {
      currentRow += 1

      mergeAndStyleRow(sheet, currentRow, 1, 3, 'Desempenho de Metas Comerciais', (cell) => {
        cell.font = { name: Styles.fontName, bold: true, size: 12, color: { argb: Styles.sectionFont } }
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: Styles.sectionFill } }
        cell.alignment = { horizontal: 'left', vertical: 'middle' }
      })
      currentRow += 1

      const metasHeaderRow = sheet.getRow(currentRow)
      metasHeaderRow.getCell(1).value = 'Vendedor / Meta'
      metasHeaderRow.getCell(2).value = 'Alvo vs Realizado'
      metasHeaderRow.getCell(3).value = '% Concluído (Status)'
      forEachCellInRange(sheet, currentRow, 1, 3, (cell) => {
        cell.font = { name: Styles.fontName, bold: true, size: 11, color: { argb: Styles.sectionFont } }
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: Styles.headerFill } }
        cell.alignment = { horizontal: 'center', vertical: 'middle' }
        applyBorder(cell)
      })
      metasHeaderRow.height = 24
      currentRow += 1

      relatorio.metas.metas.forEach((meta, index) => {
        const row = sheet.getRow(currentRow)
        const periodoTexto = meta.periodoInicio && meta.periodoFim
          ? ` (${formatDateBr(meta.periodoInicio)} a ${formatDateBr(meta.periodoFim)})`
          : ''
        row.getCell(1).value = `${meta.usuarioNome} — ${meta.tipoLabel}${periodoTexto}`
        row.getCell(2).value = `${meta.valorRealizado} / ${meta.valorAlvo} ${meta.unidade}`
        row.getCell(3).value = `${meta.progressoPercentual}% (${meta.status})`
        row.height = periodoTexto ? 28 : 22

        const isZebra = index % 2 === 0
        forEachCellInRange(sheet, currentRow, 1, 3, (cell, col) => {
          cell.font = { name: Styles.fontName, size: 11, color: { argb: Styles.sectionFont } }
          if (isZebra) {
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: Styles.zebraFill } }
          }
          cell.alignment = {
            horizontal: col === 1 ? 'left' : 'center',
            vertical: 'middle',
            wrapText: col === 1,
          }
          applyBorder(cell)
        })
        currentRow += 1
      })
    }
  }

  if (relatorio.termometroMej) {
    const tm = relatorio.termometroMej
    currentRow += 1

    mergeAndStyleRow(sheet, currentRow, 1, 3, `Termômetro MEJ — Faturamento ${tm.ano}`, (cell) => {
      cell.font = { name: Styles.fontName, bold: true, size: 12, color: { argb: Styles.sectionFont } }
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: Styles.sectionFill } }
      cell.alignment = { horizontal: 'left', vertical: 'middle' }
    })
    currentRow += 1

    if (!tm.disponivel) {
      mergeAndStyleRow(
        sheet,
        currentRow,
        1,
        3,
        'Nenhuma leitura do Portal Brasil Júnior foi salva até o momento.',
        (cell) => {
          cell.font = { name: Styles.fontName, size: 11, color: { argb: Styles.sectionFont } }
          cell.alignment = { horizontal: 'left', vertical: 'middle' }
        }
      )
      currentRow += 1
    } else {
      const tmHeaderRow = sheet.getRow(currentRow)
      tmHeaderRow.getCell(1).value = 'Métrica'
      tmHeaderRow.getCell(2).value = 'Valor'
      sheet.mergeCells(currentRow, 2, currentRow, 3)
      forEachCellInRange(sheet, currentRow, 1, 3, (cell) => {
        cell.font = { name: Styles.fontName, bold: true, size: 11, color: { argb: Styles.sectionFont } }
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: Styles.headerFill } }
        cell.alignment = { horizontal: 'center', vertical: 'middle' }
        applyBorder(cell)
      })
      tmHeaderRow.height = 24
      currentRow += 1

      const percentualNum = Number(tm.percentual ?? 0)
      const tmRows = [
        ['Faturamento alcançado', tm.alcancadoFormatado],
        ['Meta anual', tm.metaFormatada],
        ['Gap para a meta', tm.gapFormatado],
        ['Percentual atingido', `${percentualNum.toFixed(1).replace('.', ',')}%`],
        ['Última atualização', formatDateTimeBr(tm.coletadoEm)],
      ]

      tmRows.forEach(([label, value], index) => {
        const row = sheet.getRow(currentRow)
        row.getCell(1).value = label
        row.getCell(2).value = value
        sheet.mergeCells(currentRow, 2, currentRow, 3)

        const isZebra = index % 2 === 0
        forEachCellInRange(sheet, currentRow, 1, 3, (cell, col) => {
          cell.font = { name: Styles.fontName, size: 11, color: { argb: Styles.sectionFont } }
          if (isZebra) {
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: Styles.zebraFill } }
          }
          cell.alignment = {
            horizontal: col === 1 ? 'left' : 'center',
            vertical: 'middle',
          }
          applyBorder(cell)
        })
        row.height = 22
        currentRow += 1
      })
    }
  }

  sheet.pageSetup = {
    fitToPage: true,
    fitToWidth: 1,
    orientation: 'portrait',
  }

  if (mostrarEstatisticasPerdas) {
    const analise = relatorio.analiseDesqualificacoes ?? {}
    const perdasSheet = workbook.addWorksheet('Desqualificações e perdas', {
      views: [{ showGridLines: false, state: 'frozen', ySplit: 2 }],
      properties: { defaultRowHeight: 22 },
    })
    perdasSheet.columns = [
      { width: 34 },
      { width: 16 },
      { width: 16 },
      { width: 14 },
      { width: 14 },
      { width: 28 },
    ]
    perdasSheet.properties.tabColor = { argb: 'FFDC2626' }
    mergeAndStyleRow(
      perdasSheet,
      1,
      1,
      6,
      'CRM CompAct.Jr — Análise de Desqualificações e Perdas',
      (cell) => {
        cell.font = { name: Styles.fontName, bold: true, size: 16, color: { argb: Styles.titleFont } }
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: Styles.titleFill } }
        cell.alignment = { horizontal: 'center', vertical: 'middle' }
      }
    )
    perdasSheet.getRow(1).height = 34

    let pRow = 3
    pRow = appendExcelAnalyticsSection(perdasSheet, pRow, {
      title: 'Resumo analítico',
      headers: ['Indicador', 'Detalhe', 'Quantidade', '%', 'Etapa / Info', 'Observação'],
      rows: [
        [
          'Total de perdas e desqualificações',
          `${analise.totalLeads ?? 0} leads · ${analise.totalNegocios ?? 0} negócios`,
          analise.total ?? 0,
          '100%',
          analise.valorPerdidoEstimadoFormatado ?? 'R$ 0,00',
          'Valor estimado perdido em negócios',
        ],
        [
          'Principal motivo (Leads)',
          analise.principalMotivoLeads?.motivo ?? '—',
          analise.principalMotivoLeads?.quantidade ?? 0,
          analise.principalMotivoLeads ? `${analise.principalMotivoLeads.percentual}%` : '—',
          'Desqualificações no funil',
          'Baseado no total de leads desqualificados',
        ],
        [
          'Principal motivo (Negócios)',
          analise.principalMotivoNegocios?.motivo ?? '—',
          analise.principalMotivoNegocios?.quantidade ?? 0,
          analise.principalMotivoNegocios ? `${analise.principalMotivoNegocios.percentual}%` : '—',
          'Negócios perdidos',
          'Baseado no total de negócios perdidos',
        ],
        [
          'Etapa crítica',
          analise.etapaCritica?.etapa ?? '—',
          analise.etapaCritica?.total ?? 0,
          analise.etapaCritica ? `${analise.etapaCritica.percentual}%` : '—',
          analise.etapaCritica?.principalMotivo ?? '—',
          'Etapa com maior volume de saídas',
        ],
      ],
    })

    pRow = appendExcelAnalyticsSection(perdasSheet, pRow, {
      title: 'Distribuição por etapa no momento da perda/desqualificação',
      headers: ['Etapa', 'Leads desqualif.', 'Negócios perdidos', 'Total', 'Percentual', 'Principal motivo'],
      rows: (analise.porEtapa ?? []).map((item) => [
        item.etapa,
        item.leads,
        item.negocios,
        item.total,
        `${item.percentual}%`,
        item.principalMotivo ?? '—',
      ]),
    })

    appendExcelAnalyticsSection(perdasSheet, pRow, {
      title: 'Motivos unificados (Leads e Negócios)',
      headers: ['Motivo', 'Leads desqualif.', 'Negócios perdidos', 'Total', 'Percentual', 'Etapa mais frequente'],
      rows: (relatorio.perdasPorMotivo ?? []).map((item) => [
        item.motivo,
        item.leads ?? 0,
        item.negocios ?? item.quantidade,
        item.quantidade,
        `${item.percentual}%`,
        item.etapaPrincipal ?? '—',
      ]),
    })
    perdasSheet.pageSetup = { fitToPage: true, fitToWidth: 1, orientation: 'landscape' }
  }

  if (mostrarEstatisticasComerciais) {
    const convSheet = workbook.addWorksheet('Origem e Prospecção', {
      views: [{ showGridLines: false, state: 'frozen', ySplit: 2 }],
      properties: { defaultRowHeight: 22 },
    })
    convSheet.columns = [
      { width: 32 },
      { width: 14 },
      { width: 16 },
      { width: 18 },
      { width: 18 },
      { width: 18 },
      { width: 18 },
    ]
    convSheet.properties.tabColor = { argb: 'FF0284C7' }
    mergeAndStyleRow(
      convSheet,
      1,
      1,
      7,
      'CRM CompAct.Jr — Conversão por Origem e Canal de Prospecção',
      (cell) => {
        cell.font = { name: Styles.fontName, bold: true, size: 16, color: { argb: Styles.titleFont } }
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: Styles.titleFill } }
        cell.alignment = { horizontal: 'center', vertical: 'middle' }
      }
    )
    convSheet.getRow(1).height = 34

    let cRow = 3
    cRow = appendExcelAnalyticsSection(convSheet, cRow, {
      title: 'Conversão por origem do mapeamento',
      headers: [
        'Origem',
        'Leads',
        'Diagnóstico',
        'Viraram Negócio',
        'Fechados (Pós Venda)',
        'Taxa de conversão',
        'Perd./Desqualif.',
      ],
      rows: (relatorio.conversaoPorOrigem ?? []).map((item) => [
        item.origem,
        item.totalLeads,
        `${item.chegaramDiagnostico} (${item.taxaDiagnostico}%)`,
        `${item.viraramNegocio} (${item.taxaNegocio}%)`,
        item.fechados,
        `${item.taxaConversao}%`,
        item.perdidosDesqualificados,
      ]),
    })

    cRow = appendExcelAnalyticsSection(convSheet, cRow, {
      title: 'Conversão por canal — Entrada de Contato',
      headers: [
        'Canal / Forma de contato',
        'Abordados',
        'Sem retorno',
        'Diagnóstico',
        'Viraram Negócio',
        'Fechados',
        'Perd./Desqualif.',
      ],
      rows: (relatorio.conversaoPorCanalProspeccao?.porEntradaContato ?? []).map((item) => [
        item.canal,
        item.total,
        item.semRetorno,
        `${item.avancaramDiagnostico} (${item.taxaDiagnostico}%)`,
        `${item.viraramNegocio} (${item.taxaNegocio}%)`,
        `${item.fechados} (${item.taxaConversao}%)`,
        item.perdidosDesqualificados,
      ]),
    })

    appendExcelAnalyticsSection(convSheet, cRow, {
      title: 'Conversão por canal — Prospecção no Diagnóstico',
      headers: [
        'Canal / Forma de prospecção',
        'Diagnósticos',
        'Viraram Negócio',
        'Fechados (Pós Venda)',
        'Taxa de conversão',
        'Perd./Desqualif.',
        'Observação',
      ],
      rows: (relatorio.conversaoPorCanalProspeccao?.porDiagnostico ?? []).map((item) => [
        item.canal,
        item.total,
        `${item.viraramNegocio} (${item.taxaNegocio}%)`,
        item.fechados,
        `${item.taxaConversao}%`,
        item.perdidosDesqualificados,
        'Base: diagnósticos no período',
      ]),
    })
    convSheet.pageSetup = { fitToPage: true, fitToWidth: 1, orientation: 'landscape' }
  }

  if (mostrarEstatisticasComerciais) {
    const stages = relatorio.tempoMedioPorEtapa ?? []
    const analysisColumns = [
      { header: 'Etapa', width: 23 },
      { header: 'Volume', width: 14 },
      { header: 'Concluídos período', width: 17 },
      { header: 'Funil hoje', width: 16 },
      { header: 'Tempo médio', width: 17 },
      { header: 'Mediana', width: 17 },
      { header: 'Máximo', width: 17 },
      { header: 'Média parado', width: 17 },
      { header: 'Mediana parada', width: 17 },
      { header: 'Máx. parado', width: 17 },
      { header: `≥ ${relatorio.limiteAlertaDias ?? 7} dias`, width: 14 },
      { header: 'Avançaram', width: 13 },
      { header: 'Taxa avanço', width: 14 },
      { header: 'Perdidos', width: 12 },
      { header: 'Taxa perda', width: 14 },
      { header: 'Score gargalo', width: 16 },
      { header: 'Classificação', width: 16 },
    ]
    const analysisWidth = analysisColumns.length
    const analysisSheet = workbook.addWorksheet('Gargalos por etapa', {
      views: [{ showGridLines: false, state: 'frozen', ySplit: 4 }],
      properties: { defaultRowHeight: 22 },
    })
    analysisSheet.columns = analysisColumns.map((column) => ({ width: column.width }))
    analysisSheet.properties.tabColor = { argb: 'FF2563EB' }

    mergeAndStyleRow(analysisSheet, 1, 1, analysisWidth, 'CRM CompAct.Jr — Análise de gargalos', (cell) => {
      cell.font = { name: Styles.fontName, bold: true, size: 18, color: { argb: Styles.titleFont } }
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: Styles.titleFill } }
      cell.alignment = { horizontal: 'center', vertical: 'middle' }
    })
    analysisSheet.getRow(1).height = 36
    mergeAndStyleRow(analysisSheet, 2, 1, analysisWidth,
      `Período de movimentações: ${formatDateBr(relatorio.periodo.dataInicio)} a ${formatDateBr(relatorio.periodo.dataFim)} | Volume = concluídos no período + itens no funil hoje | Responsável: ${relatorio.responsavel} | Gargalo: ${relatorio.etapaGargalo ?? '—'} | Alerta: ${relatorio.limiteAlertaDias ?? 7} dias`,
      (cell) => {
        cell.font = { name: Styles.fontName, bold: true, size: 11, color: { argb: Styles.sectionFont } }
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: Styles.subtitleFill } }
        cell.alignment = { horizontal: 'left', vertical: 'middle', wrapText: true }
      })
    analysisSheet.getRow(2).height = 38

    const paintHeader = (targetSheet, row, count) => {
      forEachCellInRange(targetSheet, row, 1, count, (cell) => {
        cell.font = { name: Styles.fontName, bold: true, size: 10, color: { argb: Styles.sectionFont } }
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: Styles.headerFill } }
        cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true }
        applyBorder(cell)
      })
      targetSheet.getRow(row).height = 32
    }
    const analysisHeader = analysisSheet.getRow(4)
    analysisColumns.forEach((column, index) => { analysisHeader.getCell(index + 1).value = column.header })
    paintHeader(analysisSheet, 4, analysisWidth)

    const displayPercent = (value) => value === null || value === undefined ? '—' : `${value}%`
    stages.forEach((stage, index) => {
      const row = analysisSheet.getRow(5 + index)
      const values = [
        stage.etapa,
        stage.volume,
        stage.concluidas,
        stage.permanecemNelaHoje,
        stage.tempoMedioFormatado,
        stage.tempoMedianoFormatado,
        stage.tempoMaximoFormatado,
        stage.tempoMedioParadoFormatado,
        stage.tempoMedianoParadoFormatado,
        stage.tempoMaximoParadoFormatado,
        stage.estagnados,
        stage.avancaram,
        displayPercent(stage.taxaAvanco),
        stage.perdidos,
        displayPercent(stage.taxaPerda),
        stage.gargaloScore,
        stage.gargalo ? 'Gargalo' : stage.terminal ? 'Terminal' : '—',
      ]
      values.forEach((value, column) => { row.getCell(column + 1).value = value ?? '—' })
      forEachCellInRange(analysisSheet, row.number, 1, analysisWidth, (cell, column) => {
        cell.font = {
          name: Styles.fontName,
          size: 10,
          color: { argb: stage.gargalo ? Styles.bottleneckFont : Styles.sectionFont },
          bold: stage.gargalo,
        }
        if (stage.gargalo) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: Styles.bottleneckFill } }
        else if (index % 2 === 0) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: Styles.zebraFill } }
        cell.alignment = { horizontal: column === 1 ? 'left' : 'center', vertical: 'middle' }
        applyBorder(cell)
      })
    })
    analysisSheet.autoFilter = {
      from: { row: 4, column: 1 },
      to: { row: 4 + stages.length, column: analysisWidth },
    }
    analysisSheet.pageSetup = { fitToPage: true, fitToWidth: 1, orientation: 'landscape' }

    const detailColumns = [
      { header: 'Tipo / item', width: 48 },
      { header: 'Etapa atual', width: 20 },
      { header: 'Tempo total', width: 16 },
      { header: 'Tempo parado', width: 16 },
      ...stages.map((stage) => ({ header: stage.etapa, width: 17 })),
    ]
    const detailWidth = detailColumns.length
    const detailSheet = workbook.addWorksheet('Tempo por lead e negócio', {
      views: [{ showGridLines: false, state: 'frozen', ySplit: 2 }],
      properties: { defaultRowHeight: 22 },
    })
    detailSheet.columns = detailColumns.map((column) => ({ width: column.width }))
    detailSheet.properties.tabColor = { argb: 'FF60A5FA' }

    mergeAndStyleRow(detailSheet, 1, 1, detailWidth, 'CRM CompAct.Jr — Tempo por lead e negócio', (cell) => {
      cell.font = { name: Styles.fontName, bold: true, size: 18, color: { argb: Styles.titleFont } }
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: Styles.titleFill } }
      cell.alignment = { horizontal: 'center', vertical: 'middle' }
    })
    detailSheet.getRow(1).height = 36

    const detailHeader = detailSheet.getRow(2)
    detailColumns.forEach((column, index) => { detailHeader.getCell(index + 1).value = column.header })
    paintHeader(detailSheet, 2, detailWidth)
    const details = relatorio.detalhesPorItem ?? []
    details.forEach((item, index) => {
      const row = detailSheet.getRow(3 + index)
      const frio = item.estagnado || isLeadColdAtMapping(item, relatorio.limiteAlertaDias ?? 7)
      const values = [
        `${item.tipo.toUpperCase()}\n${item.nome}`,
        item.etapaAtual,
        item.totalFormatado,
        `${item.paradoFormatado}${frio ? ' · Frio' : ''}`,
        ...stages.map((stage) => item.porEtapa?.[stage.etapa]?.formatado ?? '—'),
      ]
      values.forEach((value, column) => { row.getCell(column + 1).value = value ?? '—' })
      row.height = item.nome?.length > 32 ? 34 : 28
      forEachCellInRange(detailSheet, row.number, 1, detailWidth, (cell, column) => {
        const stage = stages[column - 5]
        const isCurrentStageCell = column >= 5 && item.porEtapa?.[stage?.etapa]?.atual
        cell.font = {
          name: Styles.fontName,
          size: 10,
          color: {
            argb: isCurrentStageCell ? 'FFC2410C' : Styles.sectionFont,
          },
          bold: isCurrentStageCell,
        }
        if (index % 2 === 0) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: Styles.zebraFill } }
        cell.alignment = { horizontal: column === 1 ? 'left' : 'center', vertical: 'middle', wrapText: column === 1 }
        applyBorder(cell)
      })
    })
    detailSheet.autoFilter = {
      from: { row: 2, column: 1 },
      to: { row: 2 + details.length, column: detailWidth },
    }
    detailSheet.pageSetup = { fitToPage: true, fitToWidth: 1, orientation: 'landscape' }
  }

  return workbook.xlsx.writeBuffer()
}
