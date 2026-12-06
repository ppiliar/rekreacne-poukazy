import { useCallback, useState, type ChangeEvent, type KeyboardEvent } from 'react'
import { formatDecimal, tryParseDecimal } from '../../utils/numberFormat'

export interface UiNumberInputProps {
  value?: number | null
  onValueChange?: (value: number | null) => void
  id?: string
  inputId?: string
  placeholder?: string
  min?: number
  max?: number
  minFractionDigits?: number
  maxFractionDigits?: number
  readOnly?: boolean
  disabled?: boolean
  invalid?: boolean
  suffix?: string
}

const INTERMEDIATE_NUMBER_RE = /^[+-]?[.,]?$/

export function UiNumberInput({
  value = null,
  onValueChange,
  id,
  inputId,
  placeholder,
  min,
  max,
  minFractionDigits = 0,
  maxFractionDigits = 2,
  readOnly = false,
  disabled = false,
  invalid = false,
  suffix
}: UiNumberInputProps) {
  const safeMaxFractionDigits = Math.max(minFractionDigits, maxFractionDigits)

  const formatValue = useCallback(
    (val: number | null | undefined): string => {
      if (val === null || val === undefined || !Number.isFinite(val)) return ''
      return formatDecimal(val, minFractionDigits, safeMaxFractionDigits)
    },
    [minFractionDigits, safeMaxFractionDigits]
  )

  const [isFocused, setIsFocused] = useState(false)
  const [draftText, setDraftText] = useState('')
  const [hasInvalidDraft, setHasInvalidDraft] = useState(false)

  const roundToPrecision = (val: number): number => {
    const factor = 10 ** maxFractionDigits
    return Math.round(val * factor) / factor
  }

  const clamp = (val: number): number => {
    let next = val
    if (min !== undefined && next < min) next = min
    if (max !== undefined && next > max) next = max
    return next
  }

  const onFocus = () => {
    if (readOnly) return
    setDraftText(formatValue(value))
    setHasInvalidDraft(false)
    setIsFocused(true)
  }

  const onChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (readOnly) return
    const raw = e.target.value
    setIsFocused(true)
    setDraftText(raw)

    const trimmed = raw.trim()
    if (!trimmed) {
      setHasInvalidDraft(false)
      onValueChange?.(null)
      return
    }

    if (INTERMEDIATE_NUMBER_RE.test(trimmed)) {
      setHasInvalidDraft(false)
      return
    }

    const parsed = tryParseDecimal(trimmed)
    if (parsed !== null) {
      setHasInvalidDraft(false)
      onValueChange?.(roundToPrecision(parsed))
    } else {
      setHasInvalidDraft(true)
    }
  }

  const onBlur = () => {
    if (readOnly) return
    const trimmed = draftText.trim()
    setIsFocused(false)
    setHasInvalidDraft(false)

    if (!trimmed) {
      setDraftText('')
      onValueChange?.(null)
      return
    }

    const parsed = tryParseDecimal(trimmed)
    if (parsed === null) {
      // Revert invalid text to the last valid formatted value instead of silently corrupting to 0/min
      setDraftText(formatValue(value))
      return
    }

    const finalVal = clamp(roundToPrecision(parsed))
    setDraftText(formatValue(finalVal))
    onValueChange?.(finalVal)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (readOnly || e.key !== 'Enter') return
    if (!isFocused) return

    const trimmed = draftText.trim()
    if (!trimmed) {
      setHasInvalidDraft(false)
      onValueChange?.(null)
      return
    }

    const parsed = tryParseDecimal(trimmed)
    if (parsed === null) {
      e.preventDefault()
      setHasInvalidDraft(true)
      return
    }

    const finalVal = clamp(roundToPrecision(parsed))
    setDraftText(formatValue(finalVal))
    setHasInvalidDraft(false)
    onValueChange?.(finalVal)
  }

  const displayedValue = isFocused && !readOnly ? draftText : formatValue(value)
  const isInvalid = invalid || hasInvalidDraft

  const inputClasses = [
    'ui-input',
    isInvalid ? 'ui-input--invalid' : '',
    readOnly ? 'ui-input--readonly' : '',
    !suffix ? 'ui-number-input--solo' : ''
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <div id={id} className={`ui-input-group${readOnly ? ' readonly-field' : ''}`}>
      <input
        id={inputId}
        type="text"
        inputMode={maxFractionDigits === 0 ? 'numeric' : 'decimal'}
        value={displayedValue}
        placeholder={placeholder}
        readOnly={readOnly}
        disabled={disabled}
        aria-invalid={isInvalid || undefined}
        className={inputClasses}
        onFocus={onFocus}
        onChange={onChange}
        onBlur={onBlur}
        onKeyDown={onKeyDown}
      />
      {suffix && <span className="ui-addon">{suffix}</span>}
    </div>
  )
}
