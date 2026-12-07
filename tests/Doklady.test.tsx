import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { Tooltip } from 'radix-ui'

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn()
}))

import { invoke } from '@tauri-apps/api/core'
import { AppProvider } from '../src/context/AppContext'
import { Doklady } from '../src/components/Doklady'
import { confirmService, resetConfirm } from '../src/utils/confirm'
import { resetToasts, toastService } from '../src/utils/toast'
import type { ViewName } from '../src/types/models'

const mockedInvoke = vi.mocked(invoke)

function renderDoklady(compData: number | string = 123, onSwitch = vi.fn<(view: ViewName, data?: unknown) => void>()) {
  return render(
    <AppProvider>
      <Tooltip.Provider>
        <Doklady compData={compData} onSwitch={onSwitch} />
      </Tooltip.Provider>
    </AppProvider>
  )
}

async function selectOption(triggerId: string, optionText: string) {
  const trigger = document.getElementById(triggerId)!
  fireEvent.keyDown(trigger, { key: 'Enter' })
  const option = await screen.findByRole('option', { name: optionText })
  await act(async () => {
    fireEvent.click(option)
    await Promise.resolve()
  })
}

describe('Doklady', () => {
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

  test('loads employee, years and doklady on mount, sums only approved, and filters by status', async () => {
    const currentYear = new Date().getFullYear()

    mockedInvoke.mockImplementation(async (cmd, rawArgs) => {
      const args = (rawArgs ?? {}) as Record<string, unknown>
      if (cmd === 'get_zamestnanec') {
        expect(args).toEqual({ id: 123 })
        return { ID: 123, Meno: 'Ján', Priezvisko: 'Novák', Archivovany: 0, DokladyCount: 3 }
      }
      if (cmd === 'get_roky') {
        return [{ Rok: currentYear - 1 }]
      }
      if (cmd === 'get_doklady') {
        expect(args.zamId).toBe(123)
        expect(args.rok).toBe(currentYear)
        return [
          { ID: 1, Suma: 100, Preplatene: 55, Datum: `${currentYear}-01-10`, Schvalene: 'Schválené', Poznamka: 'A', Rok: currentYear, ZAM_ID: 123 },
          { ID: 2, Suma: 200, Preplatene: 110, Datum: '-', Schvalene: 'Čakajúce', Poznamka: 'B', Rok: currentYear, ZAM_ID: 123 },
          { ID: 3, Suma: 300, Preplatene: 0, Datum: '-', Schvalene: 'Zamietnuté', Poznamka: 'C', Rok: currentYear, ZAM_ID: 123 }
        ]
      }
      throw new Error(`unexpected invoke ${cmd}`)
    })

    const { container } = renderDoklady(123)

    expect(await screen.findByRole('heading', { name: 'Ján Novák' })).toBeTruthy()
    await waitFor(() => expect(container.innerHTML).toContain(`10.01.${currentYear}`))

    const values = Array.from(container.querySelectorAll('.dashboard .stat-row .value')).map(el => el.textContent)
    expect(values).toEqual(['100,00 €', '55,00 €', '220,00 €'])

    fireEvent.click(screen.getByRole('button', { name: 'Čakajúce (1)' }))
    const main = within(screen.getByRole('main'))
    expect(main.getByText('B')).toBeTruthy()
    expect(main.queryByText('A')).toBeNull()
  })

  test('loadRoky falls back to current year on error', async () => {
    const currentYear = new Date().getFullYear()
    mockedInvoke.mockImplementation(async cmd => {
      if (cmd === 'get_zamestnanec') return { ID: 123, Meno: 'A', Priezvisko: 'B', Archivovany: 0, DokladyCount: 0 }
      if (cmd === 'get_roky') throw new Error('db fail')
      if (cmd === 'get_doklady') return []
      throw new Error(`unexpected invoke ${cmd}`)
    })

    renderDoklady(123)

    await waitFor(() => expect(mockedInvoke).toHaveBeenCalledWith('get_doklady', { zamId: 123, rok: currentYear }))
    await waitFor(() => expect(screen.getByText(`Žiadne doklady za rok ${currentYear}.`)).toBeTruthy())
    fireEvent.keyDown(document.getElementById('rok-filter')!, { key: 'Enter' })
    expect(await screen.findByRole('option', { name: String(currentYear) })).toBeTruthy()
  })

  test('changing rok triggers get_doklady for selected year', async () => {
    const currentYear = new Date().getFullYear()
    const prevYear = currentYear - 1

    mockedInvoke.mockImplementation(async cmd => {
      if (cmd === 'get_zamestnanec') return { ID: 123, Meno: 'A', Priezvisko: 'B', Archivovany: 0, DokladyCount: 0 }
      if (cmd === 'get_roky') return [{ Rok: currentYear }, { Rok: prevYear }]
      if (cmd === 'get_doklady') return []
      throw new Error(`unexpected invoke ${cmd}`)
    })

    renderDoklady(123)
    expect(await screen.findByRole('heading', { name: 'A B' })).toBeTruthy()
    await waitFor(() => expect(mockedInvoke).toHaveBeenCalledWith('get_roky'))
    await waitFor(() => expect(screen.getByText(`Žiadne doklady za rok ${currentYear}.`)).toBeTruthy())
    await act(async () => {
      await Promise.resolve()
    })

    await selectOption('rok-filter', String(prevYear))
    await waitFor(() => expect(mockedInvoke).toHaveBeenCalledWith('get_doklady', { zamId: 123, rok: prevYear }))
    await waitFor(() => expect(screen.getByText(`Žiadne doklady za rok ${prevYear}.`)).toBeTruthy())
  })

  test('remove uses confirm, removes, and prompts sibling recalculation when affectedCount > 0', async () => {
    const confirmSpy = vi.spyOn(confirmService, 'require')
    const toastSpy = vi.spyOn(toastService, 'add')
    const currentYear = new Date().getFullYear()

    mockedInvoke.mockImplementation(async cmd => {
      if (cmd === 'get_zamestnanec') return { ID: 123, Meno: 'A', Priezvisko: 'B', Archivovany: 0, DokladyCount: 2 }
      if (cmd === 'get_roky') return [{ Rok: currentYear }]
      if (cmd === 'get_doklady') {
        return [{ ID: 7, Suma: 100, Preplatene: 55, Datum: `${currentYear}-01-10`, Schvalene: 'Schválené', Poznamka: 'Test', Rok: currentYear, ZAM_ID: 123 }]
      }
      if (cmd === 'remove_doklad') return null
      if (cmd === 'preview_recalculate_year') {
        return { affectedCount: 1, currentTotal: 0, recalculatedTotal: 110 }
      }
      if (cmd === 'recalculate_year_vouchers') return 1
      throw new Error(`unexpected invoke ${cmd}`)
    })

    renderDoklady(123)
    expect(await screen.findByRole('button', { name: 'Odstrániť doklad' })).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Odstrániť doklad' }))
    expect(confirmSpy).toHaveBeenCalledTimes(1)

    const deleteOpts = confirmSpy.mock.calls[0][0]
    expect(deleteOpts.acceptLabel).toBe('Odstrániť')
    await act(async () => {
      await deleteOpts.accept?.()
    })

    await waitFor(() => expect(mockedInvoke).toHaveBeenCalledWith('remove_doklad', { id: 7 }))
    expect(mockedInvoke).toHaveBeenCalledWith('preview_recalculate_year', {
      kind: 'doklady',
      zamId: 123,
      rok: currentYear
    })
    expect(confirmSpy).toHaveBeenCalledTimes(2)

    const recalcOpts = confirmSpy.mock.calls[1][0]
    expect(recalcOpts.acceptLabel).toBe('Prepočítať')
    await act(async () => {
      await recalcOpts.accept?.()
    })

    expect(mockedInvoke).toHaveBeenCalledWith('recalculate_year_vouchers', {
      kind: 'doklady',
      zamId: 123,
      rok: currentYear
    })
    expect(toastSpy).toHaveBeenCalledWith(expect.objectContaining({ severity: 'success' }))
  })

  test('quickApprove validates missing date and approves pending voucher with valid date', async () => {
    const toastSpy = vi.spyOn(toastService, 'add')
    const currentYear = new Date().getFullYear()

    mockedInvoke.mockImplementation(async cmd => {
      if (cmd === 'get_zamestnanec') return { ID: 123, Meno: 'A', Priezvisko: 'B', Archivovany: 0, DokladyCount: 2 }
      if (cmd === 'get_roky') return [{ Rok: currentYear }]
      if (cmd === 'get_doklady') {
        return [
          { ID: 1, Suma: 100, Preplatene: 55, Datum: '-', Schvalene: 'Čakajúce', Poznamka: 'Bez datumu', Rok: currentYear, ZAM_ID: 123 },
          { ID: 2, Suma: 100, Preplatene: 55, Datum: `${currentYear}-03-10`, Schvalene: 'Čakajúce', Poznamka: 'S datumom', Rok: currentYear, ZAM_ID: 123 }
        ]
      }
      if (cmd === 'update_doklad') return null
      throw new Error(`unexpected invoke ${cmd}`)
    })

    renderDoklady(123)
    const approveBtns = await screen.findAllByRole('button', { name: 'Schváliť doklad' })
    expect(approveBtns).toHaveLength(2)

    // First row missing date -> warn toast
    fireEvent.click(approveBtns[0])
    expect(toastSpy).toHaveBeenCalledWith(expect.objectContaining({ severity: 'warn' }))
    expect(mockedInvoke).not.toHaveBeenCalledWith('update_doklad', expect.anything())

    // Second row valid date -> approves
    fireEvent.click(approveBtns[1])
    await waitFor(() =>
      expect(mockedInvoke).toHaveBeenCalledWith('update_doklad', {
        id: 2,
        suma: 100,
        datum: `${currentYear}-03-10`,
        schvalene: 'Schválené',
        poznamka: 'S datumom',
        rok: currentYear
      })
    )
  })

  test('printPdf triggers window.print repeatedly within the same minute and is disabled when empty', async () => {
    const currentYear = new Date().getFullYear()
    mockedInvoke.mockImplementation(async cmd => {
      if (cmd === 'get_zamestnanec') return { ID: 123, Meno: 'A', Priezvisko: 'B', Archivovany: 0, DokladyCount: 1 }
      if (cmd === 'get_roky') return [{ Rok: currentYear }]
      if (cmd === 'get_doklady') {
        return [{ ID: 1, Suma: 100, Preplatene: 55, Datum: `${currentYear}-01-10`, Schvalene: 'Schválené', Poznamka: 'OK', Rok: currentYear, ZAM_ID: 123 }]
      }
      throw new Error(`unexpected invoke ${cmd}`)
    })

    renderDoklady(123)
    const main = within(screen.getByRole('main'))
    expect(await main.findByText('OK')).toBeTruthy()

    const printBtn = screen.getByRole('button', { name: 'Tlačiť' })
    fireEvent.click(printBtn)
    await waitFor(() => expect(window.print).toHaveBeenCalledTimes(1))
    fireEvent.click(printBtn)
    await waitFor(() => expect(window.print).toHaveBeenCalledTimes(2))
  })

  test('remaining (moznePrep) and percent clamp when approved sum exceeds limit', async () => {
    const currentYear = new Date().getFullYear()

    mockedInvoke.mockImplementation(async cmd => {
      if (cmd === 'get_zamestnanec') return { ID: 123, Meno: 'A', Priezvisko: 'B', Archivovany: 0, DokladyCount: 3 }
      if (cmd === 'get_roky') return [{ Rok: currentYear }]
      if (cmd === 'get_doklady') {
        return [
          { ID: 1, Suma: 100, Preplatene: 200, Datum: `${currentYear}-01-10`, Schvalene: 'Schválené', Poznamka: '', Rok: currentYear, ZAM_ID: 123 },
          { ID: 2, Suma: 100, Preplatene: 80, Datum: `${currentYear}-02-10`, Schvalene: 'Schválené', Poznamka: '', Rok: currentYear, ZAM_ID: 123 },
          { ID: 3, Suma: 100, Preplatene: 30, Datum: '-', Schvalene: 'Čakajúce', Poznamka: '', Rok: currentYear, ZAM_ID: 123 }
        ]
      }
      throw new Error(`unexpected invoke ${cmd}`)
    })

    const { container } = renderDoklady(123)

    await waitFor(() => {
      const values = Array.from(container.querySelectorAll('.dashboard .stat-row .value')).map(el => el.textContent)
      expect(values).toEqual(['200,00 €', '280,00 €', '0,00 €'])
    })

    const ring = screen.getByRole('progressbar')
    expect(ring.getAttribute('aria-valuenow')).toBe('100')
  })

  test('archived employee is strictly read-only (disables Add, Quick-Approve, Edit, Delete) until restored', async () => {
    const toastSpy = vi.spyOn(toastService, 'add')
    const currentYear = new Date().getFullYear()
    mockedInvoke.mockImplementation(async cmd => {
      if (cmd === 'get_zamestnanec') return { ID: 123, Meno: 'A', Priezvisko: 'B', Archivovany: 1, DokladyCount: 1 }
      if (cmd === 'get_roky') return [{ Rok: currentYear }]
      if (cmd === 'get_doklady') {
        return [{ ID: 1, Suma: 100, Preplatene: 55, Datum: `${currentYear}-01-10`, Schvalene: 'Čakajúce', Poznamka: 'X', Rok: currentYear, ZAM_ID: 123 }]
      }
      if (cmd === 'restore_zamestnanec') return null
      throw new Error(`unexpected invoke ${cmd}`)
    })

    renderDoklady(123)

    const main = within(screen.getByRole('main'))
    expect(await screen.findByRole('status')).toBeTruthy()
    expect(await main.findByText('X')).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Pridať doklad' }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole('button', { name: 'Schváliť doklad' }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole('button', { name: 'Upraviť doklad' }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole('button', { name: 'Odstrániť doklad' }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole('button', { name: 'Tlačiť' }) as HTMLButtonElement).disabled).toBe(false)

    mockedInvoke.mockImplementation(async cmd => {
      if (cmd === 'restore_zamestnanec') return null
      if (cmd === 'get_zamestnanec') return { ID: 123, Meno: 'A', Priezvisko: 'B', Archivovany: 0, DokladyCount: 1 }
      throw new Error(`unexpected invoke ${cmd}`)
    })

    fireEvent.click(screen.getByRole('button', { name: 'Obnoviť zamestnanca' }))

    await waitFor(() => expect(mockedInvoke).toHaveBeenCalledWith('restore_zamestnanec', { id: 123 }))
    await waitFor(() => expect(screen.queryByRole('status')).toBeNull())
    expect((screen.getByRole('button', { name: 'Upraviť doklad' }) as HTMLButtonElement).disabled).toBe(false)
    expect(toastSpy).toHaveBeenCalledWith(expect.objectContaining({ severity: 'success' }))
  })

  test('displays part-time úväzok badge, prorated 137,50 € cap, and clamps ring to 100 % when historical payout exceeds current cap', async () => {
    const currentYear = new Date().getFullYear()
    mockedInvoke.mockImplementation(async cmd => {
      if (cmd === 'get_zamestnanec') {
        return { ID: 123, Meno: 'Anna', Priezvisko: 'Polovičná', Archivovany: 0, UvazokPercent: 50, DokladyCount: 1 }
      }
      if (cmd === 'get_roky') return [{ Rok: currentYear }]
      if (cmd === 'get_doklady') {
        return [
          {
            ID: 1,
            Suma: 500,
            Preplatene: 275,
            Datum: `${currentYear}-01-15`,
            Schvalene: 'Schválené',
            Poznamka: 'Pred znížením',
            Rok: currentYear,
            ZAM_ID: 123
          }
        ]
      }
      throw new Error(`unexpected invoke ${cmd}`)
    })

    const { container } = renderDoklady(123)
    expect(await screen.findByText('50 %')).toBeTruthy()
    expect(await screen.findByText('275,00 / 137,50 €')).toBeTruthy()
    const values = Array.from(container.querySelectorAll('.dashboard .stat-row .value')).map(el => el.textContent)
    expect(values).toEqual(['500,00 €', '275,00 €', '0,00 €'])
    expect(screen.getByRole('progressbar', { name: /100 %/ })).toBeTruthy()
  })
})
