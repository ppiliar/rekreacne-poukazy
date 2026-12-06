import { Checkbox } from 'radix-ui'
import { Check as CheckIcon } from 'lucide-react'

export interface UiCheckboxProps {
  checked?: boolean
  id?: string
  disabled?: boolean
  onCheckedChange?: (checked: boolean) => void
}

export function UiCheckbox({ checked = false, id, disabled = false, onCheckedChange }: UiCheckboxProps) {
  return (
    <Checkbox.Root
      id={id}
      checked={Boolean(checked)}
      disabled={disabled}
      className="ui-checkbox"
      onCheckedChange={val => onCheckedChange?.(val === true)}
    >
      <Checkbox.Indicator className="ui-checkbox-indicator">
        <CheckIcon className="ui-checkbox-icon" />
      </Checkbox.Indicator>
    </Checkbox.Root>
  )
}
