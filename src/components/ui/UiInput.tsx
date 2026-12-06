import type { InputHTMLAttributes, Ref } from 'react'

export interface UiInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> {
  ref?: Ref<HTMLInputElement>
  value?: string | null
  invalid?: boolean
  onValueChange?: (value: string) => void
}

export function UiInput({
  ref,
  value,
  invalid = false,
  onValueChange,
  className = '',
  ...rest
}: UiInputProps) {
  const classes = ['ui-input', invalid ? 'ui-input--invalid' : '', className].filter(Boolean).join(' ')

  return (
    <input
      ref={ref}
      value={value ?? ''}
      aria-invalid={invalid || undefined}
      className={classes}
      onChange={e => onValueChange?.(e.target.value)}
      {...rest}
    />
  )
}
