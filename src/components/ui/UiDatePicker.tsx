import { useEffect, useMemo, useRef, useState, type ChangeEvent, type KeyboardEvent } from 'react'
import { Popover } from 'radix-ui'
import {
  Calendar as CalendarIcon,
  ChevronLeft as ChevronLeftIcon,
  ChevronRight as ChevronRightIcon,
  X as XIcon
} from 'lucide-react'
import { formatDate, formatDateDisplay, parseDate } from '../../utils/dateFormat'

export interface UiDatePickerProps {
  value?: Date | string | null
  onValueChange?: (value: Date | string | null) => void
  id?: string
  inputId?: string
  placeholder?: string
  disabled?: boolean
  invalid?: boolean
}

const MIN_YEAR = 1900
const MAX_YEAR = 2100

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
const years = Array.from({ length: MAX_YEAR - MIN_YEAR + 1 }, (_, i) => MIN_YEAR + i)

function clampYearMonth(year: number, month: number): { year: number; month: number } {
  const normalized = new Date(year, month, 1)
  const y = normalized.getFullYear()
  const m = normalized.getMonth()
  if (y < MIN_YEAR) return { year: MIN_YEAR, month: 0 }
  if (y > MAX_YEAR) return { year: MAX_YEAR, month: 11 }
  return { year: y, month: m }
}

function clampDateToRange(date: Date): Date {
  const y = date.getFullYear()
  if (y < MIN_YEAR) return new Date(MIN_YEAR, 0, 1)
  if (y > MAX_YEAR) return new Date(MAX_YEAR, 11, 31)
  return new Date(y, date.getMonth(), date.getDate())
}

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
      week.push(
        new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + row * 7 + col)
      )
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

function dateIsoKey(date: Date): string {
  return formatDate(date) ?? `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`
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
  const [todayDate, setTodayDate] = useState(() => new Date())
  const [viewMonth, setViewMonth] = useState<{ year: number; month: number }>(() => {
    const base = parseDate(value) ?? new Date()
    return clampYearMonth(base.getFullYear(), base.getMonth())
  })

  const calendarGridRef = useRef<HTMLTableElement | null>(null)
  const pendingFocusDateRef = useRef<string | null>(null)

  const selectedDate = useMemo(() => parseDate(value), [value])
  const displayText = isEditing ? draftText : toDisplay(value)

  useEffect(() => {
    if (!open || !pendingFocusDateRef.current) return
    const targetIso = pendingFocusDateRef.current
    pendingFocusDateRef.current = null
    const btn = calendarGridRef.current?.querySelector<HTMLButtonElement>(
      `button[data-date="${targetIso}"]`
    )
    btn?.focus()
  }, [open, viewMonth])

  const handleOpenChange = (nextOpen: boolean) => {
    if (disabled && nextOpen) return
    setOpen(nextOpen)
    if (nextOpen) {
      const now = new Date()
      setTodayDate(now)
      const base = selectedDate ?? now
      setViewMonth(clampYearMonth(base.getFullYear(), base.getMonth()))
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
    const clean = clampDateToRange(date)
    setIsEditing(false)
    setDraftText(formatDateDisplay(clean))
    onValueChange?.(clean)
    setOpen(false)
  }

  const selectToday = () => {
    const now = new Date()
    setTodayDate(now)
    setViewMonth(clampYearMonth(now.getFullYear(), now.getMonth()))
    onCalendarSelect(now)
  }

  const clearDate = () => {
    setIsEditing(false)
    setDraftText('')
    onValueChange?.(null)
    setOpen(false)
  }

  const stepMonth = (delta: number) => {
    setViewMonth(prev => clampYearMonth(prev.year, prev.month + delta))
  }

  const handleDayKeyDown = (event: KeyboardEvent<HTMLButtonElement>, cellDate: Date) => {
    let target: Date | null = null

    switch (event.key) {
      case 'ArrowLeft':
        target = new Date(cellDate.getFullYear(), cellDate.getMonth(), cellDate.getDate() - 1)
        break
      case 'ArrowRight':
        target = new Date(cellDate.getFullYear(), cellDate.getMonth(), cellDate.getDate() + 1)
        break
      case 'ArrowUp':
        target = new Date(cellDate.getFullYear(), cellDate.getMonth(), cellDate.getDate() - 7)
        break
      case 'ArrowDown':
        target = new Date(cellDate.getFullYear(), cellDate.getMonth(), cellDate.getDate() + 7)
        break
      case 'Home': {
        const dayOffset = (cellDate.getDay() + 6) % 7
        target = new Date(cellDate.getFullYear(), cellDate.getMonth(), cellDate.getDate() - dayOffset)
        break
      }
      case 'End': {
        const dayOffset = (cellDate.getDay() + 6) % 7
        target = new Date(
          cellDate.getFullYear(),
          cellDate.getMonth(),
          cellDate.getDate() + (6 - dayOffset)
        )
        break
      }
      case 'PageUp': {
        const nextMonth = event.shiftKey ? cellDate.getMonth() : cellDate.getMonth() - 1
        const nextYear = event.shiftKey ? cellDate.getFullYear() - 1 : cellDate.getFullYear()
        const maxDay = new Date(nextYear, nextMonth + 1, 0).getDate()
        target = new Date(nextYear, nextMonth, Math.min(cellDate.getDate(), maxDay))
        break
      }
      case 'PageDown': {
        const nextMonth = event.shiftKey ? cellDate.getMonth() : cellDate.getMonth() + 1
        const nextYear = event.shiftKey ? cellDate.getFullYear() + 1 : cellDate.getFullYear()
        const maxDay = new Date(nextYear, nextMonth + 1, 0).getDate()
        target = new Date(nextYear, nextMonth, Math.min(cellDate.getDate(), maxDay))
        break
      }
      default:
        return
    }

    event.preventDefault()
    const clamped = clampDateToRange(target)
    const targetIso = dateIsoKey(clamped)

    if (clamped.getFullYear() !== viewMonth.year || clamped.getMonth() !== viewMonth.month) {
      pendingFocusDateRef.current = targetIso
      setViewMonth(clampYearMonth(clamped.getFullYear(), clamped.getMonth()))
    } else {
      const btn = calendarGridRef.current?.querySelector<HTMLButtonElement>(
        `button[data-date="${targetIso}"]`
      )
      btn?.focus()
    }
  }

  const rows = useMemo(
    () => buildCalendarRows(viewMonth.year, viewMonth.month),
    [viewMonth.year, viewMonth.month]
  )

  const atMinMonth = viewMonth.year === MIN_YEAR && viewMonth.month === 0
  const atMaxMonth = viewMonth.year === MAX_YEAR && viewMonth.month === 11

  const inputClasses = [
    'ui-input ui-datepicker-input',
    invalid ? 'ui-input--invalid' : '',
    Boolean(displayText) && !disabled ? 'ui-datepicker-input--has-clear' : ''
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <Popover.Root open={open} onOpenChange={handleOpenChange}>
      <Popover.Anchor asChild>
        <div id={id} className="ui-datepicker-wrap">
          <div className="ui-datepicker-input-wrap">
            <input
              id={inputId}
              type="text"
              value={displayText}
              placeholder={placeholder}
              disabled={disabled}
              aria-invalid={invalid || undefined}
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
      </Popover.Anchor>

      <Popover.Portal>
        <Popover.Content className="ui-popover" align="start" sideOffset={6}>
          <div className="ui-calendar">
            <div className="ui-calendar-header">
              <button
                type="button"
                className="ui-calendar-nav-btn"
                aria-label="Predchádzajúci mesiac"
                disabled={atMinMonth}
                onClick={() => stepMonth(-1)}
              >
                <ChevronLeftIcon className="ui-calendar-nav-icon" />
              </button>

              <div className="ui-calendar-selects">
                <select
                  className="ui-calendar-select"
                  aria-label="Mesiac"
                  value={viewMonth.month}
                  onChange={e =>
                    setViewMonth(prev => clampYearMonth(prev.year, Number(e.target.value)))
                  }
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
                  onChange={e =>
                    setViewMonth(prev => clampYearMonth(Number(e.target.value), prev.month))
                  }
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
                disabled={atMaxMonth}
                onClick={() => stepMonth(1)}
              >
                <ChevronRightIcon className="ui-calendar-nav-icon" />
              </button>
            </div>

            <table ref={calendarGridRef} className="ui-calendar-grid">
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
                      const isOutOfRange =
                        cellDate.getFullYear() < MIN_YEAR || cellDate.getFullYear() > MAX_YEAR
                      const iso = dateIsoKey(cellDate)
                      return (
                        <td key={iso} className="ui-calendar-cell">
                          <button
                            type="button"
                            className="ui-calendar-day"
                            disabled={isOutOfRange}
                            aria-label={formatDateDisplay(cellDate)}
                            data-date={iso}
                            data-today={isToday ? '' : undefined}
                            data-selected={isSelected ? '' : undefined}
                            data-outside-view={isOutside ? '' : undefined}
                            data-disabled={isOutOfRange ? '' : undefined}
                            onClick={() => onCalendarSelect(cellDate)}
                            onKeyDown={e => handleDayKeyDown(e, cellDate)}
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
