import { beforeEach, describe, expect, test, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Tooltip } from 'radix-ui'

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn()
}))

import { invoke } from '@tauri-apps/api/core'
import { AppProvider } from '../src/context/AppContext'
import { SportDokladyEdit } from '../src/components/SportDokladyEdit'
import { confirmService, resetConfirm } from '../src/utils/confirm'
import { resetToasts, toastService } from '../src/utils/toast'
import type { DokladEditPayload, ViewName } from '../src/types/models'

const mockedInvoke = vi.mocked(invoke)

function renderSportEdit(
  compData: DokladEditPayload = { zamId: 10, dokladId: 7 },
  onSwitch = vi.fn<(view: ViewName, data?: unknown) => void>()
) {
  return render(
    <AppProvider>
      <Tooltip.Provider>
        <SportDokladyEdit compData={compData} onSwitch={onSwitch} />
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

describe('SportDokladyEdit', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    resetToasts()
    resetConfirm()
  })

  test('loads sport doklad and computes preplatene excluding current doc from used sum', async () => {
    mockedInvoke.mockImplementation(async (cmd, args) => {
      if (cmd === 'get_sport_doklad') {
        expect(args).toEqual({ id: 7 })
        return {
          ID: 7,
          ZAM_ID: 10,
          DietaMeno: 'A',
          DietaPriezvisko: 'B',
          DietaDatumNarodenia: '2010-01-01',
          OrganizaciaNazov: 'Org',
          ObdobieOd: '2025-01-01',
          ObdobieDo: '2025-06-01',
          Clenstvo6M: 1,
          TrvalyPobytSR: 1,
          Suma: 1000,
          Datum: '2025-02-03',
          Schvalene: 'Schválené',
          Poznamka: '',
          Rok: 2025,
          Preplatene: 0
        }
      }
      if (cmd === 'get_zamestnanec') return { ID: 10, Meno: 'A', Priezvisko: 'B', Archivovany: 0, DokladyCount: 2 }
      if (cmd === 'get_sport_doklady') {
        return [
          { ID: 7, Preplatene: 100, Schvalene: 'Schválené' },
          { ID: 8, Preplatene: 200, Schvalene: 'Schválené' }
        ]
      }
      throw new Error(`unexpected invoke ${cmd}`)
    })

    renderSportEdit({ zamId: 10, dokladId: 7 })

    const preplateneInput = document.getElementById('preplatene-input') as HTMLInputElement
    await waitFor(() => expect(preplateneInput.value).toBe('75,00'))
  })

  test('parses multiple date fields from database', async () => {
    mockedInvoke.mockImplementation(async cmd => {
      if (cmd === 'get_sport_doklad') {
        return {
          ID: 8,
          ZAM_ID: 11,
          DietaMeno: 'Jana',
          DietaPriezvisko: 'Test',
          DietaDatumNarodenia: '15.06.2012',
          OrganizaciaNazov: 'Club',
          ObdobieOd: '01.01.2025',
          ObdobieDo: '30.06.2025',
          Clenstvo6M: 1,
          TrvalyPobytSR: 1,
          Suma: 500,
          Datum: '25.02.2025',
          Schvalene: 'Čakajúce',
          Poznamka: '',
          Rok: 2025,
          Preplatene: 0
        }
      }
      if (cmd === 'get_zamestnanec') return { ID: 11, Meno: 'A', Priezvisko: 'B', Archivovany: 0, DokladyCount: 1 }
      if (cmd === 'get_sport_doklady') return []
      throw new Error(`unexpected invoke ${cmd}`)
    })

    renderSportEdit({ zamId: 11, dokladId: 8 })

    await waitFor(() =>
      expect((document.getElementById('dieta_datum-input') as HTMLInputElement).value).toBe('15.06.2012')
    )
    expect((document.getElementById('obdobie_od-input') as HTMLInputElement).value).toBe('01.01.2025')
    expect((document.getElementById('obdobie_do-input') as HTMLInputElement).value).toBe('30.06.2025')
    expect((document.getElementById('datum-input') as HTMLInputElement).value).toBe('25.02.2025')
  })

  test('submit calls update_sport_doklad WITHOUT zamId and navigates back', async () => {
    const toastSpy = vi.spyOn(toastService, 'add')
    const onSwitch = vi.fn<(view: ViewName, data?: unknown) => void>()

    mockedInvoke.mockImplementation(async cmd => {
      if (cmd === 'get_sport_doklad') {
        return {
          ID: 7,
          ZAM_ID: 10,
          DietaMeno: '',
          DietaPriezvisko: '',
          DietaDatumNarodenia: '-',
          OrganizaciaNazov: '',
          ObdobieOd: '-',
          ObdobieDo: '-',
          Clenstvo6M: 1,
          TrvalyPobytSR: 1,
          Suma: 100,
          Datum: '2025-02-03',
          Schvalene: 'Čakajúce',
          Poznamka: '',
          Rok: 2025,
          Preplatene: 0
        }
      }
      if (cmd === 'get_zamestnanec') return { ID: 10, Meno: 'A', Priezvisko: 'B', Archivovany: 0, DokladyCount: 1 }
      if (cmd === 'get_sport_doklady') return []
      if (cmd === 'update_sport_doklad') return null
      if (cmd === 'preview_recalculate_year') return { affectedCount: 0, currentTotal: 55, recalculatedTotal: 55 }
      throw new Error(`unexpected invoke ${cmd}`)
    })

    renderSportEdit({ zamId: 10, dokladId: 7 }, onSwitch)

    const sumaInput = document.getElementById('suma-input') as HTMLInputElement
    await waitFor(() => expect(sumaInput.value).toBe('100,00'))

    fireEvent.focus(sumaInput)
    fireEvent.change(sumaInput, { target: { value: '0' } })
    fireEvent.click(screen.getByRole('button', { name: 'Uložiť' }))
    expect(toastSpy).toHaveBeenCalledWith(expect.objectContaining({ severity: 'warn' }))

    vi.clearAllMocks()

    fireEvent.focus(sumaInput)
    fireEvent.change(sumaInput, { target: { value: '100' } })
    await selectOption('schvalene', 'Schválené')
    fireEvent.change(document.getElementById('datum-input')!, { target: { value: '03.02.2025' } })

    fireEvent.click(screen.getByRole('button', { name: 'Uložiť' }))

    await waitFor(() => expect(mockedInvoke).toHaveBeenCalledWith('update_sport_doklad', expect.any(Object)))
    const updateCall = mockedInvoke.mock.calls.find(c => c[0] === 'update_sport_doklad')
    expect(updateCall?.[1]).toEqual(
      expect.objectContaining({
        id: 7,
        suma: 100,
        rok: 2025,
        datum: '2025-02-03'
      })
    )
    expect(updateCall?.[1]).not.toHaveProperty('zamId')
    await waitFor(() => expect(onSwitch).toHaveBeenCalledWith('SportDoklady', 10))
  })

  test('submit formats multiple entered dates to ISO strings', async () => {
    mockedInvoke.mockImplementation(async cmd => {
      if (cmd === 'get_sport_doklad') {
        return {
          ID: 9,
          ZAM_ID: 12,
          DietaMeno: '',
          DietaPriezvisko: '',
          DietaDatumNarodenia: '-',
          OrganizaciaNazov: '',
          ObdobieOd: '-',
          ObdobieDo: '-',
          Clenstvo6M: 1,
          TrvalyPobytSR: 1,
          Suma: 200,
          Datum: '-',
          Schvalene: 'Čakajúce',
          Poznamka: '',
          Rok: 2025,
          Preplatene: 0
        }
      }
      if (cmd === 'get_zamestnanec') return { ID: 12, Meno: 'A', Priezvisko: 'B', Archivovany: 0, DokladyCount: 1 }
      if (cmd === 'get_sport_doklady') return []
      if (cmd === 'update_sport_doklad') return null
      if (cmd === 'preview_recalculate_year') return { affectedCount: 0, currentTotal: 0, recalculatedTotal: 0 }
      throw new Error(`unexpected invoke ${cmd}`)
    })

    renderSportEdit({ zamId: 12, dokladId: 9 })
    await waitFor(() => expect((document.getElementById('suma-input') as HTMLInputElement).value).toBe('200,00'))

    fireEvent.change(document.getElementById('dieta_datum-input')!, { target: { value: '15.06.2010' } })
    fireEvent.change(document.getElementById('obdobie_od-input')!, { target: { value: '01.01.2025' } })
    fireEvent.change(document.getElementById('obdobie_do-input')!, { target: { value: '30.06.2025' } })
    fireEvent.change(document.getElementById('datum-input')!, { target: { value: '20.02.2025' } })

    fireEvent.click(screen.getByRole('button', { name: 'Uložiť' }))

    await waitFor(() =>
      expect(mockedInvoke).toHaveBeenCalledWith(
        'update_sport_doklad',
        expect.objectContaining({
          dietaDatumNarodenia: '2010-06-15',
          obdobieOd: '2025-01-01',
          obdobieDo: '2025-06-30',
          datum: '2025-02-20'
        })
      )
    )
  })

  test('confirms eligibility warnings before saving and does not emit saved warning toast on error', async () => {
    const confirmSpy = vi.spyOn(confirmService, 'require')
    const toastSpy = vi.spyOn(toastService, 'add')
    const onSwitch = vi.fn<(view: ViewName, data?: unknown) => void>()

    mockedInvoke.mockImplementation(async cmd => {
      if (cmd === 'get_sport_doklad') {
        return {
          ID: 9,
          ZAM_ID: 12,
          DietaMeno: '',
          DietaPriezvisko: '',
          DietaDatumNarodenia: '-',
          OrganizaciaNazov: '',
          ObdobieOd: '-',
          ObdobieDo: '-',
          Clenstvo6M: 0,
          TrvalyPobytSR: 0,
          Suma: 200,
          Datum: '2025-03-01',
          Schvalene: 'Čakajúce',
          Poznamka: '',
          Rok: 2025,
          Preplatene: 0
        }
      }
      if (cmd === 'get_zamestnanec') return { ID: 12, Meno: 'A', Priezvisko: 'B', Archivovany: 0, DokladyCount: 1 }
      if (cmd === 'get_sport_doklady') return []
      if (cmd === 'update_sport_doklad') throw new Error('db error')
      throw new Error(`unexpected invoke ${cmd}`)
    })

    renderSportEdit({ zamId: 12, dokladId: 9 }, onSwitch)
    await waitFor(() => expect((document.getElementById('suma-input') as HTMLInputElement).value).toBe('200,00'))
    vi.clearAllMocks()

    await selectOption('schvalene', 'Schválené')
    fireEvent.click(screen.getByRole('button', { name: 'Uložiť' }))

    expect(confirmSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        header: 'Nesplnené zákonné podmienky (§ 152b)',
        severity: 'warn'
      })
    )

    await act(async () => {
      await confirmSpy.mock.calls[0][0].accept?.()
    })

    await waitFor(() => expect(toastSpy).toHaveBeenCalledTimes(1))
    expect(toastSpy).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error' }))
    expect(onSwitch).not.toHaveBeenCalled()
  })

  test('locks form on load failure and locks form for archived employee', async () => {
    mockedInvoke.mockRejectedValueOnce('Záznam nebol nájdený.')

    renderSportEdit({ zamId: 10, dokladId: 7 })
    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Uložiť' })).toBeNull()

    mockedInvoke.mockImplementation(async cmd => {
      if (cmd === 'get_sport_doklad') {
        return {
          ID: 7,
          ZAM_ID: 10,
          DietaMeno: '',
          DietaPriezvisko: '',
          DietaDatumNarodenia: '',
          OrganizaciaNazov: '',
          ObdobieOd: '',
          ObdobieDo: '',
          Clenstvo6M: 1,
          TrvalyPobytSR: 1,
          Suma: 100,
          Datum: '2025-02-03',
          Schvalene: 'Čakajúce',
          Poznamka: '',
          Rok: 2025,
          Preplatene: 55
        }
      }
      if (cmd === 'get_zamestnanec') return { ID: 10, Meno: 'A', Priezvisko: 'B', Archivovany: 1, DokladyCount: 1 }
      if (cmd === 'get_sport_doklady') return []
      throw new Error(`unexpected invoke ${cmd}`)
    })

    fireEvent.click(screen.getByRole('button', { name: 'Skúsiť znova' }))
    expect(await screen.findByRole('status')).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Uložiť' }) as HTMLButtonElement).disabled).toBe(true)
  })
})
