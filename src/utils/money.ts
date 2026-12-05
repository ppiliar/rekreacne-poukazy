import type { ApprovalStatus, NumericInput } from '../types/models'
import { parseDecimal } from './numberFormat'

export const MAX_PREPLATENIE = 275
export const MAX_PREPLATENIE_CENTS = 27500
export const PREPLATENIE_RATE_PERCENT = 55

export function toCents(value: NumericInput): number {
  const parsed = parseDecimal(value)
  if (!Number.isFinite(parsed)) return 0
  return Math.round(parsed * 100)
}

export function fromCents(cents: number): number {
  if (!Number.isFinite(cents)) return 0
  return cents / 100
}

export function round2(value: number): number {
  const num = Number(value)
  if (!Number.isFinite(num) || num === 0) return 0
  return (Math.sign(num) * Math.round((Math.abs(num) + Number.EPSILON) * 100)) / 100
}

export function computePreplatene(
  suma: NumericInput,
  existingApprovedSum: NumericInput,
  schvalene: ApprovalStatus | string
): number {
  if (schvalene === 'Zamietnuté') return 0

  const sumaCents = toCents(suma)
  if (sumaCents <= 0) return 0

  const requestedCents = Math.floor((sumaCents * PREPLATENIE_RATE_PERCENT + 50) / 100)
  const existingCents = Math.max(0, toCents(existingApprovedSum))
  const remainingCents = Math.max(0, MAX_PREPLATENIE_CENTS - existingCents)
  return fromCents(Math.min(requestedCents, remainingCents))
}
