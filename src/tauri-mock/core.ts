// Lightweight mock for @tauri-apps/api/core used by Playwright E2E in Vite mode=e2e.
import type {
  ApprovalStatus,
  DateInput,
  Doklad,
  ImportCommitResult,
  ImportFilePreview,
  ImportPreviewRow,
  ImportSummary,
  RecalcPreview,
  ReportRow,
  Rok,
  SportChildProfile,
  SportDoklad,
  Zamestnanec
} from '../types/models'
import { formatDate, parseDate } from '../utils/dateFormat'
import {
  PREPLATENIE_RATE_PERCENT,
  computeAnnualLimitCents,
  computePreplatene,
  fromCents,
  toCents
} from '../utils/money'
import { parseDecimal } from '../utils/numberFormat'
import { createSeedDataset } from './seed'

const VALID_STATUSES = new Set<ApprovalStatus>(['Schválené', 'Čakajúce', 'Zamietnuté'])
const ARCHIVED_EDIT_ERROR = 'Nie je možné upravovať doklady archivovaného zamestnanca. Najprv ho obnovte.'

interface BackupSnapshot {
  nextEmployeeId: number
  zamestnanci: Zamestnanec[]
  nextDokladId: number
  doklady: Doklad[]
  nextSportDokladId: number
  sportDoklady: SportDoklad[]
}

const shouldSeedFromQuery =
  typeof window !== 'undefined' &&
  ['1', 'true'].includes(new URLSearchParams(window.location.search).get('seed') ?? '')
const initialSeed = shouldSeedFromQuery ? createSeedDataset() : null

let nextEmployeeId = initialSeed ? initialSeed.nextEmployeeId : 1
const zamestnanci: Zamestnanec[] = initialSeed ? [...initialSeed.zamestnanci] : []

let nextDokladId = initialSeed ? initialSeed.nextDokladId : 1
const doklady: Doklad[] = initialSeed ? [...initialSeed.doklady] : []

let nextSportDokladId = initialSeed ? initialSeed.nextSportDokladId : 1
const sportDoklady: SportDoklad[] = initialSeed ? [...initialSeed.sportDoklady] : []

let savedBackupSnapshot: BackupSnapshot | null = null
let pendingRestoreFile: string | null = null

interface MockWorkbook {
  fileName: string
  sheets: Record<string, string[][]>
}

let pendingImportWorkbook: MockWorkbook | null = null

function createMockImportWorkbook(): MockWorkbook {
  const mainRows: string[][] = [
    ['Meno', 'Priezvisko'],
    ['Mária', 'Kováčová'],
    ['Tomáš', 'Horváth'],
    ['Mária', 'Kováčová'],
    ['Lenka', '']
  ]
  if (zamestnanci.length > 0) {
    const first = zamestnanci[0]
    const alreadyInSheet = mainRows
      .slice(1)
      .some(r => r[0].toLowerCase() === first.Meno.toLowerCase() && r[1].toLowerCase() === first.Priezvisko.toLowerCase())
    if (!alreadyInSheet) {
      mainRows.push([first.Meno, first.Priezvisko])
    }
  }
  return {
    fileName: 'zamestnanci_import.xlsx',
    sheets: {
      Zamestnanci: mainRows,
      Brigádnici: [
        ['Meno', 'Priezvisko', 'Úväzok (%)'],
        ['Filip', 'Lukáč', '50'],
        ['Zuzana', 'Bieliková', '75 %']
      ]
    }
  }
}

function normalizeHeaderForDetect(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
}

function detectUvazokColFromHeaders(headers: string[]): number | null {
  for (let i = 0; i < headers.length; i++) {
    const norm = normalizeHeaderForDetect(headers[i] ?? '')
    if (
      norm === 'uvazok' ||
      norm === 'uvazok (%)' ||
      norm === 'uvazok %' ||
      norm === 'workload' ||
      norm === 'fte'
    ) {
      return i
    }
  }
  return null
}

function parseOptionalImportUvazok(raw: string): { ok: true; value: number } | { ok: false } {
  let trimmed = raw.trim()
  if (!trimmed) return { ok: true, value: 100 }
  if (trimmed.endsWith('%')) {
    trimmed = trimmed.slice(0, -1).trim()
  }
  if (!/^[+-]?\d+(?:[.,]\d+)?$/.test(trimmed)) {
    return { ok: false }
  }
  const num = parseDecimal(trimmed)
  if (!Number.isFinite(num) || num <= 0 || num > 100) {
    return { ok: false }
  }
  const bps = Math.round(num * 100)
  if (bps < 1 || bps > 10000) {
    return { ok: false }
  }
  return { ok: true, value: bps / 100 }
}

function classifyMockImportRows(
  workbook: MockWorkbook,
  sheetName: string | null | undefined,
  menoCol: number,
  priezviskoCol: number,
  uvazokCol: number | null,
  hasHeaderRow: boolean
): { preview: ImportFilePreview; validRows: Array<{ meno: string; priezvisko: string; uvazokPercent: number }> } {
  const sheetNames = Object.keys(workbook.sheets)
  const selectedSheet = sheetName && workbook.sheets[sheetName] ? sheetName : sheetNames[0]
  const rawGrid = workbook.sheets[selectedSheet] ?? []
  const maxCols = rawGrid.reduce((max, row) => Math.max(max, row.length), 0)

  const headers: string[] = []
  for (let i = 0; i < maxCols; i++) {
    const rawHeader = hasHeaderRow && rawGrid[0] ? (rawGrid[0][i] ?? '').trim() : ''
    headers.push(rawHeader || `Stĺpec ${i + 1}`)
  }

  const detectedUvazokCol = hasHeaderRow ? detectUvazokColFromHeaders(headers) : null

  const existingMap = new Map<string, number>()
  for (const z of zamestnanci) {
    existingMap.set(`${z.Meno.trim().toLowerCase()}|${z.Priezvisko.trim().toLowerCase()}`, z.Archivovany ?? 0)
  }

  const seenInFile = new Set<string>()
  const rows: ImportPreviewRow[] = []
  const validRows: Array<{ meno: string; priezvisko: string; uvazokPercent: number }> = []
  const summary: ImportSummary = {
    validCount: 0,
    duplicateActiveCount: 0,
    duplicateArchivedCount: 0,
    duplicateInFileCount: 0,
    invalidCount: 0
  }

  const startIndex = hasHeaderRow ? 1 : 0
  for (let i = startIndex; i < rawGrid.length; i++) {
    const raw = rawGrid[i]
    if (raw.every(cell => !String(cell ?? '').trim())) continue

    const meno = String(raw[menoCol] ?? '').trim()
    const priezvisko = String(raw[priezviskoCol] ?? '').trim()
    const rowNumber = i + 1

    const parsedUvazok =
      uvazokCol !== null && uvazokCol >= 0
        ? parseOptionalImportUvazok(String(raw[uvazokCol] ?? ''))
        : ({ ok: true, value: 100 } as const)
    const uvazokPercent = parsedUvazok.ok ? parsedUvazok.value : 100

    if (!meno) {
      summary.invalidCount++
      rows.push({ rowNumber, meno, priezvisko, uvazokPercent, status: 'invalid', reason: 'Chýba meno' })
      continue
    }
    if (!priezvisko) {
      summary.invalidCount++
      rows.push({ rowNumber, meno, priezvisko, uvazokPercent, status: 'invalid', reason: 'Chýba priezvisko' })
      continue
    }
    if (!parsedUvazok.ok) {
      summary.invalidCount++
      rows.push({
        rowNumber,
        meno,
        priezvisko,
        uvazokPercent: 100,
        status: 'invalid',
        reason: 'Neplatný úväzok (povolené 0,01 – 100 %)'
      })
      continue
    }

    const key = `${meno.toLowerCase()}|${priezvisko.toLowerCase()}`
    if (existingMap.has(key)) {
      const archived = existingMap.get(key) !== 0
      if (archived) {
        summary.duplicateArchivedCount++
        rows.push({ rowNumber, meno, priezvisko, uvazokPercent, status: 'duplicate_archived', reason: 'Existuje v archíve' })
      } else {
        summary.duplicateActiveCount++
        rows.push({ rowNumber, meno, priezvisko, uvazokPercent, status: 'duplicate_active', reason: 'Už existuje medzi aktívnymi' })
      }
      continue
    }

    if (seenInFile.has(key)) {
      summary.duplicateInFileCount++
      rows.push({ rowNumber, meno, priezvisko, uvazokPercent, status: 'duplicate_in_file', reason: 'Duplicitný riadok v súbore' })
      continue
    }

    seenInFile.add(key)
    summary.validCount++
    validRows.push({ meno, priezvisko, uvazokPercent })
    rows.push({ rowNumber, meno, priezvisko, uvazokPercent, status: 'valid', reason: null })
  }

  return {
    preview: {
      fileName: workbook.fileName,
      sheetNames,
      selectedSheet,
      headers,
      detectedMenoCol: maxCols > 0 ? 0 : null,
      detectedPriezviskoCol: maxCols > 1 ? 1 : null,
      detectedUvazokCol,
      hasHeaderRow,
      totalRows: rows.length,
      rows,
      summary
    },
    validRows
  }
}

function normalizeString(value: unknown): string {
  return String(value ?? '').trim()
}

function validateSuma(suma: unknown): number {
  const value = typeof suma === 'number' ? suma : parseDecimal(suma as string | null | undefined)
  if (!Number.isFinite(value) || value <= 0 || value > 1_000_000_000) {
    throw 'Suma musí byť kladné číslo.'
  }
  const cents = toCents(value)
  if (cents <= 0) {
    throw 'Suma musí byť väčšia ako 0,00 €.'
  }
  return fromCents(cents)
}

function validateUvazokPercent(value: unknown): number {
  const num = typeof value === 'number' ? value : parseDecimal(value as string | null | undefined)
  if (!Number.isFinite(num) || num <= 0 || num > 100) {
    throw 'Úväzok musí byť v rozsahu 0,01 % až 100 %.'
  }
  const bps = Math.round(num * 100)
  if (bps < 1 || bps > 10000) {
    throw 'Úväzok musí byť v rozsahu 0,01 % až 100 %.'
  }
  return bps / 100
}

function validateRok(rok: unknown): number {
  const num = Number(rok)
  if (!Number.isInteger(num) || num < 1900 || num > 2100) {
    throw 'Rok musí byť medzi 1900 a 2100.'
  }
  return num
}

function validateMesiac(mesiac: unknown): number {
  const num = Number(mesiac)
  if (!Number.isInteger(num) || num < 1 || num > 12) {
    throw 'Mesiac musí byť medzi 1 a 12.'
  }
  return num
}

function validateSchvalene(schvalene: unknown): ApprovalStatus {
  const trimmed = normalizeString(schvalene) as ApprovalStatus
  if (!trimmed || !VALID_STATUSES.has(trimmed)) {
    throw 'Neplatný stav schválenia.'
  }
  return trimmed
}

function validateFlag(value: unknown, fieldName: string): 0 | 1 {
  if (value === 0 || value === 1) return value
  throw `Neplatná hodnota pre pole ${fieldName}.`
}

function validateOptionalDate(value: unknown, fieldName: string): string | null {
  const trimmed = normalizeString(value)
  if (!trimmed || trimmed === '-') return null
  const formatted = formatDate(trimmed as DateInput)
  if (!formatted) {
    throw `Neplatný dátum pre pole ${fieldName}.`
  }
  return formatted
}

function validateApprovedDatum(normalizedDatum: string | null, schvalene: ApprovalStatus, rok: number): void {
  if (schvalene !== 'Schválené') return
  if (!normalizedDatum) {
    throw 'Pri schválenom doklade je povinné vyplniť dátum.'
  }
  const parsed = parseDate(normalizedDatum)
  if (!parsed || parsed.getFullYear() !== rok) {
    throw 'Rok dátumu sa musí zhodovať s vybraným rokom dokladu.'
  }
}

function ensureEmployeeActive(zamId: number): Zamestnanec {
  const emp = zamestnanci.find(z => z.ID === zamId)
  if (!emp) {
    throw 'Záznam nebol nájdený.'
  }
  if ((emp.Archivovany ?? 0) !== 0) {
    throw ARCHIVED_EDIT_ERROR
  }
  return emp
}

function compute55PercentCents(sumaCents: number): number {
  return Math.floor((sumaCents * PREPLATENIE_RATE_PERCENT + 50) / 100)
}

function computeApprovedSum<
  T extends { ZAM_ID: number; Rok: number; Schvalene: ApprovalStatus; ID: number; Preplatene: number }
>(rows: T[], zamId: number, rok: number, excludeId: number | null = null): number {
  const cents = rows
    .filter(d => d.ZAM_ID === zamId && d.Rok === rok && d.Schvalene === 'Schválené' && d.ID !== excludeId)
    .reduce((sum, d) => sum + toCents(d.Preplatene), 0)
  return fromCents(cents)
}

function computeYearRecalculation<
  T extends { ID: number; ZAM_ID: number; Rok: number; Suma: number; Preplatene: number; Datum: string; Schvalene: ApprovalStatus }
>(
  rows: T[],
  zamId: number,
  rok: number
): { preview: RecalcPreview; updates: Array<{ id: number; newCents: number }> } {
  const emp = zamestnanci.find(z => z.ID === zamId)
  const annualLimitCents = computeAnnualLimitCents(emp?.UvazokPercent)

  const targetRows = rows
    .filter(r => r.ZAM_ID === zamId && r.Rok === rok)
    .map(r => ({
      id: r.ID,
      sumaCents: Math.max(0, toCents(r.Suma)),
      currentCents: Math.max(0, toCents(r.Preplatene)),
      sortDatum: formatDate(r.Datum) ?? '9999-12-31',
      schvalene: r.Schvalene
    }))
    .sort((a, b) => a.sortDatum.localeCompare(b.sortDatum) || a.id - b.id)

  let usedApprovedCents = 0
  let currentTotalCents = 0
  let recalculatedTotalCents = 0
  let affectedApproved = 0
  const updates: Array<{ id: number; newCents: number }> = []

  for (const row of targetRows) {
    if (row.schvalene !== 'Schválené') continue
    const requestedCents = compute55PercentCents(row.sumaCents)
    const remainingCents = Math.max(0, annualLimitCents - usedApprovedCents)
    const newCents = Math.min(requestedCents, remainingCents)

    usedApprovedCents += newCents
    currentTotalCents += row.currentCents
    recalculatedTotalCents += newCents

    if (newCents !== row.currentCents) {
      affectedApproved += 1
      updates.push({ id: row.id, newCents })
    }
  }

  const remainingAfterApproved = Math.max(0, annualLimitCents - usedApprovedCents)
  for (const row of targetRows) {
    if (row.schvalene === 'Čakajúce') {
      const requestedCents = compute55PercentCents(row.sumaCents)
      const newCents = Math.min(requestedCents, remainingAfterApproved)
      if (newCents !== row.currentCents) {
        updates.push({ id: row.id, newCents })
      }
    } else if (row.schvalene === 'Zamietnuté' && row.currentCents !== 0) {
      updates.push({ id: row.id, newCents: 0 })
    }
  }

  return {
    preview: {
      affectedCount: affectedApproved,
      currentTotal: fromCents(currentTotalCents),
      recalculatedTotal: fromCents(recalculatedTotalCents)
    },
    updates
  }
}

function buildReportRows<
  T extends { ZAM_ID: number; Rok: number; Schvalene: ApprovalStatus; Datum: string; Preplatene: number }
>(rows: T[], rok: number, mesiac: number | null = null): ReportRow[] {
  const empMap = new Map<
    number,
    { ID: number; Meno: string; Priezvisko: string; TotalPreplateneCents: number; DokladyCount: number }
  >()
  for (const d of rows) {
    if (d.Rok !== rok || d.Schvalene !== 'Schválené') continue

    if (mesiac !== null) {
      const parsedDate = parseDate(d.Datum)
      if (!parsedDate) continue
      if (parsedDate.getFullYear() !== rok || parsedDate.getMonth() + 1 !== mesiac) continue
    }

    const zam = zamestnanci.find(z => z.ID === d.ZAM_ID)
    if (!zam) continue

    if (!empMap.has(d.ZAM_ID)) {
      empMap.set(d.ZAM_ID, {
        ID: d.ZAM_ID,
        Meno: zam.Meno,
        Priezvisko: zam.Priezvisko,
        TotalPreplateneCents: 0,
        DokladyCount: 0
      })
    }
    const row = empMap.get(d.ZAM_ID)!
    row.TotalPreplateneCents += toCents(d.Preplatene)
    row.DokladyCount++
  }

  return Array.from(empMap.values())
    .map(r => ({
      ID: r.ID,
      Meno: r.Meno,
      Priezvisko: r.Priezvisko,
      TotalPreplatene: fromCents(r.TotalPreplateneCents),
      DokladyCount: r.DokladyCount
    }))
    .filter(r => r.TotalPreplatene > 0)
    .sort((a, b) => a.Priezvisko.localeCompare(b.Priezvisko, 'sk') || a.Meno.localeCompare(b.Meno, 'sk'))
}

function withEmployeeMeta(z: Zamestnanec, rok: number): Zamestnanec {
  const empDoklady = doklady.filter(d => d.ZAM_ID === z.ID)
  const empSport = sportDoklady.filter(d => d.ZAM_ID === z.ID)
  const empDokladyYear = empDoklady.filter(d => d.Rok === rok)
  const empSportYear = empSport.filter(d => d.Rok === rok)

  const rekreCents = empDokladyYear
    .filter(d => d.Schvalene === 'Schválené')
    .reduce((sum, d) => sum + toCents(d.Preplatene), 0)
  const sportCents = empSportYear
    .filter(d => d.Schvalene === 'Schválené')
    .reduce((sum, d) => sum + toCents(d.Preplatene), 0)
  const cakajuceCount =
    empDokladyYear.filter(d => d.Schvalene === 'Čakajúce').length +
    empSportYear.filter(d => d.Schvalene === 'Čakajúce').length

  return {
    ...z,
    Archivovany: z.Archivovany ?? 0,
    UvazokPercent: z.UvazokPercent ?? 100,
    DokladyCount: empDoklady.length + empSport.length,
    DokladyCountRok: empDokladyYear.length + empSportYear.length,
    RekrePreplateneRok: fromCents(rekreCents),
    SportPreplateneRok: fromCents(sportCents),
    CakajuceCount: cakajuceCount
  }
}

function getTargetRowsByKind(kind: unknown): { kind: 'doklady' | 'sport'; rows: Array<Doklad | SportDoklad> } {
  const k = normalizeString(kind)
  if (k === 'doklady') return { kind: 'doklady', rows: doklady }
  if (k === 'sport') return { kind: 'sport', rows: sportDoklady }
  throw 'Neplatný typ dokladu.'
}

export async function invoke<T = unknown>(command: string, args: Record<string, unknown> = {}): Promise<T> {
  switch (command) {
    case 'get_zamestnanci': {
      const targetRok = args.rok !== undefined && args.rok !== null ? validateRok(args.rok) : new Date().getFullYear()
      return zamestnanci.map(z => withEmployeeMeta(z, targetRok)) as T
    }

    case 'get_zamestnanec': {
      const id = Number(args.id)
      const target = zamestnanci.find(z => z.ID === id)
      if (!target) throw 'Záznam nebol nájdený.'
      return withEmployeeMeta(target, new Date().getFullYear()) as T
    }

    case 'get_roky': {
      const years = Array.from(new Set(doklady.map(d => d.Rok))).sort((a, b) => b - a)
      return years.map((y): Rok => ({ Rok: y })) as T
    }

    case 'get_doklady': {
      const zamId = Number(args.zamId)
      const rok = Number(args.rok)
      return doklady.filter(d => d.ZAM_ID === zamId && d.Rok === rok).map(d => ({ ...d })) as T
    }

    case 'add_doklad': {
      const zamId = Number(args.zamId)
      const emp = ensureEmployeeActive(zamId)

      const rok = validateRok(args.rok)
      const suma = validateSuma(args.suma)
      const schvalene = validateSchvalene(args.schvalene)
      const normalizedDatum = validateOptionalDate(args.datum, 'Datum')
      validateApprovedDatum(normalizedDatum, schvalene, rok)

      const approvedSum = computeApprovedSum(doklady, zamId, rok)
      const preplatene = computePreplatene(suma, approvedSum, schvalene, emp.UvazokPercent)

      const newDoc: Doklad = {
        ID: nextDokladId++,
        ZAM_ID: zamId,
        Suma: suma,
        Datum: normalizedDatum || '-',
        Preplatene: preplatene,
        Schvalene: schvalene,
        Poznamka: normalizeString(args.poznamka),
        Rok: rok
      }

      doklady.push(newDoc)
      return null as T
    }

    case 'get_doklad': {
      const id = Number(args.id)
      const target = doklady.find(d => d.ID === id)
      if (!target) throw 'Záznam nebol nájdený.'
      return { ...target } as T
    }

    case 'update_doklad': {
      const id = Number(args.id)
      const target = doklady.find(d => d.ID === id)
      if (!target) throw 'Záznam nebol nájdený.'
      const emp = ensureEmployeeActive(target.ZAM_ID)

      const rok = validateRok(args.rok)
      const suma = validateSuma(args.suma)
      const schvalene = validateSchvalene(args.schvalene)
      const normalizedDatum = validateOptionalDate(args.datum, 'Datum')
      validateApprovedDatum(normalizedDatum, schvalene, rok)

      const approvedSum = computeApprovedSum(doklady, target.ZAM_ID, rok, target.ID)

      target.Suma = suma
      target.Preplatene = computePreplatene(suma, approvedSum, schvalene, emp.UvazokPercent)
      target.Datum = normalizedDatum || '-'
      target.Schvalene = schvalene
      target.Poznamka = normalizeString(args.poznamka)
      target.Rok = rok
      return null as T
    }

    case 'remove_doklad': {
      const id = Number(args.id)
      const idx = doklady.findIndex(d => d.ID === id)
      if (idx < 0) throw 'Záznam nebol nájdený.'
      ensureEmployeeActive(doklady[idx].ZAM_ID)
      doklady.splice(idx, 1)
      return null as T
    }

    case 'get_sport_roky': {
      const years = Array.from(new Set(sportDoklady.map(d => d.Rok))).sort((a, b) => b - a)
      return years.map((y): Rok => ({ Rok: y })) as T
    }

    case 'get_sport_doklady': {
      const zamId = Number(args.zamId)
      const rok = Number(args.rok)
      return sportDoklady.filter(d => d.ZAM_ID === zamId && d.Rok === rok).map(d => ({ ...d })) as T
    }

    case 'add_sport_doklad': {
      const zamId = Number(args.zamId)
      const emp = ensureEmployeeActive(zamId)

      const rok = validateRok(args.rok)
      const suma = validateSuma(args.suma)
      const schvalene = validateSchvalene(args.schvalene)
      const clenstvo6m = validateFlag(args.clenstvo6m, 'Clenstvo6M')
      const trvalyPobytSr = validateFlag(args.trvalyPobytSr, 'TrvalyPobytSR')

      const normalizedDatum = validateOptionalDate(args.datum, 'Datum')
      validateApprovedDatum(normalizedDatum, schvalene, rok)

      const dietaDatumNarodenia = validateOptionalDate(args.dietaDatumNarodenia, 'DietaDatumNarodenia') || ''
      const obdobieOd = validateOptionalDate(args.obdobieOd, 'ObdobieOd') || ''
      const obdobieDo = validateOptionalDate(args.obdobieDo, 'ObdobieDo') || ''
      if (obdobieOd && obdobieDo && obdobieOd > obdobieDo) {
        throw 'Obdobie od nesmie byť neskôr ako obdobie do.'
      }

      const approvedSum = computeApprovedSum(sportDoklady, zamId, rok)
      const preplatene = computePreplatene(suma, approvedSum, schvalene, emp.UvazokPercent)

      const newDoc: SportDoklad = {
        ID: nextSportDokladId++,
        ZAM_ID: zamId,
        DietaMeno: normalizeString(args.dietaMeno),
        DietaPriezvisko: normalizeString(args.dietaPriezvisko),
        DietaDatumNarodenia: dietaDatumNarodenia,
        OrganizaciaNazov: normalizeString(args.organizaciaNazov),
        ObdobieOd: obdobieOd,
        ObdobieDo: obdobieDo,
        Clenstvo6M: clenstvo6m,
        TrvalyPobytSR: trvalyPobytSr,
        Suma: suma,
        Preplatene: preplatene,
        Datum: normalizedDatum || '-',
        Schvalene: schvalene,
        Poznamka: normalizeString(args.poznamka),
        Rok: rok
      }

      sportDoklady.push(newDoc)
      return null as T
    }

    case 'get_sport_doklad': {
      const id = Number(args.id)
      const target = sportDoklady.find(d => d.ID === id)
      if (!target) throw 'Záznam nebol nájdený.'
      return { ...target } as T
    }

    case 'update_sport_doklad': {
      const id = Number(args.id)
      const target = sportDoklady.find(d => d.ID === id)
      if (!target) throw 'Záznam nebol nájdený.'
      const emp = ensureEmployeeActive(target.ZAM_ID)

      const rok = validateRok(args.rok)
      const suma = validateSuma(args.suma)
      const schvalene = validateSchvalene(args.schvalene)
      const clenstvo6m = validateFlag(args.clenstvo6m, 'Clenstvo6M')
      const trvalyPobytSr = validateFlag(args.trvalyPobytSr, 'TrvalyPobytSR')

      const normalizedDatum = validateOptionalDate(args.datum, 'Datum')
      validateApprovedDatum(normalizedDatum, schvalene, rok)

      const dietaDatumNarodenia = validateOptionalDate(args.dietaDatumNarodenia, 'DietaDatumNarodenia') || ''
      const obdobieOd = validateOptionalDate(args.obdobieOd, 'ObdobieOd') || ''
      const obdobieDo = validateOptionalDate(args.obdobieDo, 'ObdobieDo') || ''
      if (obdobieOd && obdobieDo && obdobieOd > obdobieDo) {
        throw 'Obdobie od nesmie byť neskôr ako obdobie do.'
      }

      target.DietaMeno = normalizeString(args.dietaMeno)
      target.DietaPriezvisko = normalizeString(args.dietaPriezvisko)
      target.DietaDatumNarodenia = dietaDatumNarodenia
      target.OrganizaciaNazov = normalizeString(args.organizaciaNazov)
      target.ObdobieOd = obdobieOd
      target.ObdobieDo = obdobieDo
      target.Clenstvo6M = clenstvo6m
      target.TrvalyPobytSR = trvalyPobytSr
      target.Suma = suma
      target.Datum = normalizedDatum || '-'
      target.Schvalene = schvalene
      target.Poznamka = normalizeString(args.poznamka)
      target.Rok = rok

      const approvedSum = computeApprovedSum(sportDoklady, target.ZAM_ID, target.Rok, target.ID)
      target.Preplatene = computePreplatene(target.Suma, approvedSum, target.Schvalene, emp.UvazokPercent)

      return null as T
    }

    case 'remove_sport_doklad': {
      const id = Number(args.id)
      const idx = sportDoklady.findIndex(d => d.ID === id)
      if (idx < 0) throw 'Záznam nebol nájdený.'
      ensureEmployeeActive(sportDoklady[idx].ZAM_ID)
      sportDoklady.splice(idx, 1)
      return null as T
    }

    case 'get_sport_child_profiles': {
      const zamId = Number(args.zamId)
      const seen = new Set<string>()
      const profiles: SportChildProfile[] = []
      const sorted = sportDoklady.filter(d => d.ZAM_ID === zamId).sort((a, b) => b.ID - a.ID)

      for (const row of sorted) {
        const dietaMeno = row.DietaMeno.trim()
        const dietaPriezvisko = row.DietaPriezvisko.trim()
        const dietaDatumNarodenia = row.DietaDatumNarodenia.trim()
        const organizaciaNazov = row.OrganizaciaNazov.trim()

        if (!dietaMeno && !dietaPriezvisko && !organizaciaNazov) continue

        const key = `${dietaMeno.toLowerCase()}|${dietaPriezvisko.toLowerCase()}|${dietaDatumNarodenia}|${organizaciaNazov.toLowerCase()}`
        if (seen.has(key)) continue
        seen.add(key)

        profiles.push({
          DietaMeno: dietaMeno || null,
          DietaPriezvisko: dietaPriezvisko || null,
          DietaDatumNarodenia: dietaDatumNarodenia || null,
          OrganizaciaNazov: organizaciaNazov || null,
          Clenstvo6M: row.Clenstvo6M,
          TrvalyPobytSR: row.TrvalyPobytSR
        })
      }

      return profiles as T
    }

    case 'preview_recalculate_year': {
      const { rows } = getTargetRowsByKind(args.kind)
      const zamId = Number(args.zamId)
      const rok = validateRok(args.rok)
      return computeYearRecalculation(rows, zamId, rok).preview as T
    }

    case 'recalculate_year_vouchers': {
      const { rows } = getTargetRowsByKind(args.kind)
      const zamId = Number(args.zamId)
      const rok = validateRok(args.rok)
      ensureEmployeeActive(zamId)

      const { updates } = computeYearRecalculation(rows, zamId, rok)
      for (const item of updates) {
        const target = rows.find(r => r.ID === item.id)
        if (target) {
          target.Preplatene = fromCents(item.newCents)
        }
      }
      return updates.length as T
    }

    case 'get_yearly_doklady_report': {
      const rok = validateRok(args.rok)
      return buildReportRows(doklady, rok) as T
    }

    case 'get_yearly_sport_report': {
      const rok = validateRok(args.rok)
      return buildReportRows(sportDoklady, rok) as T
    }

    case 'get_monthly_doklady_report': {
      const rok = validateRok(args.rok)
      const mesiac = validateMesiac(args.mesiac)
      return buildReportRows(doklady, rok, mesiac) as T
    }

    case 'get_monthly_sport_report': {
      const rok = validateRok(args.rok)
      const mesiac = validateMesiac(args.mesiac)
      return buildReportRows(sportDoklady, rok, mesiac) as T
    }

    case 'get_monthly_report_excluded_count': {
      const { rows } = getTargetRowsByKind(args.kind)
      const rok = validateRok(args.rok)
      let excluded = 0
      for (const row of rows) {
        if (row.Rok !== rok || row.Schvalene !== 'Schválené') continue
        if (toCents(row.Preplatene) <= 0) continue
        const parsed = parseDate(row.Datum)
        if (!parsed || parsed.getFullYear() !== rok) {
          excluded += 1
        }
      }
      return excluded as T
    }

    case 'add_zamestnanec': {
      const meno = normalizeString(args.meno)
      const priezvisko = normalizeString(args.priezvisko)

      if (!meno || !priezvisko) throw 'Meno a priezvisko sú povinné.'

      const existing = zamestnanci.find(
        z => z.Meno.toLowerCase() === meno.toLowerCase() && z.Priezvisko.toLowerCase() === priezvisko.toLowerCase()
      )
      if (existing) {
        throw (existing.Archivovany ?? 0) !== 0
          ? 'Zamestnanec s týmto menom a priezviskom už existuje v archíve.'
          : 'Zamestnanec s týmto menom a priezviskom už existuje.'
      }

      const uvazokPercent =
        args.uvazokPercent !== undefined && args.uvazokPercent !== null
          ? validateUvazokPercent(args.uvazokPercent)
          : 100

      const newEmp: Zamestnanec = {
        ID: nextEmployeeId++,
        Meno: meno,
        Priezvisko: priezvisko,
        Archivovany: 0,
        UvazokPercent: uvazokPercent,
        DokladyCount: 0
      }
      zamestnanci.push(newEmp)
      return null as T
    }

    case 'archive_zamestnanec': {
      const id = Number(args.id)
      const target = zamestnanci.find(z => z.ID === id)
      if (!target) throw 'Záznam nebol nájdený.'
      target.Archivovany = 1
      return null as T
    }

    case 'restore_zamestnanec': {
      const id = Number(args.id)
      const target = zamestnanci.find(z => z.ID === id)
      if (!target) throw 'Záznam nebol nájdený.'
      target.Archivovany = 0
      return null as T
    }

    case 'remove_zamestnanec': {
      const id = Number(args.id)
      const idx = zamestnanci.findIndex(z => z.ID === id)
      if (idx < 0) throw 'Záznam nebol nájdený.'

      const hasVouchers = doklady.some(d => d.ZAM_ID === id) || sportDoklady.some(d => d.ZAM_ID === id)
      if (hasVouchers) {
        throw 'Zamestnanec má evidované doklady a nemožno ho odstrániť; použite archiváciu.'
      }

      zamestnanci.splice(idx, 1)
      return null as T
    }

    case 'edit_zamestnanec': {
      const id = Number(args.id)
      const target = zamestnanci.find(z => z.ID === id)
      if (!target) throw 'Záznam nebol nájdený.'

      const meno = normalizeString(args.meno)
      const priezvisko = normalizeString(args.priezvisko)
      if (!meno || !priezvisko) throw 'Meno a priezvisko sú povinné.'

      const existing = zamestnanci.find(
        z => z.ID !== id && z.Meno.toLowerCase() === meno.toLowerCase() && z.Priezvisko.toLowerCase() === priezvisko.toLowerCase()
      )
      if (existing) {
        throw (existing.Archivovany ?? 0) !== 0
          ? 'Zamestnanec s týmto menom a priezviskom už existuje v archíve.'
          : 'Zamestnanec s týmto menom a priezviskom už existuje.'
      }

      target.Meno = meno
      target.Priezvisko = priezvisko
      if (args.uvazokPercent !== undefined && args.uvazokPercent !== null) {
        target.UvazokPercent = validateUvazokPercent(args.uvazokPercent)
      }
      return null as T
    }

    case 'export_backup': {
      savedBackupSnapshot = {
        nextEmployeeId,
        zamestnanci: zamestnanci.map(z => ({ ...z })),
        nextDokladId,
        doklady: doklady.map(d => ({ ...d })),
        nextSportDokladId,
        sportDoklady: sportDoklady.map(d => ({ ...d }))
      }
      const today = formatDate(new Date()) || 'backup'
      return `rekredb_backup_${today}.db` as T
    }

    case 'pick_restore_backup_file': {
      pendingRestoreFile = 'rekredb_backup_mock.db'
      return pendingRestoreFile as T
    }

    case 'restore_backup': {
      if (!pendingRestoreFile) {
        throw 'Nebol vybraný záložný súbor na obnovu.'
      }
      pendingRestoreFile = null
      if (savedBackupSnapshot) {
        nextEmployeeId = savedBackupSnapshot.nextEmployeeId
        zamestnanci.splice(0, zamestnanci.length, ...savedBackupSnapshot.zamestnanci.map(z => ({ ...z })))
        nextDokladId = savedBackupSnapshot.nextDokladId
        doklady.splice(0, doklady.length, ...savedBackupSnapshot.doklady.map(d => ({ ...d })))
        nextSportDokladId = savedBackupSnapshot.nextSportDokladId
        sportDoklady.splice(0, sportDoklady.length, ...savedBackupSnapshot.sportDoklady.map(d => ({ ...d })))
      }
      return null as T
    }

    case 'export_report_xlsx': {
      const filename = normalizeString(args.filename) || 'report.xlsx'
      return filename as T
    }

    case 'pick_import_employees_file': {
      pendingImportWorkbook = createMockImportWorkbook()
      const firstSheetName = Object.keys(pendingImportWorkbook.sheets)[0]
      const firstHeaders = pendingImportWorkbook.sheets[firstSheetName]?.[0] ?? []
      const initialUvazokCol = detectUvazokColFromHeaders(firstHeaders)
      return classifyMockImportRows(pendingImportWorkbook, null, 0, 1, initialUvazokCol, true).preview as T
    }

    case 'preview_import_employees': {
      if (!pendingImportWorkbook) {
        throw 'Nebol vybraný súbor na import.'
      }
      const sheetName = typeof args.sheetName === 'string' ? args.sheetName : null
      const menoCol = Number(args.menoCol ?? 0)
      const priezviskoCol = Number(args.priezviskoCol ?? 1)
      const uvazokCol =
        args.uvazokCol !== undefined && args.uvazokCol !== null ? Number(args.uvazokCol) : null
      const hasHeaderRow = Boolean(args.hasHeaderRow)
      return classifyMockImportRows(pendingImportWorkbook, sheetName, menoCol, priezviskoCol, uvazokCol, hasHeaderRow).preview as T
    }

    case 'commit_import_employees': {
      if (!pendingImportWorkbook) {
        throw 'Nebol vybraný súbor na import.'
      }
      const sheetName = typeof args.sheetName === 'string' ? args.sheetName : null
      const menoCol = Number(args.menoCol ?? 0)
      const priezviskoCol = Number(args.priezviskoCol ?? 1)
      const uvazokCol =
        args.uvazokCol !== undefined && args.uvazokCol !== null ? Number(args.uvazokCol) : null
      const hasHeaderRow = Boolean(args.hasHeaderRow)
      const { preview, validRows } = classifyMockImportRows(
        pendingImportWorkbook,
        sheetName,
        menoCol,
        priezviskoCol,
        uvazokCol,
        hasHeaderRow
      )
      for (const item of validRows) {
        zamestnanci.push({
          ID: nextEmployeeId++,
          Meno: item.meno,
          Priezvisko: item.priezvisko,
          Archivovany: 0,
          UvazokPercent: item.uvazokPercent,
          DokladyCount: 0
        })
      }
      pendingImportWorkbook = null
      const result: ImportCommitResult = {
        importedCount: validRows.length,
        skippedDuplicateActive: preview.summary.duplicateActiveCount,
        skippedDuplicateArchived: preview.summary.duplicateArchivedCount,
        skippedDuplicateInFile: preview.summary.duplicateInFileCount,
        skippedInvalid: preview.summary.invalidCount
      }
      return result as T
    }

    case 'cancel_import_employees': {
      pendingImportWorkbook = null
      return null as T
    }

    case 'export_employees_template': {
      return 'sablona_zamestnanci.xlsx' as T
    }

    default:
      throw `E2E mock: unsupported command ${command}`
  }
}
