export interface UiTagProps {
  value: string
  severity?: 'success' | 'warn' | 'danger' | 'info' | 'secondary'
}

export function UiTag({ value, severity = 'secondary' }: UiTagProps) {
  return <span className={`ui-tag ui-tag--${severity}`}>{value}</span>
}
