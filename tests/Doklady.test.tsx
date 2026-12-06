import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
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
  fireEvent.click(option)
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

  test('loads employee, years and doklady on mount and counts only approved for cap', async () => {
    const currentYear = new Date().getFullYear()

    mockedInvoke.mockImplementation(async (cmd, rawArgs) => {
      const args = (rawArgs ?? {}) as Record<string, unknown>
      if (cmd === 'get_zamestnanec') {
        expect(args).toEqual({ id: 123 })
        return { ID: 123, Meno: 'Ján', Priezvisko: 'Novák' }
      }
      if (cmd === 'get_roky') {
        return [{ Rok: currentYear - 1 }]
      }
      if (cmd === 'get_doklady') {
        expect(args.zamId).toBe(123)
        expect(args.rok).toBe(currentYear)
        return [
          { ID: 1, Suma: 100, Preplatene: 55, Datum: '2025-01-10', Schvalene: 'Schválené', Poznamka: '', Rok: currentYear, ZAM_ID: 123 },
          { ID: 2, Suma: 200, Preplatene: 110, Datum: '-', Schvalene: 'Čakajúce', Poznamka: '', Rok: currentYear, ZAM_ID: 123 },
          { ID: 3, Suma: 300, Preplatene: 0, Datum: '-', Schvalene: 'Zamietnuté', Poznamka: '', Rok: currentYear, ZAM_ID: 123 }
        ]
      }
      throw new Error(`unexpected invoke ${cmd}`)
    })

    const { container } = renderDoklady(123)

    expect(await screen.findByRole('heading', { name: 'Ján Novák' })).toBeTruthy()
    await waitFor(() => expect(container.innerHTML).toContain('10.01.2025'))

    const values = Array.from(container.querySelectorAll('.dashboard .stat-row .value')).map(el => el.textContent)
    expect(values).toEqual(['600,00 €', '55,00 €', '220,00 €'])
  })

  test('loadRoky falls back to current year on error', async () => {
    const currentYear = new Date().getFullYear()
    mockedInvoke.mockImplementation(async cmd => {
      if (cmd === 'get_zamestnanec') return { ID: 123, Meno: 'A', Priezvisko: 'B' }
      if (cmd === 'get_roky') throw new Error('db fail')
      if (cmd === 'get_doklady') return []
      throw new Error(`unexpected invoke ${cmd}`)
    })

    renderDoklady(123)

    await waitFor(() => expect(mockedInvoke).toHaveBeenCalledWith('get_doklady', { zamId: 123, rok: currentYear }))
    fireEvent.keyDown(document.getElementById('rok-filter')!, { key: 'Enter' })
    expect(await screen.findByRole('option', { name: String(currentYear) })).toBeTruthy()
  })

  test('changing rok triggers updateTable', async () => {
    const currentYear = new Date().getFullYear()
    const prevYear = currentYear - 1

    mockedInvoke.mockImplementation(async cmd => {
      if (cmd === 'get_zamestnanec') return { ID: 123, Meno: 'A', Priezvisko: 'B' }
      if (cmd === 'get_roky') return [{ Rok: currentYear }, { Rok: prevYear }]
      if (cmd === 'get_doklady') return []
      throw new Error(`unexpected invoke ${cmd}`)
    })

    renderDoklady(123)
    await waitFor(() => expect(mockedInvoke).toHaveBeenCalledWith('get_doklady', { zamId: 123, rok: currentYear }))

    await selectOption('rok-filter', String(prevYear))
    await waitFor(() => expect(mockedInvoke).toHaveBeenCalledWith('get_doklady', { zamId: 123, rok: prevYear }))
  })

  test('remove uses confirm and on accept removes and refreshes table', async () => {
    const confirmSpy = vi.spyOn(confirmService, 'require')
    const toastSpy = vi.spyOn(toastService, 'add')
    const currentYear = new Date().getFullYear()

    mockedInvoke.mockImplementation(async cmd => {
      if (cmd === 'get_zamestnanec') return { ID: 123, Meno: 'A', Priezvisko: 'B' }
      if (cmd === 'get_roky') return [{ Rok: currentYear }]
      if (cmd === 'get_doklady') {
        return [{ ID: 7, Suma: 100, Preplatene: 55, Datum: '-', Schvalene: 'Schválené', Poznamka: 'Test', Rok: currentYear, ZAM_ID: 123 }]
      }
      if (cmd === 'remove_doklad') return null
      throw new Error(`unexpected invoke ${cmd}`)
    })

    renderDoklady(123)
    expect(await screen.findByRole('button', { name: 'Odstrániť doklad' })).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Odstrániť doklad' }))
    expect(confirmSpy).toHaveBeenCalled()

    const opts = confirmSpy.mock.calls[0][0]
    expect(opts.acceptLabel).toBe('Áno')
    await opts.accept?.()

    await waitFor(() => expect(mockedInvoke).toHaveBeenCalledWith('remove_doklad', { id: 7 }))
    expect(toastSpy).toHaveBeenCalledWith(expect.objectContaining({ severity: 'success' }))
  })

  test('printPdf sets createdAt and calls window.print', async () => {
    mockedInvoke.mockImplementation(async cmd => {
      if (cmd === 'get_zamestnanec') return { ID: 123, Meno: 'A', Priezvisko: 'B' }
      if (cmd === 'get_roky') return [{ Rok: new Date().getFullYear() }]
      if (cmd === 'get_doklady') return []
      throw new Error(`unexpected invoke ${cmd}`)
    })

    renderDoklady(123)
    await waitFor(() => expect(mockedInvoke).toHaveBeenCalledWith('get_zamestnanec', { id: 123 }))

    fireEvent.click(screen.getByRole('button', { name: 'Tlačiť' }))
    await waitFor(() => expect(window.print).toHaveBeenCalled())
  })

  test('remaining (moznePrep) and percent clamp when approved sum exceeds limit', async () => {
    const currentYear = new Date().getFullYear()

    mockedInvoke.mockImplementation(async cmd => {
      if (cmd === 'get_zamestnanec') return { ID: 123, Meno: 'A', Priezvisko: 'B' }
      if (cmd === 'get_roky') return [{ Rok: currentYear }]
      if (cmd === 'get_doklady') {
        return [
          { ID: 1, Suma: 100, Preplatene: 200, Datum: '-', Schvalene: 'Schválené', Poznamka: '', Rok: currentYear, ZAM_ID: 123 },
          { ID: 2, Suma: 100, Preplatene: 80, Datum: '-', Schvalene: 'Schválené', Poznamka: '', Rok: currentYear, ZAM_ID: 123 },
          { ID: 3, Suma: 100, Preplatene: 30, Datum: '-', Schvalene: 'Čakajúce', Poznamka: '', Rok: currentYear, ZAM_ID: 123 }
        ]
      }
      throw new Error(`unexpected invoke ${cmd}`)
    })

    const { container } = renderDoklady(123)

    await waitFor(() => {
      const values = Array.from(container.querySelectorAll('.dashboard .stat-row .value')).map(el => el.textContent)
      expect(values).toEqual(['300,00 €', '280,00 €', '0,00 €'])
    })

    const ring = screen.getByRole('progressbar')
    expect(ring.getAttribute('aria-valuenow')).toBe('100')
  })

  test('detects archived employee and restores via restore button', async () => {
    const toastSpy = vi.spyOn(toastService, 'add')
    const currentYear = new Date().getFullYear()
    mockedInvoke.mockImplementation(async cmd => {
      if (cmd === 'get_zamestnanec') return { ID: 123, Meno: 'A', Priezvisko: 'B', Archivovany: 1 }
      if (cmd === 'get_roky') return [{ Rok: currentYear }]
      if (cmd === 'get_doklady') return []
      if (cmd === 'restore_zamestnanec') return null
      throw new Error(`unexpected invoke ${cmd}`)
    })

    renderDoklady(123)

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
