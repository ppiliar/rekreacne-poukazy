import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Tooltip } from 'radix-ui'

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn()
}))

import { invoke } from '@tauri-apps/api/core'
import { AppProvider } from '../src/context/AppContext'
import { SportDoklady } from '../src/components/SportDoklady'
import { confirmService, resetConfirm } from '../src/utils/confirm'
import { resetToasts, toastService } from '../src/utils/toast'
import type { ViewName } from '../src/types/models'

const mockedInvoke = vi.mocked(invoke)

function renderSportDoklady(compData: number | string = 123, onSwitch = vi.fn<(view: ViewName, data?: unknown) => void>()) {
  return render(
    <AppProvider>
      <Tooltip.Provider>
        <SportDoklady compData={compData} onSwitch={onSwitch} />
      </Tooltip.Provider>
    </AppProvider>
  )
}

describe('SportDoklady', () => {
  const originalPrint = window.print

  beforeEach(() => {
    vi.clearAllMocks()
    resetToasts()
    resetConfirm()
    window.print = vi.fn()
  })

  afterEach(() => {
    window.print = originalPrint
  })

  test('loads employee, years and sport doklady; totals count only approved for cap and format print dates', async () => {
    const currentYear = new Date().getFullYear()

    mockedInvoke.mockImplementation(async (cmd, args) => {
      if (cmd === 'get_zamestnanec') return { ID: 123, Meno: 'Ján', Priezvisko: 'Novák' }
      if (cmd === 'get_sport_roky') return [{ Rok: currentYear - 1 }]
      if (cmd === 'get_sport_doklady') {
        expect(args).toEqual({ zamId: 123, rok: currentYear })
        return [
          { ID: 1, Suma: 100, Preplatene: 55, Schvalene: 'Schválené', Datum: '2025-03-14', Poznamka: '' },
          { ID: 2, Suma: 200, Preplatene: 110, Schvalene: 'Čakajúce', Datum: '-', Poznamka: '' }
        ]
      }
      throw new Error(`unexpected invoke ${cmd}`)
    })

    const { container } = renderSportDoklady(123)

    expect(await screen.findByRole('heading', { name: 'Ján Novák' })).toBeTruthy()
    await waitFor(() => expect(container.innerHTML).toContain('14.03.2025'))

    const values = Array.from(container.querySelectorAll('.dashboard .stat-row .value')).map(el => el.textContent)
    expect(values).toEqual(['300,00 €', '55,00 €', '220,00 €'])
  })

  test('remove uses confirm and on accept removes and refreshes table', async () => {
    const confirmSpy = vi.spyOn(confirmService, 'require')
    const currentYear = new Date().getFullYear()

    mockedInvoke.mockImplementation(async cmd => {
      if (cmd === 'get_zamestnanec') return { ID: 123, Meno: 'A', Priezvisko: 'B' }
      if (cmd === 'get_sport_roky') return [{ Rok: currentYear }]
      if (cmd === 'get_sport_doklady') {
        return [{ ID: 7, Suma: 100, Preplatene: 55, Schvalene: 'Schválené', Datum: '-', Poznamka: 'Test' }]
      }
      if (cmd === 'remove_sport_doklad') return null
      throw new Error(`unexpected invoke ${cmd}`)
    })

    renderSportDoklady(123)
    expect(await screen.findByRole('button', { name: 'Odstrániť doklad' })).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Odstrániť doklad' }))
    expect(confirmSpy).toHaveBeenCalled()

    const opts = confirmSpy.mock.calls[0][0]
    await opts.accept?.()

    await waitFor(() => expect(mockedInvoke).toHaveBeenCalledWith('remove_sport_doklad', { id: 7 }))
  })

  test('printPdf calls window.print', async () => {
    mockedInvoke.mockImplementation(async cmd => {
      if (cmd === 'get_zamestnanec') return { ID: 123, Meno: 'A', Priezvisko: 'B' }
      if (cmd === 'get_sport_roky') return [{ Rok: new Date().getFullYear() }]
      if (cmd === 'get_sport_doklady') return []
      throw new Error(`unexpected invoke ${cmd}`)
    })

    renderSportDoklady(123)
    await waitFor(() => expect(mockedInvoke).toHaveBeenCalledWith('get_zamestnanec', { id: 123 }))

    fireEvent.click(screen.getByRole('button', { name: 'Tlačiť' }))
    await waitFor(() => expect(window.print).toHaveBeenCalled())
  })

  test('remaining (moznePrep) and percent clamp based on approved entries', async () => {
    const currentYear = new Date().getFullYear()

    mockedInvoke.mockImplementation(async (cmd, args) => {
      if (cmd === 'get_zamestnanec') return { ID: 123, Meno: 'A', Priezvisko: 'B' }
      if (cmd === 'get_sport_roky') return [{ Rok: currentYear }]
      if (cmd === 'get_sport_doklady') {
        expect(args).toEqual({ zamId: 123, rok: currentYear })
        return [
          { ID: 1, Suma: 100, Preplatene: 100, Schvalene: 'Schválené', Datum: '-', Poznamka: '' },
          { ID: 2, Suma: 400, Preplatene: 200, Schvalene: 'Schválené', Datum: '-', Poznamka: '' },
          { ID: 3, Suma: 500, Preplatene: 999, Schvalene: 'Čakajúce', Datum: '-', Poznamka: '' }
        ]
      }
      throw new Error(`unexpected invoke ${cmd}`)
    })

    const { container } = renderSportDoklady(123)

    await waitFor(() => {
      const values = Array.from(container.querySelectorAll('.dashboard .stat-row .value')).map(el => el.textContent)
      expect(values).toEqual(['1000,00 €', '300,00 €', '0,00 €'])
    })

    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('100')
  })

  test('detects archived employee and restores via restore button', async () => {
    const toastSpy = vi.spyOn(toastService, 'add')
    const currentYear = new Date().getFullYear()
    mockedInvoke.mockImplementation(async cmd => {
      if (cmd === 'get_zamestnanec') return { ID: 123, Meno: 'A', Priezvisko: 'B', Archivovany: 1 }
      if (cmd === 'get_sport_roky') return [{ Rok: currentYear }]
      if (cmd === 'get_sport_doklady') return []
      if (cmd === 'restore_zamestnanec') return null
      throw new Error(`unexpected invoke ${cmd}`)
    })

    renderSportDoklady(123)

    expect(await screen.findByRole('status')).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Pridať doklad' }) as HTMLButtonElement).disabled).toBe(true)

    mockedInvoke.mockImplementation(async cmd => {
      if (cmd === 'restore_zamestnanec') return null
      if (cmd === 'get_zamestnanec') return { ID: 123, Meno: 'A', Priezvisko: 'B', Archivovany: 0 }
      throw new Error(`unexpected invoke ${cmd}`)
    })

    fireEvent.click(screen.getByRole('button', { name: 'Obnoviť zamestnanca' }))

    await waitFor(() => expect(mockedInvoke).toHaveBeenCalledWith('restore_zamestnanec', { id: 123 }))
    await waitFor(() => expect(screen.queryByRole('status')).toBeNull())
    expect(toastSpy).toHaveBeenCalledWith(expect.objectContaining({ severity: 'success' }))
  })
})
