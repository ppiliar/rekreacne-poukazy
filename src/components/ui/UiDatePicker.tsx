import { useMemo, useState, type ChangeEvent } from 'react'
import { Popover } from 'radix-ui'
import {
  Calendar as CalendarIcon,
  ChevronLeft as ChevronLeftIcon,
  ChevronRight as ChevronRightIcon,
  X as XIcon
} from 'lucide-react'
import { formatDateDisplay, parseDate } from '../../utils/dateFormat'

export interface UiDatePickerProps {
  value?: Date | string | null
  onValueChange?: (value: Date | string | null) => void
  id?: string
  inputId?: string
  placeholder?: string
  disabled?: boolean
  invalid?: boolean
}

const months = [
  { value: 0, label: 'Január' },
  { value: 1, label: 'Február' },
  { value: 2, label: 'Marec' },
  { value: 3, label: 'Apríl' },
  { value: 4, label: 'Máj' },
  { value: 5, label: 'Jún' },
  { value: 6, label: 'Júl' },
  { value: 7, label: 'August' },
  { value: 8, label: 'September' },
  { value: 9, label: 'Október' },
  { value: 10, label: 'November' },
  { value: 11, label: 'December' }
]

const weekDays = ['Po', 'Ut', 'St', 'Št', 'Pi', 'So', 'Ne']
const years = Array.from({ length: 201 }, (_, i) => 1900 + i)

function sameDay(a: Date | null, b: Date): boolean {
  return Boolean(
    a &&
      a.getFullYear() === b.getFullYear() &&
      a.getMonth() === b.getMonth() &&
      a.getDate() === b.getDate()
  )
}

function buildCalendarRows(year: number, month: number): Date[][] {
  const firstOfMonth = new Date(year, month, 1)
  const startOffset = (firstOfMonth.getDay() + 6) % 7
  const gridStart = new Date(year, month, 1 - startOffset)

  const rows: Date[][] = []
  for (let row = 0; row < 6; row++) {
    const week: Date[] = []
    for (let col = 0; col < 7; col++) {
      week.push(new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + row * 7 + col))
    }
    rows.push(week)
  }
  return rows
}

function toDisplay(val: Date | string | null | undefined): string {
  const parsed = parseDate(val)
  if (parsed) return formatDateDisplay(parsed)
  if (val === null || val === undefined || val === '' || val === '-') return ''
  return typeof val === 'string' ? val : ''
}

export function UiDatePicker({
  value = null,
  onValueChange,
  id,
  inputId,
  placeholder = 'dd.mm.rrrr',
  disabled = false,
  invalid = false
}: UiDatePickerProps) {
  const [open, setOpen] = useState(false)
  const [isEditing, setIsEditing] = useState(false)
  const [draftText, setDraftText] = useState('')
  const [todayDate] = useState(() => new Date())
  const [viewMonth, setViewMonth] = useState<{ year: number; month: number }>(() => {
    const base = parseDate(value) ?? new Date()
    return { year: base.getFullYear(), month: base.getMonth() }
  })

  const selectedDate = useMemo(() => parseDate(value), [value])
  const displayText = isEditing ? draftText : toDisplay(value)

  const handleOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen)
    if (nextOpen) {
      const base = selectedDate ?? new Date()
      setViewMonth({ year: base.getFullYear(), month: base.getMonth() })
    }
  }

  const onFocus = () => {
    setDraftText(toDisplay(value))
    setIsEditing(true)
  }

  const onTextInput = (e: ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value
    setIsEditing(true)
    setDraftText(raw)

    const trimmed = raw.trim()
    if (!trimmed) {
      onValueChange?.(null)
      return
    }

    const parsed = parseDate(trimmed)
    onValueChange?.(parsed ?? trimmed)
  }

  const onBlur = () => {
    setIsEditing(false)
  }

  const onCalendarSelect = (date: Date) => {
    const clean = new Date(date.getFullYear(), date.getMonth(), date.getDate())
    setIsEditing(false)
    setDraftText(formatDateDisplay(clean))
    onValueChange?.(clean)
    setOpen(false)
  }

  const selectToday = () => {
    const now = new Date()
    setViewMonth({ year: now.getFullYear(), month: now.getMonth() })
    onCalendarSelect(now)
  }

  const clearDate = () => {
    setIsEditing(false)
    setDraftText('')
    onValueChange?.(null)
    setOpen(false)
  }

  const stepMonth = (delta: number) => {
    setViewMonth(prev => {
      const next = new Date(prev.year, prev.month + delta, 1)
      return { year: next.getFullYear(), month: next.getMonth() }
    })
  }

  const rows = useMemo(() => buildCalendarRows(viewMonth.year, viewMonth.month), [viewMonth.year, viewMonth.month])

  const inputClasses = [
    'ui-input ui-datepicker-input',
    invalid ? 'ui-input--invalid' : '',
    Boolean(displayText) && !disabled ? 'ui-datepicker-input--has-clear' : ''
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <Popover.Root open={open} onOpenChange={handleOpenChange}>
      <div id={id} className="ui-datepicker-wrap">
        <div className="ui-datepicker-input-wrap">
          <input
            id={inputId}
            type="text"
            value={displayText}
            placeholder={placeholder}
            disabled={disabled}
            autoComplete="off"
            className={inputClasses}
            onFocus={onFocus}
            onChange={onTextInput}
            onBlur={onBlur}
          />
          {displayText && !disabled && (
            <button
              type="button"
              className="ui-datepicker-clear"
              aria-label="Vymazať dátum"
              onClick={clearDate}
            >
              <XIcon className="ui-datepicker-clear-icon" />
            </button>
          )}
        </div>

        <Popover.Trigger asChild>
          <button
            type="button"
            className="ui-datepicker-trigger"
            disabled={disabled}
            aria-label="Otvoriť kalendár"
          >
            <CalendarIcon className="ui-datepicker-cal-icon" />
          </button>
        </Popover.Trigger>
      </div>

      <Popover.Portal>
        <Popover.Content className="ui-popover" align="start" sideOffset={6}>
          <div className="ui-calendar">
            <div className="ui-calendar-header">
              <button
                type="button"
                className="ui-calendar-nav-btn"
                aria-label="Predchádzajúci mesiac"
                onClick={() => stepMonth(-1)}
              >
                <ChevronLeftIcon className="ui-calendar-nav-icon" />
              </button>

              <div className="ui-calendar-selects">
                <select
                  className="ui-calendar-select"
                  aria-label="Mesiac"
                  value={viewMonth.month}
                  onChange={e => setViewMonth(prev => ({ ...prev, month: Number(e.target.value) }))}
                >
                  {months.map(m => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
                <select
                  className="ui-calendar-select"
                  aria-label="Rok"
                  value={viewMonth.year}
                  onChange={e => setViewMonth(prev => ({ ...prev, year: Number(e.target.value) }))}
                >
                  {years.map(y => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                className="ui-calendar-nav-btn"
                aria-label="Nasledujúci mesiac"
                onClick={() => stepMonth(1)}
              >
                <ChevronRightIcon className="ui-calendar-nav-icon" />
              </button>
            </div>

            <table className="ui-calendar-grid">
              <thead>
                <tr className="ui-calendar-row">
                  {weekDays.map(day => (
                    <th key={day} className="ui-calendar-head-cell" scope="col">
                      {day}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((week, idx) => (
                  <tr key={idx} className="ui-calendar-row">
                    {week.map(cellDate => {
                      const isToday = sameDay(todayDate, cellDate)
                      const isSelected = sameDay(selectedDate, cellDate)
                      const isOutside = cellDate.getMonth() !== viewMonth.month
                      return (
                        <td key={cellDate.toISOString()} className="ui-calendar-cell">
                          <button
                            type="button"
                            className="ui-calendar-day"
                            aria-label={formatDateDisplay(cellDate)}
                            data-today={isToday ? '' : undefined}
                            data-selected={isSelected ? '' : undefined}
                            data-outside-view={isOutside ? '' : undefined}
                            onClick={() => onCalendarSelect(cellDate)}
                          >
                            {cellDate.getDate()}
                          </button>
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="ui-calendar-footer">
              <button type="button" className="ui-calendar-footer-btn" onClick={selectToday}>
                Dnes
              </button>
              <button type="button" className="ui-calendar-footer-btn" onClick={clearDate}>
                Vymazať
              </button>
            </div>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}
