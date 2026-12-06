import { beforeEach, describe, expect, test, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Tooltip } from 'radix-ui'

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn()
}))

import { invoke } from '@tauri-apps/api/core'
import { AppProvider } from '../src/context/AppContext'
import { DokladyEdit } from '../src/components/DokladyEdit'
import { confirmService, resetConfirm } from '../src/utils/confirm'
import { resetToasts, toastService } from '../src/utils/toast'
import type { DokladEditPayload, ViewName } from '../src/types/models'

const mockedInvoke = vi.mocked(invoke)

function renderDokladyEdit(
  compData: DokladEditPayload = { zamId: 10, dokladId: 7 },
  onSwitch = vi.fn<(view: ViewName, data?: unknown) => void>()
) {
  return render(
    <AppProvider>
      <Tooltip.Provider>
        <DokladyEdit compData={compData} onSwitch={onSwitch} />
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

describe('DokladyEdit', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    resetToasts()
    resetConfirm()
  })

  test('loads doklad on mount, maps dash date to empty, and excludes current doc from cap calculation', async () => {
    mockedInvoke.mockImplementation(async (cmd, args) => {
      if (cmd === 'get_doklad') {
        expect(args).toEqual({ id: 7 })
        return {
          ID: 7,
          Suma: 1000,
          Preplatene: 0,
          Datum: '-',
          Schvalene: 'Schválené',
          Poznamka: 'n',
          Rok: 2025,
          ZAM_ID: 10
        }
      }
      if (cmd === 'get_zamestnanec') {
        return { ID: 10, Meno: 'Ján', Priezvisko: 'Novák', Archivovany: 0, DokladyCount: 3 }
      }
      if (cmd === 'get_doklady') {
        return [
          { ID: 7, Preplatene: 100, Schvalene: 'Schválené' },
          { ID: 8, Preplatene: 200, Schvalene: 'Schválené' },
          { ID: 9, Preplatene: 50, Schvalene: 'Čakajúce' }
        ]
      }
      throw new Error(`unexpected invoke ${cmd}`)
    })

    renderDokladyEdit({ zamId: 10, dokladId: 7 })

    await waitFor(() => expect(mockedInvoke).toHaveBeenCalledWith('get_doklad', { id: 7 }))
    const datumInput = document.getElementById('datum-input') as HTMLInputElement
    const rokInput = document.getElementById('rok-input') as HTMLInputElement
    const preplateneInput = document.getElementById('preplatene-input') as HTMLInputElement

    await waitFor(() => expect(preplateneInput.value).toBe('75,00'))
    expect(datumInput.value).toBe('')
    expect(rokInput.value).toBe('2025')
  })

  test('parses DD.MM.YYYY date format from database', async () => {
    mockedInvoke.mockImplementation(async cmd => {
      if (cmd === 'get_doklad') {
        return {
          ID: 8,
          Suma: 150,
          Preplatene: 82.5,
          Datum: '25.12.2024',
          Schvalene: 'Schválené',
          Poznamka: 'test',
          Rok: 2024,
          ZAM_ID: 11
        }
      }
      if (cmd === 'get_zamestnanec') return { ID: 11, Meno: 'A', Priezvisko: 'B', Archivovany: 0, DokladyCount: 1 }
      if (cmd === 'get_doklady') return []
      throw new Error(`unexpected invoke ${cmd}`)
    })

    renderDokladyEdit({ zamId: 11, dokladId: 8 })

    const datumInput = document.getElementById('datum-input') as HTMLInputElement
    await waitFor(() => expect(datumInput.value).toBe('25.12.2024'))
  })

  test('submit validates, calls update_doklad, and prompts recalculation if siblings affected', async () => {
    const toastSpy = vi.spyOn(toastService, 'add')
    const confirmSpy = vi.spyOn(confirmService, 'require')
    const onSwitch = vi.fn<(view: ViewName, data?: unknown) => void>()

    mockedInvoke.mockImplementation(async cmd => {
      if (cmd === 'get_doklad') {
        return {
          ID: 7,
          Suma: 100,
          Preplatene: 55,
          Datum: '2025-01-02',
          Schvalene: 'Čakajúce',
          Poznamka: 'n',
          Rok: 2025,
          ZAM_ID: 10
        }
      }
      if (cmd === 'get_zamestnanec') return { ID: 10, Meno: 'A', Priezvisko: 'B', Archivovany: 0, DokladyCount: 2 }
      if (cmd === 'get_doklady') return []
      if (cmd === 'update_doklad') return null
      if (cmd === 'preview_recalculate_year') {
        return { affectedCount: 1, currentTotal: 110, recalculatedTotal: 165 }
      }
      if (cmd === 'recalculate_year_vouchers') return 1
      throw new Error(`unexpected invoke ${cmd}`)
    })

    renderDokladyEdit({ zamId: 10, dokladId: 7 }, onSwitch)

    const sumaInput = document.getElementById('suma-input') as HTMLInputElement
    const datumInput = document.getElementById('datum-input') as HTMLInputElement
    const poznamkaInput = document.getElementById('poznamka') as HTMLTextAreaElement

    await waitFor(() => expect(sumaInput.value).toBe('100,00'))

    fireEvent.focus(sumaInput)
    fireEvent.change(sumaInput, { target: { value: '0' } })
    fireEvent.click(screen.getByRole('button', { name: 'Uložiť' }))
    expect(toastSpy).toHaveBeenCalledWith(expect.objectContaining({ severity: 'warn' }))

    vi.clearAllMocks()

    fireEvent.focus(sumaInput)
    fireEvent.change(sumaInput, { target: { value: '200' } })
    fireEvent.change(datumInput, { target: { value: '15.01.2025' } })
    await selectOption('schvalene', 'Schválené')
    fireEvent.change(poznamkaInput, { target: { value: '' } })

    fireEvent.click(screen.getByRole('button', { name: 'Uložiť' }))

    await waitFor(() =>
      expect(mockedInvoke).toHaveBeenCalledWith('update_doklad', {
        id: 7,
        suma: 200,
        datum: '2025-01-15',
        schvalene: 'Schválené',
        poznamka: '',
        rok: 2025
      })
    )
    await waitFor(() => expect(confirmSpy).toHaveBeenCalledTimes(1))
    await act(async () => {
      await confirmSpy.mock.calls[0][0].accept?.()
    })
    expect(mockedInvoke).toHaveBeenCalledWith('recalculate_year_vouchers', {
      kind: 'doklady',
      zamId: 10,
      rok: 2025
    })
    expect(onSwitch).toHaveBeenCalledWith('Doklady', 10)
  })

  test('locks form with error panel on load failure and locks inputs for archived employee', async () => {
    mockedInvoke.mockRejectedValueOnce('Záznam nebol nájdený.')

    renderDokladyEdit({ zamId: 10, dokladId: 7 })
    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Uložiť' })).toBeNull()

    // Retry loads an archived employee's voucher -> form stays disabled
    mockedInvoke.mockImplementation(async cmd => {
      if (cmd === 'get_doklad') {
        return {
          ID: 7,
          Suma: 100,
          Preplatene: 55,
          Datum: '2025-01-02',
          Schvalene: 'Čakajúce',
          Poznamka: '',
          Rok: 2025,
          ZAM_ID: 10
        }
      }
      if (cmd === 'get_zamestnanec') return { ID: 10, Meno: 'A', Priezvisko: 'B', Archivovany: 1, DokladyCount: 1 }
      if (cmd === 'get_doklady') return []
      throw new Error(`unexpected invoke ${cmd}`)
    })

    fireEvent.click(screen.getByRole('button', { name: 'Skúsiť znova' }))
    expect(await screen.findByRole('status')).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Uložiť' }) as HTMLButtonElement).disabled).toBe(true)
  })
})
