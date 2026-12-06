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
    if (!autoResize || !innerRef.current) return
    innerRef.current.style.height = 'auto'
    innerRef.current.style.height = `${innerRef.current.scrollHeight}px`
  }, [autoResize])

  useEffect(() => {
    resize()
  }, [value, resize])

  const classes = ['ui-input ui-textarea', invalid ? 'ui-input--invalid' : '', className].filter(Boolean).join(' ')

  return (
    <textarea
      ref={assignRef}
      value={value ?? ''}
      rows={rows}
      className={classes}
      onChange={e => {
        onValueChange?.(e.target.value)
        resize()
      }}
      {...rest}
    />
  )
}
