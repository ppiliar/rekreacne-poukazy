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

function hasProvidedValue(value: unknown): boolean {
  return value !== null && value !== undefined && value !== '' && value !== '-'
}

export function validateSportStructure(form: SportValidationForm | null | undefined): string | null {
  const suma = parseDecimal(form?.suma)
  if (!suma || suma <= 0) {
    return 'Zadajte platnú sumu'
  }

  const rok = Number(form?.rok)
  if (!Number.isInteger(rok) || rok < 1900 || rok > 2100) {
    return 'Zadajte platný rok (1900 – 2100)'
  }

  const dateFields: Array<keyof Pick<SportValidationForm, 'datum' | 'dietaDatumNarodenia' | 'obdobieOd' | 'obdobieDo'>> = [
    'datum',
    'dietaDatumNarodenia',
    'obdobieOd',
    'obdobieDo'
  ]
  for (const field of dateFields) {
    const val = form?.[field]
    if (hasProvidedValue(val) && !formatDate(val)) {
      return 'Zadajte platný dátum'
    }
  }

  const od = formatDate(form?.obdobieOd)
  const doDate = formatDate(form?.obdobieDo)
  if (od && doDate && od > doDate) {
    return 'Obdobie od nesmie byť neskôr ako obdobie do'
  }

  return null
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

    if (targetYear - dob.getFullYear() > 18) {
      warnings.push('Vek dieťaťa presahuje 18 rokov v danom kalendárnom roku.')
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
