import { useCallback, useEffect, useRef, type Ref, type TextareaHTMLAttributes } from 'react'

export interface UiTextareaProps extends Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'value' | 'onChange'> {
  ref?: Ref<HTMLTextAreaElement>
  value?: string | null
  rows?: number
  autoResize?: boolean
  invalid?: boolean
  onValueChange?: (value: string) => void
}

export function UiTextarea({
  ref,
  value,
  rows = 3,
  autoResize = false,
  invalid = false,
  onValueChange,
  className = '',
  ...rest
}: UiTextareaProps) {
  const innerRef = useRef<HTMLTextAreaElement | null>(null)

  const assignRef = useCallback(
    (node: HTMLTextAreaElement | null) => {
      innerRef.current = node
      if (typeof ref === 'function') {
        ref(node)
      } else if (ref && typeof ref === 'object') {
        ;(ref as { current: HTMLTextAreaElement | null }).current = node
      }
    },
    [ref]
  )

  const resize = useCallback(() => {
    const el = innerRef.current
    if (!autoResize || !el) return
    el.style.height = 'auto'
    const computed = typeof window !== 'undefined' ? window.getComputedStyle(el) : null
    const borderTop = computed ? Number.parseFloat(computed.borderTopWidth) || 0 : 0
    const borderBottom = computed ? Number.parseFloat(computed.borderBottomWidth) || 0 : 0
    el.style.height = `${el.scrollHeight + borderTop + borderBottom}px`
  }, [autoResize])

  useEffect(() => {
    resize()
  }, [value, resize])

  useEffect(() => {
    const el = innerRef.current
    if (!autoResize || !el || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => {
      resize()
    })
    observer.observe(el)
    return () => {
      observer.disconnect()
    }
  }, [autoResize, resize])

  const classes = [
    'ui-input ui-textarea',
    autoResize ? 'ui-textarea--auto' : '',
    invalid ? 'ui-input--invalid' : '',
    className
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <textarea
      ref={assignRef}
      value={value ?? ''}
      rows={rows}
      aria-invalid={invalid || undefined}
      className={classes}
      onChange={e => onValueChange?.(e.target.value)}
      {...rest}
    />
  )
}
