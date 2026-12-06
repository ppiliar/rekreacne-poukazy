import { useState } from 'react'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { Tooltip } from 'radix-ui'
import {
  getToastSnapshot,
  resetToasts,
  toastService
} from '../src/utils/toast'
import {
  confirmService,
  getConfirmSnapshot,
  handleConfirmAccept,
  handleConfirmReject,
  resetConfirm
} from '../src/utils/confirm'
import { AppToast } from '../src/components/ui/AppToast'
import { AppConfirmDialog } from '../src/components/ui/AppConfirmDialog'
import { UiNumberInput } from '../src/components/ui/UiNumberInput'
import { UiDataTable } from '../src/components/ui/UiDataTable'
import { UiDatePicker } from '../src/components/ui/UiDatePicker'
import { UiSelect } from '../src/components/ui/UiSelect'
import { UiTextarea } from '../src/components/ui/UiTextarea'
import { UiProgressRing } from '../src/components/ui/UiProgressRing'
import { UiTooltip } from '../src/components/ui/UiTooltip'
import { UiInput } from '../src/components/ui/UiInput'

describe('toastService and AppToast', () => {
  beforeEach(() => {
    resetToasts()
  })

  test('toastService adds, caps stack size, and removes messages cleanly', () => {
    toastService.add({ severity: 'success', summary: 'OK', detail: 'Saved', life: 2000 })
    expect(getToastSnapshot()).toHaveLength(1)
    expect(getToastSnapshot()[0].detail).toBe('Saved')

    for (let i = 0; i < 6; i++) {
      toastService.add({ severity: 'info', summary: `Info ${i}`, life: 3000 })
    }
    expect(getToastSnapshot().length).toBeLessThanOrEqual(5)

    const id = getToastSnapshot()[0].id
    toastService.remove(id)
    expect(getToastSnapshot().some(t => t.id === id)).toBe(false)
  })

  test('AppToast renders severity icons and keeps life=0 toasts open', () => {
    render(<AppToast />)
    act(() => {
      toastService.add({ severity: 'error', summary: 'Chyba', detail: 'Sticky error', life: 0 })
    })
    expect(screen.getByText('Chyba')).toBeTruthy()
    expect(screen.getByText('Sticky error')).toBeTruthy()
    expect(document.querySelector('.ui-toast-icon--error')).toBeTruthy()
  })
})

describe('confirmService and AppConfirmDialog', () => {
  beforeEach(() => {
    resetConfirm()
  })

  test('confirmService handles require, async busy state, queueing, and reject', async () => {
    let resolveAccept!: () => void
    const onAccept = vi.fn(
      () =>
        new Promise<void>(resolve => {
          resolveAccept = resolve
        })
    )
    const onReject = vi.fn()

    confirmService.require({
      header: 'Confirm 1',
      message: 'Proceed?',
      severity: 'danger',
      accept: onAccept,
      reject: onReject
    })
    // Second dialog is queued rather than overwriting
    confirmService.require({
      header: 'Confirm 2',
      message: 'Next?',
      reject: onReject
    })

    expect(getConfirmSnapshot().open).toBe(true)
    expect(getConfirmSnapshot().options?.message).toBe('Proceed?')

    const acceptPromise = handleConfirmAccept()
    expect(getConfirmSnapshot().open).toBe(true)
    expect(getConfirmSnapshot().busy).toBe(true)

    // Reject is ignored while busy
    handleConfirmReject()
    expect(getConfirmSnapshot().open).toBe(true)

    resolveAccept()
    await acceptPromise

    // Queue advances to second confirm
    expect(getConfirmSnapshot().open).toBe(true)
    expect(getConfirmSnapshot().busy).toBe(false)
    expect(getConfirmSnapshot().options?.message).toBe('Next?')
    expect(onAccept).toHaveBeenCalledTimes(1)

    handleConfirmReject()
    expect(getConfirmSnapshot().open).toBe(false)
    expect(onReject).toHaveBeenCalledTimes(1)
  })

  test('AppConfirmDialog calls reject only once on Escape', () => {
    const onReject = vi.fn()
    render(<AppConfirmDialog />)

    act(() => {
      confirmService.require({
        header: 'Potvrdiť',
        message: 'Naozaj?',
        severity: 'danger',
        reject: onReject
      })
    })

    const dialog = screen.getByRole('alertdialog')
    fireEvent.keyDown(dialog, { key: 'Escape' })
    expect(onReject).toHaveBeenCalledTimes(1)
    expect(getConfirmSnapshot().open).toBe(false)
  })
})

describe('UiNumberInput', () => {
  test('parses Slovak comma and dot decimals, formats on blur, and reverts invalid typos instead of clamping to min', () => {
    const onValueChange = vi.fn()
    function ControlledNumberInput() {
      const [val, setVal] = useState<number | null>(2025)
      return (
        <UiNumberInput
          id="rok"
          inputId="rok-input"
          value={val}
          onValueChange={next => {
            setVal(next)
            onValueChange(next)
          }}
          minFractionDigits={0}
          maxFractionDigits={0}
          min={1900}
          max={2100}
        />
      )
    }

    const { container } = render(<ControlledNumberInput />)
    const input = container.querySelector('#rok-input') as HTMLInputElement
    expect(input.getAttribute('inputMode') || input.inputMode).toBe('numeric')

    // Invalid typo "2025a" must NOT corrupt value to 1900 on blur
    fireEvent.focus(input)
    fireEvent.change(input, { target: { value: '2025a' } })
    expect(input.getAttribute('aria-invalid')).toBe('true')

    // Enter while invalid is blocked so stale value isn't accidentally submitted
    const enterEvent = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
    act(() => {
      input.dispatchEvent(enterEvent)
    })
    expect(enterEvent.defaultPrevented).toBe(true)

    fireEvent.blur(input)
    expect(input.value).toBe('2025')
    expect(onValueChange).not.toHaveBeenCalledWith(1900)
  })

  test('formats Slovak comma when minFractionDigits=0 and skips draft freeze when readOnly', () => {
    const { container, rerender } = render(
      <UiNumberInput
        id="prep"
        inputId="prep-input"
        value={12.5}
        minFractionDigits={0}
        maxFractionDigits={2}
        readOnly
        suffix="€"
      />
    )

    const input = container.querySelector('#prep-input') as HTMLInputElement
    expect(input.value).toBe('12,5')
    expect(container.querySelector('.ui-addon')?.textContent).toBe('€')

    // Focusing readOnly must not freeze external value updates
    fireEvent.focus(input)
    rerender(
      <UiNumberInput
        id="prep"
        inputId="prep-input"
        value={55}
        minFractionDigits={0}
        maxFractionDigits={2}
        readOnly
        suffix="€"
      />
    )
    expect(input.value).toBe('55')
  })

  test('parses Slovak comma and dot decimals with suffix on blur', () => {
    const onValueChange = vi.fn()
    function ControlledSuma() {
      const [val, setVal] = useState<number | null>(null)
      return (
        <UiNumberInput
          id="suma"
          inputId="suma-input"
          value={val}
          onValueChange={next => {
            setVal(next)
            onValueChange(next)
          }}
          minFractionDigits={2}
          maxFractionDigits={2}
          min={0}
          suffix="€"
        />
      )
    }

    const { container } = render(<ControlledSuma />)
    const input = container.querySelector('#suma input') as HTMLInputElement
    fireEvent.focus(input)
    fireEvent.change(input, { target: { value: '123,45' } })
    expect(onValueChange).toHaveBeenLastCalledWith(123.45)

    fireEvent.blur(input)
    expect(input.value).toBe('123,45')
  })
})

describe('UiDataTable', () => {
  test('sorts Slovak strings, numbers, treats "-" as empty, hides empty state while loading, and supports onRowClick', () => {
    const onRowClick = vi.fn()
    const columns = [
      { key: 'Priezvisko', label: 'Priezvisko', sortable: true },
      { key: 'Datum', label: 'Dátum', sortable: true },
      { key: 'Suma', label: 'Suma', sortable: true, align: 'right' as const },
      {
        key: 'actions',
        label: 'Akcie',
        render: () => (
          <button type="button">
            <svg data-testid="row-action-svg">
              <path d="M0 0h10v10H0z" />
            </svg>
          </button>
        )
      }
    ]

    const { container, rerender } = render(
      <UiDataTable
        value={[]}
        columns={columns}
        loading={true}
        empty={<div className="empty-state">Žiadne dáta</div>}
      />
    )
    // While loading, empty state message must NOT flash
    expect(container.textContent).toContain('Načítavam...')
    expect(container.textContent).not.toContain('Žiadne dáta')

    rerender(
      <UiDataTable
        value={[
          { ID: 1, Priezvisko: 'Štefánik', Datum: '-', Suma: 200 },
          { ID: 2, Priezvisko: 'Horváth', Datum: '2025-05-01', Suma: 50 },
          { ID: 3, Priezvisko: 'Čapek', Datum: '2025-01-10', Suma: 100 }
        ]}
        columns={columns}
        sortField="Priezvisko"
        sortOrder={1}
        onRowClick={onRowClick}
      />
    )

    const firstPass = Array.from(container.querySelectorAll('tbody tr td:first-child')).map(td => td.textContent)
    expect(firstPass).toEqual(['Čapek', 'Horváth', 'Štefánik'])

    // Clicking date header sorts "-" to the end even ascending
    const dateBtn = container.querySelector('th:nth-child(2) button') as HTMLButtonElement
    fireEvent.click(dateBtn)
    const datesAsc = Array.from(container.querySelectorAll('tbody tr td:nth-child(2)')).map(td => td.textContent)
    expect(datesAsc).toEqual(['2025-01-10', '2025-05-01', '-'])

    // Clicking a non-interactive cell fires onRowClick, clicking nested button does not
    const firstRowCell = container.querySelector('tbody tr td:first-child') as HTMLElement
    fireEvent.click(firstRowCell)
    expect(onRowClick).toHaveBeenCalledTimes(1)

    const actionBtn = container.querySelector('tbody tr button') as HTMLButtonElement
    fireEvent.click(actionBtn)
    expect(onRowClick).toHaveBeenCalledTimes(1)

    const actionSvgPath = container.querySelector('tbody tr svg path') as SVGPathElement
    fireEvent.click(actionSvgPath)
    expect(onRowClick).toHaveBeenCalledTimes(1)

    rerender(<UiDataTable value={[]} columns={columns} />)
    expect(container.querySelector('.empty-state')?.textContent).toContain('Žiadne záznamy')
  })
})

describe('UiDatePicker', () => {
  test('parses manual and spaced Slovak date entry, clears value, and clamps calendar month stepping', () => {
    const onValueChange = vi.fn()
    const { container } = render(
      <UiDatePicker id="datum" inputId="datum-input" value={null} invalid onValueChange={onValueChange} />
    )

    const input = container.querySelector('#datum-input') as HTMLInputElement
    expect(input.getAttribute('aria-invalid')).toBe('true')

    fireEvent.change(input, { target: { value: '15. 05. 2025' } })

    const emitted = onValueChange.mock.calls[onValueChange.mock.calls.length - 1]?.[0]
    expect(emitted).toBeInstanceOf(Date)
    expect((emitted as Date).getFullYear()).toBe(2025)
    expect((emitted as Date).getMonth()).toBe(4)
    expect((emitted as Date).getDate()).toBe(15)

    fireEvent.click(screen.getByRole('button', { name: 'Vymazať dátum' }))
    expect(onValueChange).toHaveBeenLastCalledWith(null)
    expect(input.value).toBe('')

    // Open calendar and verify clamping at Jan 1900
    fireEvent.click(screen.getByRole('button', { name: 'Otvoriť kalendár' }))
    const yearSelect = screen.getByLabelText('Rok') as HTMLSelectElement
    const monthSelect = screen.getByLabelText('Mesiac') as HTMLSelectElement
    fireEvent.change(yearSelect, { target: { value: '1900' } })
    fireEvent.change(monthSelect, { target: { value: '0' } })

    const prevBtn = screen.getByRole('button', { name: 'Predchádzajúci mesiac' }) as HTMLButtonElement
    expect(prevBtn.disabled).toBe(true)
  })
})

describe('UiSelect, UiInput, UiTextarea, UiProgressRing, UiTooltip', () => {
  test('UiSelect safely handles empty option values and prioritizes inputId', () => {
    const { container } = render(
      <UiSelect
        id="outer-id"
        inputId="inner-id"
        invalid
        value=""
        options={[
          { label: 'Prázdne', value: '' },
          { label: 'Aktívne', value: 'active' }
        ]}
      />
    )
    const trigger = container.querySelector('#inner-id')
    expect(trigger).toBeTruthy()
    expect(trigger?.getAttribute('aria-invalid')).toBe('true')
  })

  test('UiInput and UiTextarea emit aria-invalid and UiTextarea sets autoResize class', () => {
    const { container } = render(
      <>
        <UiInput id="inp" value="a" invalid />
        <UiTextarea id="txt" value="hello" autoResize invalid />
      </>
    )
    expect(container.querySelector('#inp')?.getAttribute('aria-invalid')).toBe('true')
    const txt = container.querySelector('#txt')
    expect(txt?.getAttribute('aria-invalid')).toBe('true')
    expect(txt?.className).toContain('ui-textarea--auto')
  })

  test('UiProgressRing provides aria-label and hides stroke at 0%', () => {
    const { container } = render(<UiProgressRing value={0} />)
    const bar = screen.getByRole('progressbar')
    expect(bar.getAttribute('aria-label')).toBeTruthy()
    const fill = container.querySelector('.ui-ring-fill')
    expect(fill?.getAttribute('stroke-opacity')).toBe('0')
  })

  test('UiTooltip skips tooltip wrapper when text is empty', () => {
    render(
      <Tooltip.Provider>
        <UiTooltip text="">
          <button type="button">Solo</button>
        </UiTooltip>
      </Tooltip.Provider>
    )
    expect(screen.getByRole('button', { name: 'Solo' })).toBeTruthy()
  })
})
