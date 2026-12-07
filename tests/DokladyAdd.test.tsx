import { beforeEach, describe, expect, test, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Tooltip } from 'radix-ui'

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn()
}))

import { invoke } from '@tauri-apps/api/core'
import { AppProvider } from '../src/context/AppContext'
import { DokladyAdd } from '../src/components/DokladyAdd'
import { resetConfirm } from '../src/utils/confirm'
import { resetToasts, toastService } from '../src/utils/toast'
import type { ViewName } from '../src/types/models'

const mockedInvoke = vi.mocked(invoke)

function renderDokladyAdd(compData: number | string = 10, onSwitch = vi.fn<(view: ViewName, data?: unknown) => void>()) {
  return render(
    <AppProvider>
      <Tooltip.Provider>
        <DokladyAdd compData={compData} onSwitch={onSwitch} />
      </Tooltip.Provider>
    </AppProvider>
  )
}

async function selectOption(triggerId: string, optionText: string) {
  const trigger = document.getElementById(triggerId)!
  fireEvent.keyDown(trigger, { key: 'Enter' })
  const option = await screen.findByRole('option', { name: optionText })
  fireEvent.click(option)
}

describe('DokladyAdd', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    resetToasts()
    resetConfirm()
  })

  test('auto-calculates preplatene using only approved existing sums, shows cap notice, and loads once on mount', async () => {
    const year = new Date().getFullYear()

    mockedInvoke.mockImplementation(async cmd => {
      if (cmd === 'get_zamestnanec') {
        return { ID: 10, Meno: 'Ján', Priezvisko: 'Novák', Archivovany: 0, UvazokPercent: 100, DokladyCount: 2 }
      }
      if (cmd === 'get_doklady') {
        return [
          { ID: 1, Preplatene: 200, Suma: 0, Datum: '-', Schvalene: 'Schválené', Poznamka: '', Rok: year, ZAM_ID: 10 },
          { ID: 2, Preplatene: 50, Suma: 0, Datum: '-', Schvalene: 'Čakajúce', Poznamka: '', Rok: year, ZAM_ID: 10 }
        ]
      }
      throw new Error(`unexpected invoke ${cmd}`)
    })

    renderDokladyAdd(10)

    await waitFor(() => expect(mockedInvoke.mock.calls.filter(c => c[0] === 'get_doklady')).toHaveLength(1))

    const sumaInput = document.getElementById('suma-input') as HTMLInputElement
    const preplateneInput = document.getElementById('preplatene-input') as HTMLInputElement

    fireEvent.focus(sumaInput)
    fireEvent.change(sumaInput, { target: { value: '1000' } })
    await waitFor(() => expect(preplateneInput.value).toBe('75,00'))
    expect(screen.getByText('Krátené na zostávajúci limit 75,00 € (55 % by bolo 550,00 €)')).toBeTruthy()
    expect(screen.queryByText(/Zostáva z limitu/)).toBeNull()

    await selectOption('schvalene', 'Zamietnuté')
    await waitFor(() => expect(preplateneInput.value).toBe('0,00'))
    expect(screen.getByText(`Zostáva z limitu ${year}: 75,00 €`)).toBeTruthy()
  })

  test('requires valid date matching rok when status is Schválené and offers 1-click year sync', async () => {
    const toastSpy = vi.spyOn(toastService, 'add')
    const onSwitch = vi.fn<(view: ViewName, data?: unknown) => void>()

    mockedInvoke.mockImplementation(async cmd => {
      if (cmd === 'get_zamestnanec') {
        return { ID: 10, Meno: 'Ján', Priezvisko: 'Novák', Archivovany: 0, UvazokPercent: 100, DokladyCount: 0 }
      }
      if (cmd === 'get_doklady') return []
      if (cmd === 'add_doklad') return null
      throw new Error(`unexpected invoke ${cmd}`)
    })

    renderDokladyAdd(10, onSwitch)
    await waitFor(() => expect(mockedInvoke).toHaveBeenCalledWith('get_doklady', { zamId: 10, rok: expect.any(Number) }))

    const sumaInput = document.getElementById('suma-input') as HTMLInputElement
    const rokInput = document.getElementById('rok-input') as HTMLInputElement
    const datumInput = document.getElementById('datum-input') as HTMLInputElement
    const poznamkaInput = document.getElementById('poznamka') as HTMLTextAreaElement

    fireEvent.focus(sumaInput)
    fireEvent.change(sumaInput, { target: { value: '100' } })
    await selectOption('schvalene', 'Schválené')

    // Missing date when Schválené -> blocked
    fireEvent.click(screen.getByRole('button', { name: 'Pridať' }))
    expect(toastSpy).toHaveBeenCalledWith(expect.objectContaining({ severity: 'warn' }))
    expect(mockedInvoke).not.toHaveBeenCalledWith('add_doklad', expect.anything())

    // Date in different year -> mismatch hint + 1-click sync button
    fireEvent.focus(rokInput)
    fireEvent.change(rokInput, { target: { value: '2026' } })
    fireEvent.blur(rokInput)
    fireEvent.change(datumInput, { target: { value: '02.01.2025' } })
    const syncBtn = await screen.findByRole('button', { name: 'Nastaviť rok na 2025' })
    fireEvent.click(syncBtn)
    await waitFor(() => expect(rokInput.value).toBe('2025'))

    fireEvent.change(poznamkaInput, { target: { value: ' x ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Pridať' }))

    await waitFor(() =>
      expect(mockedInvoke).toHaveBeenCalledWith('add_doklad', {
        suma: 100,
        zamId: 10,
        rok: 2025,
        schvalene: 'Schválené',
        poznamka: 'x',
        datum: '2025-01-02'
      })
    )
    expect(onSwitch).toHaveBeenCalledWith('Doklady', 10)
  })

  test('submit formats null date to dash for pending voucher and shows error if limit fetch fails', async () => {
    mockedInvoke.mockImplementation(async cmd => {
      if (cmd === 'get_zamestnanec') {
        return { ID: 11, Meno: 'Ján', Priezvisko: 'Novák', Archivovany: 0, UvazokPercent: 100, DokladyCount: 0 }
      }
      if (cmd === 'get_doklady') throw new Error('read failed')
      if (cmd === 'add_doklad') return null
      throw new Error(`unexpected invoke ${cmd}`)
    })

    renderDokladyAdd(11)
    expect(await screen.findByText('Nepodarilo sa načítať zostávajúci ročný limit.')).toBeTruthy()

    const sumaInput = document.getElementById('suma-input') as HTMLInputElement
    fireEvent.focus(sumaInput)
    fireEvent.change(sumaInput, { target: { value: '150' } })

    fireEvent.click(screen.getByRole('button', { name: 'Pridať' }))

    await waitFor(() =>
      expect(mockedInvoke).toHaveBeenCalledWith(
        'add_doklad',
        expect.objectContaining({
          datum: '-'
        })
      )
    )
  })

  test('applies prorated 137,50 € annual limit and shows 50 % badge for part-time employee', async () => {
    mockedInvoke.mockImplementation(async cmd => {
      if (cmd === 'get_zamestnanec') {
        return { ID: 20, Meno: 'Anna', Priezvisko: 'Polovičná', Archivovany: 0, UvazokPercent: 50, DokladyCount: 0 }
      }
      if (cmd === 'get_doklady') return []
      throw new Error(`unexpected invoke ${cmd}`)
    })

    const year = new Date().getFullYear()
    renderDokladyAdd(20)
    expect(await screen.findByText('50 %')).toBeTruthy()
    expect(screen.getByText(`Zostáva z limitu ${year}: 137,50 €`)).toBeTruthy()

    const sumaInput = document.getElementById('suma-input') as HTMLInputElement
    const preplateneInput = document.getElementById('preplatene-input') as HTMLInputElement

    fireEvent.focus(sumaInput)
    fireEvent.change(sumaInput, { target: { value: '400' } })
    await waitFor(() => expect(preplateneInput.value).toBe('137,50'))
    expect(screen.getByText('Krátené na zostávajúci limit 137,50 € (55 % by bolo 220,00 €)')).toBeTruthy()
  })
})
