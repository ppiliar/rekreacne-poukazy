import type { HTMLAttributes } from 'react'

export interface UiTagProps extends HTMLAttributes<HTMLSpanElement> {
  value: string
  severity?: 'success' | 'warn' | 'danger' | 'info' | 'secondary'
}

export function UiTag({ value, severity = 'secondary', className = '', ...rest }: UiTagProps) {
  const classes = ['ui-tag', `ui-tag--${severity}`, className].filter(Boolean).join(' ')
  return (
    <span className={classes} {...rest}>
      {value}
    </span>
  )
}
