import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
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
import { UiNumberInput } from '../src/components/ui/UiNumberInput'
import { UiDataTable } from '../src/components/ui/UiDataTable'
import { UiDatePicker } from '../src/components/ui/UiDatePicker'

describe('toastService and confirmService', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    resetToasts()
    resetConfirm()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  test('toastService adds, removes, and auto-expires messages', () => {
    toastService.add({ severity: 'success', summary: 'OK', detail: 'Saved', life: 2000 })
    expect(getToastSnapshot()).toHaveLength(1)
    expect(getToastSnapshot()[0].detail).toBe('Saved')

    vi.advanceTimersByTime(2000)
    expect(getToastSnapshot()).toHaveLength(0)

    toastService.add({ severity: 'error', summary: 'Err', detail: 'Boom', life: 0 })
    expect(getToastSnapshot()).toHaveLength(1)
    toastService.remove(getToastSnapshot()[0].id)
    expect(getToastSnapshot()).toHaveLength(0)
  })

  test('confirmService handles require, accept, and reject', async () => {
    const onAccept = vi.fn()
    const onReject = vi.fn()

    confirmService.require({
      header: 'Confirm',
      message: 'Proceed?',
      accept: onAccept,
      reject: onReject
    })

    expect(getConfirmSnapshot().open).toBe(true)
    expect(getConfirmSnapshot().options?.message).toBe('Proceed?')

    await handleConfirmAccept()
    expect(getConfirmSnapshot().open).toBe(false)
    expect(onAccept).toHaveBeenCalledTimes(1)
    expect(onReject).not.toHaveBeenCalled()

    confirmService.require({
      message: 'Cancel?',
      accept: onAccept,
      reject: onReject
    })
    handleConfirmReject()
    expect(getConfirmSnapshot().open).toBe(false)
    expect(onReject).toHaveBeenCalledTimes(1)
  })
})

describe('UiNumberInput', () => {
  test('parses Slovak comma and dot decimals and formats on blur', () => {
    const onValueChange = vi.fn()
    function ControlledNumberInput() {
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

    const { container } = render(<ControlledNumberInput />)

    const input = container.querySelector('#suma input') as HTMLInputElement
    fireEvent.focus(input)
    fireEvent.change(input, { target: { value: '123,45' } })
    expect(onValueChange).toHaveBeenLastCalledWith(123.45)

    fireEvent.blur(input)
    expect(input.value).toBe('123,45')
    expect(container.querySelector('.ui-addon')?.textContent).toBe('€')
  })
})

describe('UiDataTable', () => {
  test('sorts Slovak strings and numbers and renders empty state', () => {
    const columns = [
      { key: 'Priezvisko', label: 'Priezvisko', sortable: true },
      { key: 'Suma', label: 'Suma', sortable: true, align: 'right' as const }
    ]

    const { container, rerender } = render(
      <UiDataTable
        value={[
          { ID: 1, Priezvisko: 'Štefánik', Suma: 200 },
          { ID: 2, Priezvisko: 'Horváth', Suma: 50 },
          { ID: 3, Priezvisko: 'Čapek', Suma: 100 }
        ]}
        columns={columns}
        sortField="Priezvisko"
        sortOrder={1}
      />
    )

    const firstPass = Array.from(container.querySelectorAll('tbody tr td:first-child')).map(td => td.textContent)
    expect(firstPass).toEqual(['Čapek', 'Horváth', 'Štefánik'])

    const secondHeaderBtn = container.querySelector('th:nth-child(2) button') as HTMLButtonElement
    fireEvent.click(secondHeaderBtn)
    const numericAsc = Array.from(container.querySelectorAll('tbody tr td:nth-child(2)')).map(td => td.textContent)
    expect(numericAsc).toEqual(['50', '100', '200'])

    rerender(<UiDataTable value={[]} columns={columns} />)
    expect(container.querySelector('.empty-state')?.textContent).toContain('Žiadne záznamy')
  })
})

describe('UiDatePicker', () => {
  test('parses manual Slovak date entry and clears value', () => {
    const onValueChange = vi.fn()
    const { container } = render(
      <UiDatePicker id="datum" inputId="datum-input" value={null} onValueChange={onValueChange} />
    )

    const input = container.querySelector('#datum-input') as HTMLInputElement
    fireEvent.change(input, { target: { value: '15.05.2025' } })

    const emitted = onValueChange.mock.calls[onValueChange.mock.calls.length - 1]?.[0]
    expect(emitted).toBeInstanceOf(Date)
    expect((emitted as Date).getFullYear()).toBe(2025)
    expect((emitted as Date).getMonth()).toBe(4)
    expect((emitted as Date).getDate()).toBe(15)

    fireEvent.click(screen.getByRole('button', { name: 'Vymazať dátum' }))
    expect(onValueChange).toHaveBeenLastCalledWith(null)
    expect(input.value).toBe('')
  })
})
