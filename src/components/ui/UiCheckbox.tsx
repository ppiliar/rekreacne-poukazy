import { Checkbox } from 'radix-ui'
import { Check as CheckIcon } from 'lucide-react'

export interface UiCheckboxProps {
  checked?: boolean
  id?: string
  name?: string
  required?: boolean
  disabled?: boolean
  className?: string
  'aria-label'?: string
  'aria-labelledby'?: string
  'aria-describedby'?: string
  onCheckedChange?: (checked: boolean) => void
}

export function UiCheckbox({
  checked = false,
  id,
  name,
  required = false,
  disabled = false,
  className = '',
  'aria-label': ariaLabel,
  'aria-labelledby': ariaLabelledBy,
  'aria-describedby': ariaDescribedBy,
  onCheckedChange
}: UiCheckboxProps) {
  const classes = ['ui-checkbox', className].filter(Boolean).join(' ')

  return (
    <Checkbox.Root
      id={id}
      name={name}
      required={required}
      checked={Boolean(checked)}
      disabled={disabled}
      className={classes}
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledBy}
      aria-describedby={ariaDescribedBy}
      onCheckedChange={val => onCheckedChange?.(val === true)}
    >
      <Checkbox.Indicator className="ui-checkbox-indicator">
        <CheckIcon className="ui-checkbox-icon" />
      </Checkbox.Indicator>
    </Checkbox.Root>
  )
}
