import { useCallback, useState, type ChangeEvent } from 'react'
import { formatDecimal, parseDecimal } from '../../utils/numberFormat'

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
  const formatValue = useCallback(
    (val: number | null | undefined): string => {
      if (val === null || val === undefined || !Number.isFinite(val)) return ''
      if (minFractionDigits > 0) {
        return formatDecimal(val, minFractionDigits)
      }
      return String(val)
    },
    [minFractionDigits]
  )

  const [isFocused, setIsFocused] = useState(false)
  const [draftText, setDraftText] = useState('')

  const clamp = (val: number): number => {
    let next = val
    if (min !== undefined && next < min) next = min
    if (max !== undefined && next > max) next = max
    return next
  }

  const onFocus = () => {
    setDraftText(formatValue(value))
    setIsFocused(true)
  }

  const onChange = (e: ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value
    setDraftText(raw)

    const trimmed = raw.trim()
    if (!trimmed) {
      onValueChange?.(null)
      return
    }

    const parsed = parseDecimal(trimmed)
    if (/^[+-]?[\d\s\u00A0]*([.,]\d*)?$/.test(trimmed) && Number.isFinite(parsed)) {
      const factor = 10 ** maxFractionDigits
      const rounded = Math.round(parsed * factor) / factor
      onValueChange?.(rounded)
    }
  }

  const onBlur = () => {
    const trimmed = draftText.trim()
    setIsFocused(false)
    if (!trimmed) {
      setDraftText('')
      onValueChange?.(null)
      return
    }

    const parsed = parseDecimal(trimmed)
    const factor = 10 ** maxFractionDigits
    const finalVal = clamp(Math.round(parsed * factor) / factor)
    setDraftText(formatValue(finalVal))
    onValueChange?.(finalVal)
  }

  const displayedValue = isFocused ? draftText : formatValue(value)

  const inputClasses = [
    'ui-input',
    invalid ? 'ui-input--invalid' : '',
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
        inputMode="decimal"
        value={displayedValue}
        placeholder={placeholder}
        readOnly={readOnly}
        disabled={disabled}
        className={inputClasses}
        onFocus={onFocus}
        onChange={onChange}
        onBlur={onBlur}
      />
      {suffix && <span className="ui-addon">{suffix}</span>}
    </div>
  )
}
