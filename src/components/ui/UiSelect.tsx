import { useMemo } from 'react'
import { Select } from 'radix-ui'
import { Check as CheckIcon, ChevronDown as ChevronDownIcon } from 'lucide-react'

interface NormalizedOption {
  key: string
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
  placeholder = 'Vyberte...'
}: UiSelectProps) {
  const normalizedOptions = useMemo<NormalizedOption[]>(
    () =>
      options.map(item => {
        if (item !== null && typeof item === 'object') {
          const record = item as Record<string, unknown>
          const val = optionValue ? record[optionValue] : (record.value ?? record.label)
          const lbl = optionLabel ? record[optionLabel] : (record.label ?? val)
          const rawValue = typeof val === 'number' ? val : String(val ?? '')
          return {
            key: String(rawValue),
            label: String(lbl ?? ''),
            rawValue
          }
        }
        const rawValue = typeof item === 'number' ? item : String(item ?? '')
        return {
          key: String(rawValue),
          label: String(rawValue),
          rawValue
        }
      }),
    [options, optionLabel, optionValue]
  )

  const selectedKey = value === null || value === undefined ? '' : String(value)

  const handleChange = (key: string) => {
    const matched = normalizedOptions.find(o => o.key === key)
    onValueChange?.(matched ? matched.rawValue : key)
  }

  return (
    <Select.Root value={selectedKey} disabled={disabled} onValueChange={handleChange}>
      <Select.Trigger
        id={id || inputId}
        className={`ui-select-trigger${invalid ? ' ui-input--invalid' : ''}`}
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
              <Select.Item key={opt.key} value={opt.key} className="ui-select-item">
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
