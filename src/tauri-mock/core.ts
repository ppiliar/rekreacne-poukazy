// Lightweight mock for @tauri-apps/api/core used by Playwright E2E in Vite mode=e2e.
import type {
  ApprovalStatus,
  DateInput,
  Doklad,
  NumericInput,
  ReportRow,
  Rok,
  SportDoklad,
  Zamestnanec,
  ZamestnanecReportRow
} from '../types/models'
import { formatDate, parseDate } from '../utils/dateFormat'
import { computePreplatene, fromCents, toCents } from '../utils/money'

const VALID_STATUSES = new Set<ApprovalStatus>(['Schválené', 'Čakajúce', 'Zamietnuté'])

let initialized = true
let nextEmployeeId = 1
const zamestnanci: Zamestnanec[] = []

let nextDokladId = 1
const doklady: Doklad[] = []

let nextSportDokladId = 1
const sportDoklady: SportDoklad[] = []

function normalizeString(value: unknown): string {
  return String(value ?? '').trim()
}

function toNumber(value: unknown): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0
  if (value === null || value === undefined || value === '') return 0
  const parsed = Number.parseFloat(String(value).trim())
  return Number.isFinite(parsed) ? parsed : 0
}

function validateSuma(suma: unknown): number {
  const value = toNumber(suma)
  if (!Number.isFinite(value) || value <= 0 || value > 1_000_000_000) {
    throw 'Suma must be a positive finite number'
  }
  return fromCents(toCents(value))
}

function validateRok(rok: unknown): number {
  const num = Number(rok)
  if (!Number.isInteger(num) || num < 1900 || num > 2100) {
    throw 'Year must be between 1900 and 2100'
  }
  return num
}

function validateMesiac(mesiac: unknown): number {
  const num = Number(mesiac)
  if (!Number.isInteger(num) || num < 1 || num > 12) {
    throw 'Month must be between 1 and 12'
  }
  return num
}

function validateSchvalene(schvalene: unknown): ApprovalStatus {
  const trimmed = normalizeString(schvalene) as ApprovalStatus
  if (!VALID_STATUSES.has(trimmed)) {
    throw 'Invalid approval status'
  }
  return trimmed
}

function validateOptionalDate(value: unknown, fieldName: string): string | null {
  const trimmed = normalizeString(value)
  if (!trimmed || trimmed === '-') return null
  const formatted = formatDate(trimmed as DateInput)
  if (!formatted) {
    throw `Invalid date for ${fieldName}`
  }
  return formatted
}

function computeApprovedSum<T extends { ZAM_ID: number; Rok: number; Schvalene: ApprovalStatus; ID: number; Preplatene: number }>(
  rows: T[],
  zamId: number,
  rok: number,
  excludeId: number | null = null
): number {
  const cents = rows
    .filter(d => d.ZAM_ID === zamId && d.Rok === rok && d.Schvalene === 'Schválené' && d.ID !== excludeId)
    .reduce((sum, d) => sum + toCents(d.Preplatene), 0)
  return fromCents(cents)
}

function resetState(): void {
  initialized = true

  nextEmployeeId = 1
  zamestnanci.splice(0, zamestnanci.length)

  nextDokladId = 1
  doklady.splice(0, doklady.length)

  nextSportDokladId = 1
  sportDoklady.splice(0, sportDoklady.length)
}

function buildReportRows<T extends { ZAM_ID: number; Rok: number; Schvalene: ApprovalStatus; Datum: string; Preplatene: number }>(
  rows: T[],
  rok: number,
  mesiac: number | null = null
): ReportRow[] {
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

function withEmployeeMeta(z: Zamestnanec): Zamestnanec {
  const dokladyCount =
    doklady.filter(d => d.ZAM_ID === z.ID).length +
    sportDoklady.filter(d => d.ZAM_ID === z.ID).length
  return {
    ...z,
    Archivovany: z.Archivovany ?? 0,
    DokladyCount: dokladyCount
  }
}

export async function invoke<T = unknown>(command: string, args: Record<string, unknown> = {}): Promise<T> {
  switch (command) {
    case 'init_db': {
      resetState()
      return null as T
    }

    case 'get_zamestnanci': {
      if (!initialized) throw 'Database not initialized'
      return zamestnanci.map(withEmployeeMeta) as T
    }

    case 'get_zamestnanec': {
      if (!initialized) throw 'Database not initialized'
      const id = Number(args.id)
      const target = zamestnanci.find(z => z.ID === id)
      if (!target) throw 'Record not found'
      return withEmployeeMeta(target) as T
    }

    case 'get_zamestnanci_report': {
      if (!initialized) throw 'Database not initialized'
      const rok = validateRok(args.rok)
      const rows: ZamestnanecReportRow[] = zamestnanci
        .map(z => {
          const docs = doklady.filter(d => d.ZAM_ID === z.ID && d.Rok === rok && d.Schvalene === 'Schválené')
          const totalSumaCents = docs.reduce((sum, d) => sum + toCents(d.Suma as NumericInput), 0)
          const totalPrepCents = docs.reduce((sum, d) => sum + toCents(d.Preplatene as NumericInput), 0)
          return {
            ID: z.ID,
            Meno: z.Meno,
            Priezvisko: z.Priezvisko,
            TotalSuma: fromCents(totalSumaCents),
            TotalPreplatene: fromCents(totalPrepCents)
          }
        })
        .sort((a, b) => a.Priezvisko.localeCompare(b.Priezvisko, 'sk') || a.Meno.localeCompare(b.Meno, 'sk'))
      return rows as T
    }

    case 'get_roky': {
      if (!initialized) throw 'Database not initialized'
      const years = Array.from(new Set(doklady.map(d => d.Rok))).sort((a, b) => b - a)
      return years.map((y): Rok => ({ Rok: y })) as T
    }

    case 'get_doklady': {
      if (!initialized) throw 'Database not initialized'
      const zamId = Number(args.zamId)
      const rok = Number(args.rok)
      return doklady
        .filter(d => d.ZAM_ID === zamId && d.Rok === rok)
        .map(d => ({ ...d })) as T
    }

    case 'add_doklad': {
      if (!initialized) throw 'Database not initialized'

      const zamId = Number(args.zamId)
      const emp = zamestnanci.find(z => z.ID === zamId)
      if (!emp) throw 'Foreign key constraint failed'
      if ((emp.Archivovany ?? 0) !== 0) throw 'Cannot add voucher for archived employee'

      const rok = validateRok(args.rok)
      const suma = validateSuma(args.suma)
      const schvalene = validateSchvalene(args.schvalene || 'Čakajúce')
      const datum = validateOptionalDate(args.datum, 'Datum') || '-'
      const approvedSum = computeApprovedSum(doklady, zamId, rok)
      const preplatene = computePreplatene(suma, approvedSum, schvalene)

      const newDoc: Doklad = {
        ID: nextDokladId++,
        ZAM_ID: zamId,
        Suma: suma,
        Datum: datum,
        Preplatene: preplatene,
        Schvalene: schvalene,
        Poznamka: String(args.poznamka ?? ''),
        Rok: rok
      }

      doklady.push(newDoc)
      return null as T
    }

    case 'get_doklad': {
      if (!initialized) throw 'Database not initialized'
      const id = Number(args.id)
      const target = doklady.find(d => d.ID === id)
      if (!target) throw 'Record not found'
      return { ...target } as T
    }

    case 'update_doklad': {
      if (!initialized) throw 'Database not initialized'
      const id = Number(args.id)
      const target = doklady.find(d => d.ID === id)
      if (!target) throw 'Record not found'

      const rok = validateRok(args.rok)
      const suma = validateSuma(args.suma)
      const schvalene = validateSchvalene(args.schvalene || 'Čakajúce')
      const datum = validateOptionalDate(args.datum, 'Datum') || '-'
      const approvedSum = computeApprovedSum(doklady, target.ZAM_ID, rok, target.ID)

      target.Suma = suma
      target.Preplatene = computePreplatene(suma, approvedSum, schvalene)
      target.Datum = datum
      target.Schvalene = schvalene
      target.Poznamka = String(args.poznamka ?? '')
      target.Rok = rok
      return null as T
    }

    case 'remove_doklad': {
      if (!initialized) throw 'Database not initialized'
      const id = Number(args.id)
      const idx = doklady.findIndex(d => d.ID === id)
      if (idx < 0) throw 'Record not found'
      doklady.splice(idx, 1)
      return null as T
    }

    case 'get_sport_roky': {
      if (!initialized) throw 'Database not initialized'
      const years = Array.from(new Set(sportDoklady.map(d => d.Rok))).sort((a, b) => b - a)
      return years.map((y): Rok => ({ Rok: y })) as T
    }

    case 'get_sport_doklady': {
      if (!initialized) throw 'Database not initialized'
      const zamId = Number(args.zamId)
      const rok = Number(args.rok)
      return sportDoklady
        .filter(d => d.ZAM_ID === zamId && d.Rok === rok)
        .map(d => ({ ...d })) as T
    }

    case 'add_sport_doklad': {
      if (!initialized) throw 'Database not initialized'

      const zamId = Number(args.zamId)
      const emp = zamestnanci.find(z => z.ID === zamId)
      if (!emp) throw 'Foreign key constraint failed'
      if ((emp.Archivovany ?? 0) !== 0) throw 'Cannot add voucher for archived employee'

      const rok = validateRok(args.rok)
      const suma = validateSuma(args.suma)
      const schvalene = validateSchvalene(args.schvalene || 'Čakajúce')
      const datum = validateOptionalDate(args.datum, 'Datum') || '-'
      const dietaDatumNarodenia = validateOptionalDate(args.dietaDatumNarodenia, 'DietaDatumNarodenia') || ''
      const obdobieOd = validateOptionalDate(args.obdobieOd, 'ObdobieOd') || ''
      const obdobieDo = validateOptionalDate(args.obdobieDo, 'ObdobieDo') || ''
      if (obdobieOd && obdobieDo && obdobieOd > obdobieDo) {
        throw 'ObdobieOd must not be after ObdobieDo'
      }

      const approvedSum = computeApprovedSum(sportDoklady, zamId, rok)
      const preplatene = computePreplatene(suma, approvedSum, schvalene)

      const newDoc: SportDoklad = {
        ID: nextSportDokladId++,
        ZAM_ID: zamId,
        DietaMeno: normalizeString(args.dietaMeno),
        DietaPriezvisko: normalizeString(args.dietaPriezvisko),
        DietaDatumNarodenia: dietaDatumNarodenia,
        OrganizaciaNazov: normalizeString(args.organizaciaNazov),
        ObdobieOd: obdobieOd,
        ObdobieDo: obdobieDo,
        Clenstvo6M: Number(args.clenstvo6m) === 1 ? 1 : 0,
        TrvalyPobytSR: Number(args.trvalyPobytSr) === 1 ? 1 : 0,
        Suma: suma,
        Preplatene: preplatene,
        Datum: datum,
        Schvalene: schvalene,
        Poznamka: String(args.poznamka ?? ''),
        Rok: rok
      }

      sportDoklady.push(newDoc)
      return null as T
    }

    case 'get_sport_doklad': {
      if (!initialized) throw 'Database not initialized'
      const id = Number(args.id)
      const target = sportDoklady.find(d => d.ID === id)
      if (!target) throw 'Record not found'
      return { ...target } as T
    }

    case 'update_sport_doklad': {
      if (!initialized) throw 'Database not initialized'
      const id = Number(args.id)
      const target = sportDoklady.find(d => d.ID === id)
      if (!target) throw 'Record not found'

      const zamId = Number(args.zamId)
      if (!zamestnanci.some(z => z.ID === zamId)) throw 'Foreign key constraint failed'

      const rok = validateRok(args.rok)
      const suma = validateSuma(args.suma)
      const schvalene = validateSchvalene(args.schvalene || 'Čakajúce')
      const datum = validateOptionalDate(args.datum, 'Datum') || '-'
      const dietaDatumNarodenia = validateOptionalDate(args.dietaDatumNarodenia, 'DietaDatumNarodenia') || ''
      const obdobieOd = validateOptionalDate(args.obdobieOd, 'ObdobieOd') || ''
      const obdobieDo = validateOptionalDate(args.obdobieDo, 'ObdobieDo') || ''
      if (obdobieOd && obdobieDo && obdobieOd > obdobieDo) {
        throw 'ObdobieOd must not be after ObdobieDo'
      }

      target.ZAM_ID = zamId
      target.DietaMeno = normalizeString(args.dietaMeno)
      target.DietaPriezvisko = normalizeString(args.dietaPriezvisko)
      target.DietaDatumNarodenia = dietaDatumNarodenia
      target.OrganizaciaNazov = normalizeString(args.organizaciaNazov)
      target.ObdobieOd = obdobieOd
      target.ObdobieDo = obdobieDo
      target.Clenstvo6M = Number(args.clenstvo6m) === 1 ? 1 : 0
      target.TrvalyPobytSR = Number(args.trvalyPobytSr) === 1 ? 1 : 0
      target.Suma = suma
      target.Datum = datum
      target.Schvalene = schvalene
      target.Poznamka = String(args.poznamka ?? '')
      target.Rok = rok

      const approvedSum = computeApprovedSum(sportDoklady, target.ZAM_ID, target.Rok, target.ID)
      target.Preplatene = computePreplatene(target.Suma, approvedSum, target.Schvalene)

      return null as T
    }

    case 'remove_sport_doklad': {
      if (!initialized) throw 'Database not initialized'
      const id = Number(args.id)
      const idx = sportDoklady.findIndex(d => d.ID === id)
      if (idx < 0) throw 'Record not found'
      sportDoklady.splice(idx, 1)
      return null as T
    }

    case 'get_yearly_doklady_report': {
      if (!initialized) throw 'Database not initialized'
      const rok = validateRok(args.rok)
      return buildReportRows(doklady, rok) as T
    }

    case 'get_yearly_sport_report': {
      if (!initialized) throw 'Database not initialized'
      const rok = validateRok(args.rok)
      return buildReportRows(sportDoklady, rok) as T
    }

    case 'get_monthly_doklady_report': {
      if (!initialized) throw 'Database not initialized'
      const rok = validateRok(args.rok)
      const mesiac = validateMesiac(args.mesiac)
      return buildReportRows(doklady, rok, mesiac) as T
    }

    case 'get_monthly_sport_report': {
      if (!initialized) throw 'Database not initialized'
      const rok = validateRok(args.rok)
      const mesiac = validateMesiac(args.mesiac)
      return buildReportRows(sportDoklady, rok, mesiac) as T
    }

    case 'add_zamestnanec': {
      if (!initialized) throw 'Database not initialized'

      const meno = normalizeString(args.meno)
      const priezvisko = normalizeString(args.priezvisko)

      if (!meno || !priezvisko) throw 'Name and surname are required'

      const existing = zamestnanci.find(
        z => z.Meno.toLowerCase() === meno.toLowerCase() && z.Priezvisko.toLowerCase() === priezvisko.toLowerCase()
      )
      if (existing) {
        throw (existing.Archivovany ?? 0) !== 0 ? 'Employee already exists in archive' : 'Employee already exists'
      }

      const newEmp: Zamestnanec = { ID: nextEmployeeId++, Meno: meno, Priezvisko: priezvisko, Archivovany: 0 }
      zamestnanci.push(newEmp)
      return null as T
    }

    case 'archive_zamestnanec': {
      if (!initialized) throw 'Database not initialized'
      const id = Number(args.id)
      const target = zamestnanci.find(z => z.ID === id)
      if (!target) throw 'Record not found'
      target.Archivovany = 1
      return null as T
    }

    case 'restore_zamestnanec': {
      if (!initialized) throw 'Database not initialized'
      const id = Number(args.id)
      const target = zamestnanci.find(z => z.ID === id)
      if (!target) throw 'Record not found'
      target.Archivovany = 0
      return null as T
    }

    case 'remove_zamestnanec': {
      if (!initialized) throw 'Database not initialized'
      const id = Number(args.id)
      const idx = zamestnanci.findIndex(z => z.ID === id)
      if (idx < 0) throw 'Record not found'

      const hasVouchers = doklady.some(d => d.ZAM_ID === id) || sportDoklady.some(d => d.ZAM_ID === id)
      if (hasVouchers) {
        throw 'Employee has vouchers and cannot be deleted; archive instead'
      }

      zamestnanci.splice(idx, 1)
      return null as T
    }

    case 'edit_zamestnanec': {
      if (!initialized) throw 'Database not initialized'
      const id = Number(args.id)
      const target = zamestnanci.find(z => z.ID === id)
      if (!target) throw 'Record not found'

      const meno = normalizeString(args.meno)
      const priezvisko = normalizeString(args.priezvisko)
      if (!meno || !priezvisko) throw 'Name and surname are required'

      const existing = zamestnanci.find(
        z => z.ID !== id && z.Meno.toLowerCase() === meno.toLowerCase() && z.Priezvisko.toLowerCase() === priezvisko.toLowerCase()
      )
      if (existing) {
        throw (existing.Archivovany ?? 0) !== 0 ? 'Employee already exists in archive' : 'Employee already exists'
      }

      target.Meno = meno
      target.Priezvisko = priezvisko
      return null as T
    }

    case 'export_backup':
    case 'restore_backup':
      return null as T

    default:
      throw `E2E mock: unsupported command ${command}`
  }
}
