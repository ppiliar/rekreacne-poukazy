import { beforeEach, describe, expect, test, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Tooltip } from 'radix-ui'

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn()
}))

import { invoke } from '@tauri-apps/api/core'
import { AppProvider } from '../src/context/AppContext'
import { SportDokladyAdd } from '../src/components/SportDokladyAdd'
import { confirmService, resetConfirm } from '../src/utils/confirm'
import { resetToasts, toastService } from '../src/utils/toast'
import type { ViewName } from '../src/types/models'

const mockedInvoke = vi.mocked(invoke)

function renderSportAdd(compData: number | string = 10, onSwitch = vi.fn<(view: ViewName, data?: unknown) => void>()) {
  return render(
    <AppProvider>
      <Tooltip.Provider>
        <SportDokladyAdd compData={compData} onSwitch={onSwitch} />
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

describe('SportDokladyAdd', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    resetToasts()
    resetConfirm()
  })

  test('hides eligibility alert on untouched form, supports child profile autofill, and auto-calculates preplatene', async () => {
    mockedInvoke.mockImplementation(async cmd => {
      if (cmd === 'get_zamestnanec') {
        return { ID: 10, Meno: 'Ján', Priezvisko: 'Novák', Archivovany: 0, UvazokPercent: 100, DokladyCount: 2 }
      }
      if (cmd === 'get_sport_child_profiles') {
        return [
          {
            DietaMeno: 'Janko',
            DietaPriezvisko: 'Novák',
            DietaDatumNarodenia: '2014-05-10',
            OrganizaciaNazov: 'ŠK Slovan',
            Clenstvo6M: 1,
            TrvalyPobytSR: 1
          }
        ]
      }
      if (cmd === 'get_sport_doklady') {
        return [
          { ID: 1, Preplatene: 200, Schvalene: 'Schválené' },
          { ID: 2, Preplatene: 50, Schvalene: 'Čakajúce' }
        ]
      }
      throw new Error(`unexpected invoke ${cmd}`)
    })

    renderSportAdd(10)

    await waitFor(() => expect(mockedInvoke.mock.calls.filter(c => c[0] === 'get_sport_doklady')).toHaveLength(1))
    // Untouched brand-new form should NOT render eligibility alert immediately
    expect(screen.queryByRole('alert')).toBeNull()

    // Click 1-click child profile chip
    const profileBtn = await screen.findByRole('button', { name: 'Janko Novák – ŠK Slovan' })
    fireEvent.click(profileBtn)
    expect((document.getElementById('dieta_meno') as HTMLInputElement).value).toBe('Janko')
    expect((document.getElementById('dieta_priezvisko') as HTMLInputElement).value).toBe('Novák')
    expect((document.getElementById('organizacia') as HTMLInputElement).value).toBe('ŠK Slovan')
    expect((document.getElementById('dieta_datum-input') as HTMLInputElement).value).toBe('10.05.2014')

    const sumaInput = document.getElementById('suma-input') as HTMLInputElement
    const preplateneInput = document.getElementById('preplatene-input') as HTMLInputElement

    fireEvent.focus(sumaInput)
    fireEvent.change(sumaInput, { target: { value: '1000' } })
    await waitFor(() => expect(preplateneInput.value).toBe('75,00'))

    await selectOption('schvalene', 'Zamietnuté')
    await waitFor(() => expect(preplateneInput.value).toBe('0,00'))
  })

  test('blocks invalid period range and requires confirmation dialog when saving Schválené with eligibility warnings', async () => {
    const confirmSpy = vi.spyOn(confirmService, 'require')
    const toastSpy = vi.spyOn(toastService, 'add')
    const onSwitch = vi.fn<(view: ViewName, data?: unknown) => void>()

    mockedInvoke.mockImplementation(async cmd => {
      if (cmd === 'get_zamestnanec') {
        return { ID: 10, Meno: 'Ján', Priezvisko: 'Novák', Archivovany: 0, UvazokPercent: 100, DokladyCount: 0 }
      }
      if (cmd === 'get_sport_child_profiles') return []
      if (cmd === 'get_sport_doklady') return []
      if (cmd === 'add_sport_doklad') return null
      throw new Error(`unexpected invoke ${cmd}`)
    })

    renderSportAdd(10, onSwitch)
    await waitFor(() => expect(mockedInvoke).toHaveBeenCalledWith('get_sport_doklady', { zamId: 10, rok: expect.any(Number) }))

    const sumaInput = document.getElementById('suma-input') as HTMLInputElement
    const rokInput = document.getElementById('rok-input') as HTMLInputElement
    const obdobieOdInput = document.getElementById('obdobie_od-input') as HTMLInputElement
    const obdobieDoInput = document.getElementById('obdobie_do-input') as HTMLInputElement
    const datumInput = document.getElementById('datum-input') as HTMLInputElement

    fireEvent.focus(sumaInput)
    fireEvent.change(sumaInput, { target: { value: '100' } })
    fireEvent.focus(rokInput)
    fireEvent.change(rokInput, { target: { value: '2025' } })
    fireEvent.change(obdobieOdInput, { target: { value: '01.06.2025' } })
    fireEvent.change(obdobieDoInput, { target: { value: '01.01.2025' } })

    fireEvent.click(screen.getByRole('button', { name: 'Pridať' }))
    expect(toastSpy).toHaveBeenCalledWith(expect.objectContaining({ severity: 'warn' }))
    expect(mockedInvoke).not.toHaveBeenCalledWith('add_sport_doklad', expect.anything())

    vi.clearAllMocks()
    fireEvent.change(document.getElementById('dieta_meno')!, { target: { value: 'A' } })
    fireEvent.change(document.getElementById('dieta_priezvisko')!, { target: { value: 'B' } })
    fireEvent.change(datumInput, { target: { value: '03.02.2025' } })
    fireEvent.change(obdobieOdInput, { target: { value: '01.01.2025' } })
    fireEvent.change(obdobieDoInput, { target: { value: '01.06.2025' } })
    await selectOption('schvalene', 'Schválené')
    fireEvent.click(document.getElementById('pobyt')!) // uncheck default true

    fireEvent.click(screen.getByRole('button', { name: 'Pridať' }))

    // Must require confirmation dialog before invoking add_sport_doklad
    expect(confirmSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        header: 'Nesplnené zákonné podmienky (§ 152b)',
        severity: 'warn'
      })
    )
    expect(mockedInvoke).not.toHaveBeenCalledWith('add_sport_doklad', expect.anything())

    await act(async () => {
      await confirmSpy.mock.calls[0][0].accept?.()
    })

    await waitFor(() =>
      expect(mockedInvoke).toHaveBeenCalledWith(
        'add_sport_doklad',
        expect.objectContaining({
          zamId: 10,
          suma: 100,
          rok: 2025,
          datum: '2025-02-03',
          clenstvo6m: 0,
          trvalyPobytSr: 0
        })
      )
    )
    expect(toastSpy).toHaveBeenCalledWith(expect.objectContaining({ severity: 'warn' }))
    expect(onSwitch).toHaveBeenCalledWith('SportDoklady', 10)
  })

  test('submit formats null dates properly for pending voucher', async () => {
    mockedInvoke.mockImplementation(async cmd => {
      if (cmd === 'get_zamestnanec') {
        return { ID: 10, Meno: 'Ján', Priezvisko: 'Novák', Archivovany: 0, UvazokPercent: 100, DokladyCount: 0 }
      }
      if (cmd === 'get_sport_child_profiles') return []
      if (cmd === 'get_sport_doklady') return []
      if (cmd === 'add_sport_doklad') return null
      throw new Error(`unexpected invoke ${cmd}`)
    })

    renderSportAdd(11)
    await waitFor(() => expect(mockedInvoke).toHaveBeenCalledWith('get_sport_doklady', { zamId: 11, rok: expect.any(Number) }))

    const sumaInput = document.getElementById('suma-input') as HTMLInputElement
    fireEvent.focus(sumaInput)
    fireEvent.change(sumaInput, { target: { value: '150' } })

    fireEvent.click(screen.getByRole('button', { name: 'Pridať' }))

    await waitFor(() =>
      expect(mockedInvoke).toHaveBeenCalledWith(
        'add_sport_doklad',
        expect.objectContaining({
          datum: '-',
          dietaDatumNarodenia: '',
          obdobieOd: '',
          obdobieDo: ''
        })
      )
    )
  })

  test('does not emit saved eligibility warning toast when add_sport_doklad fails', async () => {
    const confirmSpy = vi.spyOn(confirmService, 'require')
    const toastSpy = vi.spyOn(toastService, 'add')
    const onSwitch = vi.fn<(view: ViewName, data?: unknown) => void>()
    const year = new Date().getFullYear()

    mockedInvoke.mockImplementation(async cmd => {
      if (cmd === 'get_zamestnanec') {
        return { ID: 10, Meno: 'Ján', Priezvisko: 'Novák', Archivovany: 0, UvazokPercent: 100, DokladyCount: 0 }
      }
      if (cmd === 'get_sport_child_profiles') return []
      if (cmd === 'get_sport_doklady') return []
      if (cmd === 'add_sport_doklad') throw new Error('db fail')
      throw new Error(`unexpected invoke ${cmd}`)
    })

    renderSportAdd(10, onSwitch)
    await waitFor(() => expect(mockedInvoke).toHaveBeenCalledWith('get_sport_doklady', { zamId: 10, rok: year }))

    const sumaInput = document.getElementById('suma-input') as HTMLInputElement
    fireEvent.focus(sumaInput)
    fireEvent.change(sumaInput, { target: { value: '100' } })
    fireEvent.change(document.getElementById('datum-input')!, { target: { value: `10.02.${year}` } })
    await selectOption('schvalene', 'Schválené')

    fireEvent.click(screen.getByRole('button', { name: 'Pridať' }))
    expect(confirmSpy).toHaveBeenCalled()

    await act(async () => {
      await confirmSpy.mock.calls[0][0].accept?.()
    })

    await waitFor(() => expect(toastSpy).toHaveBeenCalledTimes(1))
    expect(toastSpy).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error' }))
    expect(onSwitch).not.toHaveBeenCalled()
  })

  test('applies prorated 137,50 € annual limit and shows 50 % badge for part-time employee', async () => {
    mockedInvoke.mockImplementation(async cmd => {
      if (cmd === 'get_zamestnanec') {
        return { ID: 20, Meno: 'Anna', Priezvisko: 'Polovičná', Archivovany: 0, UvazokPercent: 50, DokladyCount: 0 }
      }
      if (cmd === 'get_sport_child_profiles') return []
      if (cmd === 'get_sport_doklady') return []
      throw new Error(`unexpected invoke ${cmd}`)
    })

    const year = new Date().getFullYear()
    renderSportAdd(20)
    expect(await screen.findByText('50 %')).toBeTruthy()
    expect(screen.getByText(`Zostáva z limitu ${year}: 137,50 € (spoločný limit pre všetky deti)`)).toBeTruthy()

    const sumaInput = document.getElementById('suma-input') as HTMLInputElement
    const preplateneInput = document.getElementById('preplatene-input') as HTMLInputElement

    fireEvent.focus(sumaInput)
    fireEvent.change(sumaInput, { target: { value: '400' } })
    await waitFor(() => expect(preplateneInput.value).toBe('137,50'))
    expect(screen.getByText('Krátené na zostávajúci limit 137,50 € (55 % by bolo 220,00 €)')).toBeTruthy()
    expect(screen.queryByText(/Zostáva z limitu/)).toBeNull()
  })
})
