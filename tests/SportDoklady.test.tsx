import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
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

  test('loads employee, years and sport doklady; sums approved only and clarifies shared § 152b cap', async () => {
    const currentYear = new Date().getFullYear()

    mockedInvoke.mockImplementation(async (cmd, args) => {
      if (cmd === 'get_zamestnanec') return { ID: 123, Meno: 'Ján', Priezvisko: 'Novák', Archivovany: 0, DokladyCount: 2 }
      if (cmd === 'get_sport_roky') return [{ Rok: currentYear - 1 }]
      if (cmd === 'get_sport_doklady') {
        expect(args).toEqual({ zamId: 123, rok: currentYear })
        return [
          {
            ID: 1,
            Suma: 100,
            Preplatene: 55,
            Schvalene: 'Schválené',
            Datum: `${currentYear}-03-14`,
            Poznamka: 'A',
            Rok: currentYear,
            ZAM_ID: 123,
            DietaMeno: 'Janko',
            DietaPriezvisko: 'Novák',
            DietaDatumNarodenia: '2015-01-01',
            OrganizaciaNazov: 'Klub',
            ObdobieOd: '',
            ObdobieDo: '',
            Clenstvo6M: 1,
            TrvalyPobytSR: 1
          },
          {
            ID: 2,
            Suma: 200,
            Preplatene: 110,
            Schvalene: 'Čakajúce',
            Datum: '-',
            Poznamka: 'B',
            Rok: currentYear,
            ZAM_ID: 123,
            DietaMeno: 'Eva',
            DietaPriezvisko: 'Nováková',
            DietaDatumNarodenia: '',
            OrganizaciaNazov: '',
            ObdobieOd: '',
            ObdobieDo: '',
            Clenstvo6M: 0,
            TrvalyPobytSR: 1
          }
        ]
      }
      throw new Error(`unexpected invoke ${cmd}`)
    })

    const { container } = renderSportDoklady(123)

    expect(await screen.findByRole('heading', { name: 'Ján Novák' })).toBeTruthy()
    await waitFor(() => expect(container.innerHTML).toContain(`14.03.${currentYear}`))

    const values = Array.from(container.querySelectorAll('.dashboard .stat-row .value')).map(el => el.textContent)
    expect(values).toEqual(['100,00 €', '55,00 €', '220,00 €'])
    expect(screen.getByText(/spoločný pre všetky deti zamestnanca/)).toBeTruthy()
  })

  test('quickApprove prompts confirmation for § 152b warnings and updates without zamId', async () => {
    const confirmSpy = vi.spyOn(confirmService, 'require')
    const currentYear = new Date().getFullYear()

    mockedInvoke.mockImplementation(async cmd => {
      if (cmd === 'get_zamestnanec') return { ID: 123, Meno: 'A', Priezvisko: 'B', Archivovany: 0, DokladyCount: 1 }
      if (cmd === 'get_sport_roky') return [{ Rok: currentYear }]
      if (cmd === 'get_sport_doklady') {
        return [
          {
            ID: 5,
            Suma: 100,
            Preplatene: 55,
            Schvalene: 'Čakajúce',
            Datum: `${currentYear}-04-10`,
            Poznamka: 'Klub',
            Rok: currentYear,
            ZAM_ID: 123,
            DietaMeno: 'Janko',
            DietaPriezvisko: 'Test',
            DietaDatumNarodenia: '',
            OrganizaciaNazov: 'ŠK',
            ObdobieOd: '',
            ObdobieDo: '',
            Clenstvo6M: 0,
            TrvalyPobytSR: 1
          }
        ]
      }
      if (cmd === 'update_sport_doklad') return null
      throw new Error(`unexpected invoke ${cmd}`)
    })

    renderSportDoklady(123)
    const approveBtn = await screen.findByRole('button', { name: 'Schváliť doklad' })
    fireEvent.click(approveBtn)

    expect(confirmSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        header: 'Nesplnené zákonné podmienky (§ 152b)',
        severity: 'warn'
      })
    )

    await act(async () => {
      await confirmSpy.mock.calls[0][0].accept?.()
    })

    const updateCall = mockedInvoke.mock.calls.find(c => c[0] === 'update_sport_doklad')
    expect(updateCall).toBeTruthy()
    expect(updateCall?.[1]).toEqual(
      expect.objectContaining({
        id: 5,
        schvalene: 'Schválené',
        datum: `${currentYear}-04-10`
      })
    )
    expect(updateCall?.[1]).not.toHaveProperty('zamId')
  })

  test('remove uses confirm, removes, and prompts sibling recalculation when affectedCount > 0', async () => {
    const confirmSpy = vi.spyOn(confirmService, 'require')
    const currentYear = new Date().getFullYear()

    mockedInvoke.mockImplementation(async cmd => {
      if (cmd === 'get_zamestnanec') return { ID: 123, Meno: 'A', Priezvisko: 'B', Archivovany: 0, DokladyCount: 1 }
      if (cmd === 'get_sport_roky') return [{ Rok: currentYear }]
      if (cmd === 'get_sport_doklady') {
        return [{ ID: 7, Suma: 100, Preplatene: 55, Schvalene: 'Schválené', Datum: `${currentYear}-01-01`, Poznamka: 'Test', Rok: currentYear, ZAM_ID: 123, DietaMeno: '', DietaPriezvisko: '', DietaDatumNarodenia: '', OrganizaciaNazov: '', ObdobieOd: '', ObdobieDo: '', Clenstvo6M: 1, TrvalyPobytSR: 1 }]
      }
      if (cmd === 'remove_sport_doklad') return null
      if (cmd === 'preview_recalculate_year') return { affectedCount: 1, currentTotal: 55, recalculatedTotal: 110 }
      if (cmd === 'recalculate_year_vouchers') return 1
      throw new Error(`unexpected invoke ${cmd}`)
    })

    renderSportDoklady(123)
    expect(await screen.findByRole('button', { name: 'Odstrániť doklad' })).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Odstrániť doklad' }))
    expect(confirmSpy).toHaveBeenCalledTimes(1)

    await act(async () => {
      await confirmSpy.mock.calls[0][0].accept?.()
    })

    await waitFor(() => expect(mockedInvoke).toHaveBeenCalledWith('remove_sport_doklad', { id: 7 }))
    expect(confirmSpy).toHaveBeenCalledTimes(2)
    await act(async () => {
      await confirmSpy.mock.calls[1][0].accept?.()
    })
    expect(mockedInvoke).toHaveBeenCalledWith('recalculate_year_vouchers', {
      kind: 'sport',
      zamId: 123,
      rok: currentYear
    })
  })

  test('printPdf calls window.print twice in same minute', async () => {
    const currentYear = new Date().getFullYear()
    mockedInvoke.mockImplementation(async cmd => {
      if (cmd === 'get_zamestnanec') return { ID: 123, Meno: 'A', Priezvisko: 'B', Archivovany: 0, DokladyCount: 1 }
      if (cmd === 'get_sport_roky') return [{ Rok: currentYear }]
      if (cmd === 'get_sport_doklady') {
        return [{ ID: 1, Suma: 100, Preplatene: 55, Schvalene: 'Schválené', Datum: `${currentYear}-01-05`, Poznamka: 'Print', Rok: currentYear, ZAM_ID: 123, DietaMeno: '', DietaPriezvisko: '', DietaDatumNarodenia: '', OrganizaciaNazov: '', ObdobieOd: '', ObdobieDo: '', Clenstvo6M: 1, TrvalyPobytSR: 1 }]
      }
      throw new Error(`unexpected invoke ${cmd}`)
    })

    renderSportDoklady(123)
    const main = within(screen.getByRole('main'))
    expect(await main.findByText('Print')).toBeTruthy()

    const printBtn = screen.getByRole('button', { name: 'Tlačiť' })
    fireEvent.click(printBtn)
    await waitFor(() => expect(window.print).toHaveBeenCalledTimes(1))
    fireEvent.click(printBtn)
    await waitFor(() => expect(window.print).toHaveBeenCalledTimes(2))
  })

  test('remaining (moznePrep) and percent clamp based on approved entries', async () => {
    const currentYear = new Date().getFullYear()

    mockedInvoke.mockImplementation(async (cmd, args) => {
      if (cmd === 'get_zamestnanec') return { ID: 123, Meno: 'A', Priezvisko: 'B', Archivovany: 0, DokladyCount: 3 }
      if (cmd === 'get_sport_roky') return [{ Rok: currentYear }]
      if (cmd === 'get_sport_doklady') {
        expect(args).toEqual({ zamId: 123, rok: currentYear })
        return [
          { ID: 1, Suma: 100, Preplatene: 100, Schvalene: 'Schválené', Datum: `${currentYear}-01-01`, Poznamka: '', Rok: currentYear, ZAM_ID: 123, DietaMeno: '', DietaPriezvisko: '', DietaDatumNarodenia: '', OrganizaciaNazov: '', ObdobieOd: '', ObdobieDo: '', Clenstvo6M: 1, TrvalyPobytSR: 1 },
          { ID: 2, Suma: 400, Preplatene: 200, Schvalene: 'Schválené', Datum: `${currentYear}-02-01`, Poznamka: '', Rok: currentYear, ZAM_ID: 123, DietaMeno: '', DietaPriezvisko: '', DietaDatumNarodenia: '', OrganizaciaNazov: '', ObdobieOd: '', ObdobieDo: '', Clenstvo6M: 1, TrvalyPobytSR: 1 },
          { ID: 3, Suma: 500, Preplatene: 999, Schvalene: 'Čakajúce', Datum: '-', Poznamka: '', Rok: currentYear, ZAM_ID: 123, DietaMeno: '', DietaPriezvisko: '', DietaDatumNarodenia: '', OrganizaciaNazov: '', ObdobieOd: '', ObdobieDo: '', Clenstvo6M: 1, TrvalyPobytSR: 1 }
        ]
      }
      throw new Error(`unexpected invoke ${cmd}`)
    })

    const { container } = renderSportDoklady(123)

    await waitFor(() => {
      const values = Array.from(container.querySelectorAll('.dashboard .stat-row .value')).map(el => el.textContent)
      expect(values).toEqual(['500,00 €', '300,00 €', '0,00 €'])
    })

    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('100')
  })

  test('archived employee is strictly read-only until restored', async () => {
    const toastSpy = vi.spyOn(toastService, 'add')
    const currentYear = new Date().getFullYear()
    mockedInvoke.mockImplementation(async cmd => {
      if (cmd === 'get_zamestnanec') return { ID: 123, Meno: 'A', Priezvisko: 'B', Archivovany: 1, DokladyCount: 1 }
      if (cmd === 'get_sport_roky') return [{ Rok: currentYear }]
      if (cmd === 'get_sport_doklady') {
        return [{ ID: 1, Suma: 100, Preplatene: 55, Schvalene: 'Čakajúce', Datum: `${currentYear}-01-01`, Poznamka: 'X', Rok: currentYear, ZAM_ID: 123, DietaMeno: '', DietaPriezvisko: '', DietaDatumNarodenia: '', OrganizaciaNazov: '', ObdobieOd: '', ObdobieDo: '', Clenstvo6M: 1, TrvalyPobytSR: 1 }]
      }
      if (cmd === 'restore_zamestnanec') return null
      throw new Error(`unexpected invoke ${cmd}`)
    })

    renderSportDoklady(123)

    const main = within(screen.getByRole('main'))
    expect(await screen.findByRole('status')).toBeTruthy()
    expect(await main.findByText('X')).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Pridať doklad' }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole('button', { name: 'Schváliť doklad' }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole('button', { name: 'Upraviť doklad' }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole('button', { name: 'Odstrániť doklad' }) as HTMLButtonElement).disabled).toBe(true)

    mockedInvoke.mockImplementation(async cmd => {
      if (cmd === 'restore_zamestnanec') return null
      if (cmd === 'get_zamestnanec') return { ID: 123, Meno: 'A', Priezvisko: 'B', Archivovany: 0, DokladyCount: 1 }
      throw new Error(`unexpected invoke ${cmd}`)
    })

    fireEvent.click(screen.getByRole('button', { name: 'Obnoviť zamestnanca' }))

    await waitFor(() => expect(mockedInvoke).toHaveBeenCalledWith('restore_zamestnanec', { id: 123 }))
    await waitFor(() => expect(screen.queryByRole('status')).toBeNull())
    expect(toastSpy).toHaveBeenCalledWith(expect.objectContaining({ severity: 'success' }))
  })

  test('displays part-time úväzok badge and prorated 137,50 € shared § 152b cap', async () => {
    const currentYear = new Date().getFullYear()
    mockedInvoke.mockImplementation(async cmd => {
      if (cmd === 'get_zamestnanec') {
        return { ID: 123, Meno: 'Anna', Priezvisko: 'Polovičná', Archivovany: 0, UvazokPercent: 50, DokladyCount: 1 }
      }
      if (cmd === 'get_sport_roky') return [{ Rok: currentYear }]
      if (cmd === 'get_sport_doklady') {
        return [
          {
            ID: 1,
            Suma: 100,
            Preplatene: 55,
            Schvalene: 'Schválené',
            Datum: `${currentYear}-02-10`,
            Poznamka: 'Klub',
            Rok: currentYear,
            ZAM_ID: 123,
            DietaMeno: 'Janko',
            DietaPriezvisko: 'Polovičný',
            DietaDatumNarodenia: '2016-01-01',
            OrganizaciaNazov: 'ŠK',
            ObdobieOd: '',
            ObdobieDo: '',
            Clenstvo6M: 1,
            TrvalyPobytSR: 1
          }
        ]
      }
      throw new Error(`unexpected invoke ${cmd}`)
    })

    const { container } = renderSportDoklady(123)
    expect(await screen.findByText('50 %')).toBeTruthy()
    expect(await screen.findByText('55,00 / 137,50 €')).toBeTruthy()
    expect(screen.getByText(/Ročný limit 137,50 € \(§ 152b\) je spoločný pre všetky deti zamestnanca/)).toBeTruthy()
    const values = Array.from(container.querySelectorAll('.dashboard .stat-row .value')).map(el => el.textContent)
    expect(values).toEqual(['100,00 €', '55,00 €', '82,50 €'])
  })
})
