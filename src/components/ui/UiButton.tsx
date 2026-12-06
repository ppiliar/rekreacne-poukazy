import type { ButtonHTMLAttributes, ReactNode, Ref } from 'react'

export interface UiButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  ref?: Ref<HTMLButtonElement>
  label?: string
  severity?: 'primary' | 'secondary' | 'info' | 'warn' | 'danger'
  outlined?: boolean
  text?: boolean
  rounded?: boolean
  size?: 'small' | 'normal'
  loading?: boolean
  icon?: ReactNode
}

export function UiButton({
  ref,
  label,
  severity = 'primary',
  outlined = false,
  text = false,
  rounded = false,
  size = 'normal',
  type = 'button',
  disabled = false,
  loading = false,
  icon,
  children,
  className = '',
  ...rest
}: UiButtonProps) {
  const hasChildren =
    children !== undefined && children !== null && children !== false && children !== ''
  const hasLabel = hasChildren || Boolean(label)
  const classes = [
    'ui-btn',
    `ui-btn--${severity}`,
    outlined ? 'ui-btn--outlined' : '',
    text ? 'ui-btn--text' : '',
    rounded ? 'ui-btn--rounded' : '',
    size === 'small' ? 'ui-btn--small' : '',
    !hasLabel ? 'ui-btn--icon-only' : '',
    className
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <button
      ref={ref}
      type={type}
      className={classes}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading ? <span className="ui-btn-spinner" aria-hidden="true" /> : icon}
      {hasLabel && <span className="ui-btn-label">{hasChildren ? children : label}</span>}
    </button>
  )
}
