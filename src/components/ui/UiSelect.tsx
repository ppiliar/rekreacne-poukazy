import { useMemo } from 'react'
import { Select } from 'radix-ui'
import { Check as CheckIcon, ChevronDown as ChevronDownIcon } from 'lucide-react'

const EMPTY_OPTION_SENTINEL = '__ui_select_empty__'

interface NormalizedOption {
  key: string
  radixValue: string
  label: string
  rawValue: string | number
}

export interface UiSelectProps {
  value?: string | number | null
  onValueChange?: (value: string | number) => void
  options: Array<unknown>
  optionLabel?: string
  optionValue?: string
  id?: string
  inputId?: string
  disabled?: boolean
  invalid?: boolean
  placeholder?: string
  className?: string
  'aria-label'?: string
  'aria-labelledby'?: string
  'aria-describedby'?: string
}

export function UiSelect({
  value = null,
  onValueChange,
  options,
  optionLabel,
  optionValue,
  id,
  inputId,
  disabled = false,
  invalid = false,
  placeholder = 'Vyberte...',
  className = '',
  'aria-label': ariaLabel,
  'aria-labelledby': ariaLabelledBy,
  'aria-describedby': ariaDescribedBy
}: UiSelectProps) {
  const normalizedOptions = useMemo<NormalizedOption[]>(() => {
    const seen = new Set<string>()
    const result: NormalizedOption[] = []

    for (const item of options) {
      let rawValue: string | number
      let label: string

      if (item !== null && typeof item === 'object') {
        const record = item as Record<string, unknown>
        const val = optionValue ? record[optionValue] : (record.value ?? record.label)
        const lbl = optionLabel ? record[optionLabel] : (record.label ?? val)
        rawValue = typeof val === 'number' ? val : String(val ?? '')
        label = String(lbl ?? '')
      } else {
        rawValue = typeof item === 'number' ? item : String(item ?? '')
        label = String(rawValue)
      }

      const key = String(rawValue)
      const radixValue = key === '' ? EMPTY_OPTION_SENTINEL : key
      if (seen.has(radixValue)) continue
      seen.add(radixValue)

      result.push({
        key,
        radixValue,
        label,
        rawValue
      })
    }

    return result
  }, [options, optionLabel, optionValue])

  const hasEmptyOption = normalizedOptions.some(o => o.radixValue === EMPTY_OPTION_SENTINEL)

  const selectedRadixValue =
    value === null || value === undefined
      ? ''
      : String(value) === ''
        ? hasEmptyOption
          ? EMPTY_OPTION_SENTINEL
          : ''
        : String(value)

  const handleChange = (radixKey: string) => {
    const matched = normalizedOptions.find(o => o.radixValue === radixKey)
    if (matched) {
      onValueChange?.(matched.rawValue)
      return
    }
    onValueChange?.(radixKey === EMPTY_OPTION_SENTINEL ? '' : radixKey)
  }

  const triggerClasses = [
    'ui-select-trigger',
    invalid ? 'ui-input--invalid' : '',
    className
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <Select.Root value={selectedRadixValue} disabled={disabled} onValueChange={handleChange}>
      <Select.Trigger
        id={inputId || id}
        className={triggerClasses}
        aria-invalid={invalid || undefined}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        aria-describedby={ariaDescribedBy}
      >
        <Select.Value placeholder={placeholder} />
        <Select.Icon asChild>
          <ChevronDownIcon className="ui-select-chevron" />
        </Select.Icon>
      </Select.Trigger>

      <Select.Portal>
        <Select.Content className="ui-select-content" position="popper" sideOffset={4}>
          <Select.Viewport className="ui-select-viewport">
            {normalizedOptions.map(opt => (
              <Select.Item key={opt.radixValue} value={opt.radixValue} className="ui-select-item">
                <Select.ItemText>{opt.label}</Select.ItemText>
                <Select.ItemIndicator className="ui-select-indicator">
                  <CheckIcon className="ui-select-check" />
                </Select.ItemIndicator>
              </Select.Item>
            ))}
          </Select.Viewport>
        </Select.Content>
      </Select.Portal>
    </Select.Root>
  )
}
