import type { DateInput, NumericInput } from '../types/models'
import { parseDecimal } from './numberFormat'
import { formatDate, parseDate } from './dateFormat'

export interface SportValidationForm {
  suma?: NumericInput
  rok?: NumericInput
  datum?: DateInput
  dietaDatumNarodenia?: DateInput
  obdobieOd?: DateInput
  obdobieDo?: DateInput
  clenstvo6m?: boolean
  trvalyPobytSR?: boolean
}

export type SportValidationField =
  | 'suma'
  | 'rok'
  | 'dietaDatumNarodenia'
  | 'obdobieOd'
  | 'obdobieDo'
  | 'datum'

export interface SportValidationError {
  field: SportValidationField
  message: string
}

function hasProvidedValue(value: unknown): boolean {
  if (value === null || value === undefined) return false
  if (typeof value === 'string') {
    const trimmed = value.trim()
    return trimmed !== '' && trimmed !== '-'
  }
  return true
}

export function validateSportStructureWithField(
  form: SportValidationForm | null | undefined
): SportValidationError | null {
  const suma = parseDecimal(form?.suma)
  if (!suma || suma <= 0) {
    return { field: 'suma', message: 'Zadajte platnú sumu' }
  }

  const rok = Number(form?.rok)
  if (!Number.isInteger(rok) || rok < 1900 || rok > 2100) {
    return { field: 'rok', message: 'Zadajte platný rok (1900 – 2100)' }
  }

  const dateFields: Array<keyof Pick<SportValidationForm, 'dietaDatumNarodenia' | 'obdobieOd' | 'obdobieDo' | 'datum'>> = [
    'dietaDatumNarodenia',
    'obdobieOd',
    'obdobieDo',
    'datum'
  ]
  for (const field of dateFields) {
    const val = form?.[field]
    if (hasProvidedValue(val) && !formatDate(val)) {
      return { field, message: 'Zadajte platný dátum' }
    }
  }

  const od = formatDate(form?.obdobieOd)
  const doDate = formatDate(form?.obdobieDo)
  if (od && doDate && od > doDate) {
    return { field: 'obdobieDo', message: 'Obdobie od nesmie byť neskôr ako obdobie do' }
  }

  return null
}

export function validateSportStructure(form: SportValidationForm | null | undefined): string | null {
  return validateSportStructureWithField(form)?.message ?? null
}

export function getSportEligibilityWarnings(form: SportValidationForm | null | undefined): string[] {
  const warnings: string[] = []

  const dob = parseDate(form?.dietaDatumNarodenia)
  if (dob) {
    const parsedRok = Number(form?.rok)
    const targetYear =
      Number.isInteger(parsedRok) && parsedRok >= 1900 && parsedRok <= 2100
        ? parsedRok
        : new Date().getFullYear()

    const age = targetYear - dob.getFullYear()
    if (age < 0) {
      warnings.push('Dátum narodenia dieťaťa je v budúcnosti vzhľadom na zvolený rok dokladu.')
    } else if (age > 18) {
      warnings.push(`Vek dieťaťa (${age} rokov) presahuje 18 rokov v danom kalendárnom roku.`)
    }
  }

  if (!form?.clenstvo6m) {
    warnings.push('Nie je potvrdené členstvo v športovej organizácii najmenej 6 mesiacov.')
  }

  if (!form?.trvalyPobytSR) {
    warnings.push('Nie je potvrdený trvalý pobyt dieťaťa v SR.')
  }

  return warnings
}
