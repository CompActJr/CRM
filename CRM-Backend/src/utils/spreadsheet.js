import { Readable } from 'node:stream'
import ExcelJS from 'exceljs'

const normalizeHeader = (value) => {
  if (value === undefined || value === null) return ''
  return String(value)
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, '_')
}

const headerAliases = {
  nome: 'nome',
  name: 'nome',
  email: 'email',
  e_mail: 'email',
  telefone: 'telefone',
  phone: 'telefone',
  empresa: 'empresa',
  company: 'empresa',
  cidade: 'cidade',
  city: 'cidade',
  estado: 'estado',
  uf: 'estado',
  origem_mapeamento: 'origem_mapeamento',
  origem: 'origem_mapeamento',
  nicho: 'nicho',
  google_maps_url: 'google_maps_url',
  google_maps: 'google_maps_url',
  link_google_maps: 'google_maps_url',
  anos_mercado: 'anos_mercado',
  avaliacao_google_nota: 'avaliacao_google_nota',
  avaliacao_google_destaque: 'avaliacao_google_destaque',
  horario_funcionamento: 'horario_funcionamento',
  site_instagram: 'site_instagram',
  observacoes: 'observacoes',
  observacao: 'observacoes',
  status: 'status',
  data_cadastro: 'data_cadastro',
  datacadastro: 'data_cadastro',
  responsavel: 'responsavel',
  responsavel_email: 'responsavel',
  email_responsavel: 'responsavel',
}

const getCellText = (cell) => {
  if (!cell || cell.value === undefined || cell.value === null) return ''
  if (typeof cell.value === 'object' && cell.value.text) return String(cell.value.text).trim()
  if (cell.value instanceof Date) return cell.value.toISOString().slice(0, 10)
  return String(cell.value).trim()
}

export const parseSpreadsheetRows = async (buffer, originalName = '') => {
  const workbook = new ExcelJS.Workbook()
  const lowerName = originalName.toLowerCase()

  if (lowerName.endsWith('.csv')) {
    await workbook.csv.read(Readable.from(buffer))
  } else {
    await workbook.xlsx.load(buffer)
  }

  const sheet = workbook.worksheets[0]
  if (!sheet || sheet.rowCount < 1) {
    return { headers: {}, rows: [] }
  }

  const headerMap = {}
  const headerRow = sheet.getRow(1)
  headerRow.eachCell({ includeEmpty: false }, (cell, colNumber) => {
    const normalized = normalizeHeader(getCellText(cell))
    const field = headerAliases[normalized] ?? normalized
    if (field) headerMap[field] = colNumber
  })

  const rows = []
  for (let rowNumber = 2; rowNumber <= sheet.rowCount; rowNumber += 1) {
    const row = sheet.getRow(rowNumber)
    const record = {}
    let hasValue = false

    Object.entries(headerMap).forEach(([field, colNumber]) => {
      const value = getCellText(row.getCell(colNumber))
      if (value) hasValue = true
      record[field] = value
    })

    if (hasValue) {
      rows.push({ line: rowNumber, data: record })
    }
  }

  return { headers: headerMap, rows }
}

export const buildLeadsImportTemplateBuffer = async () => {
  const workbook = new ExcelJS.Workbook()
  const sheet = workbook.addWorksheet('Leads')

  sheet.columns = [
    { header: 'empresa', key: 'empresa', width: 24 },
    { header: 'nome', key: 'nome', width: 24 },
    { header: 'telefone', key: 'telefone', width: 18 },
    { header: 'email', key: 'email', width: 26 },
    { header: 'cidade', key: 'cidade', width: 18 },
    { header: 'estado', key: 'estado', width: 8 },
    { header: 'origem_mapeamento', key: 'origem_mapeamento', width: 20 },
    { header: 'nicho', key: 'nicho', width: 18 },
    { header: 'google_maps_url', key: 'google_maps_url', width: 32 },
    { header: 'anos_mercado', key: 'anos_mercado', width: 14 },
    { header: 'avaliacao_google_nota', key: 'avaliacao_google_nota', width: 16 },
    { header: 'avaliacao_google_destaque', key: 'avaliacao_google_destaque', width: 24 },
    { header: 'horario_funcionamento', key: 'horario_funcionamento', width: 24 },
    { header: 'site_instagram', key: 'site_instagram', width: 26 },
    { header: 'status', key: 'status', width: 12 },
    { header: 'data_cadastro', key: 'data_cadastro', width: 16 },
    { header: 'responsavel', key: 'responsavel', width: 28 },
    { header: 'observacoes', key: 'observacoes', width: 36 },
  ]

  sheet.addRow({
    empresa: 'TechSul',
    nome: 'João Martins',
    telefone: '(55) 99999-0101',
    email: 'joao@techsul.com',
    cidade: 'Santa Maria',
    estado: 'RS',
    origem_mapeamento: 'Google Maps',
    nicho: 'Tecnologia',
    google_maps_url: 'https://maps.google.com/?q=TechSul+Santa+Maria+RS',
    anos_mercado: 5,
    avaliacao_google_nota: 4.8,
    avaliacao_google_destaque: '',
    horario_funcionamento: 'Seg-Sex 08:00-18:00',
    site_instagram: '@techsul',
    status: 'Ativo',
    data_cadastro: '2026-01-10',
    responsavel: 'admin@empresa.com',
    observacoes: 'Lead importado de exemplo',
  })

  sheet.getRow(1).font = { bold: true }
  return workbook.xlsx.writeBuffer()
}
