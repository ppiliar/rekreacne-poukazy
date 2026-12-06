import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { Tooltip } from 'radix-ui'

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn()
}))

import { invoke } from '@tauri-apps/api/core'
import { AppProvider } from '../src/context/AppContext'
import { Reports } from '../src/components/Reports'
import { resetToasts, toastService } from '../src/utils/toast'
import type { ViewName } from '../src/types/models'

const mockedInvoke = vi.mocked(invoke)

function isReportCommand(cmd: string): boolean {
  return [
    'get_yearly_doklady_report',
    'get_yearly_sport_report',
    'get_monthly_doklady_report',
    'get_monthly_sport_report'
  ].includes(cmd)
}

function renderReports(onSwitch = vi.fn<(view: ViewName, data?: unknown) => void>()) {
  return render(
    <AppProvider>
      <Tooltip.Provider>
        <Reports onSwitch={onSwitch} />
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

describe('Reports', () => {
  const originalPrint = window.print

  beforeEach(() => {
    vi.clearAllMocks()
    resetToasts()
    window.print = vi.fn()
  })

  afterEach(() => {
    window.print = originalPrint
  })

  test('loads years on mount from both doklady and sport sources without duplicate report calls', async () => {
    mockedInvoke.mockImplementation(async cmd => {
      if (cmd === 'get_roky') return [{ Rok: 2024 }, { Rok: 2023 }]
      if (cmd === 'get_sport_roky') return [{ Rok: 2025 }, { Rok: 2024 }]
      if (isReportCommand(cmd)) return []
      throw new Error(`unexpected invoke ${cmd}`)
    })

    renderReports()

    await waitFor(() => expect(mockedInvoke.mock.calls.filter(c => isReportCommand(c[0]))).toHaveLength(1))
    await waitFor(() => expect(screen.getByText('Žiadne dáta pre vybrané obdobie.')).toBeTruthy())

    fireEvent.keyDown(document.getElementById('report-rok')!, { key: 'Enter' })
    expect(await screen.findByRole('option', { name: '2025' })).toBeTruthy()
    expect(screen.getByRole('option', { name: '2024' })).toBeTruthy()
    expect(screen.getByRole('option', { name: '2023' })).toBeTruthy()
  })

  test('defaults rok to latest available year of the active docType when current year has no data', async () => {
    mockedInvoke.mockImplementation(async cmd => {
      if (cmd === 'get_roky') return [{ Rok: 2024 }]
      if (cmd === 'get_sport_roky') return [{ Rok: 2025 }]
      if (isReportCommand(cmd)) return []
      throw new Error(`unexpected invoke ${cmd}`)
    })

    renderReports()

    await waitFor(() => expect(mockedInvoke).toHaveBeenCalledWith('get_yearly_doklady_report', { rok: 2024 }))
    await waitFor(() => expect(screen.getByText('Žiadne dáta pre vybrané obdobie.')).toBeTruthy())
  })

  test('generates yearly doklady report, computes exact totals, exports Excel, prints twice in same minute, and navigates on row click', async () => {
    const toastSpy = vi.spyOn(toastService, 'add')
    const onSwitch = vi.fn<(view: ViewName, data?: unknown) => void>()

    mockedInvoke.mockImplementation(async cmd => {
      if (cmd === 'get_roky') return [{ Rok: 2025 }]
      if (cmd === 'get_sport_roky') return []
      if (cmd === 'get_yearly_doklady_report') {
        return [
          { ID: 1, Meno: 'Ján', Priezvisko: 'Novák', TotalPreplatene: 150.5, DokladyCount: 2 },
          { ID: 2, Meno: 'Anna', Priezvisko: 'Kováčová', TotalPreplatene: 275, DokladyCount: 3 }
        ]
      }
      if (cmd === 'export_report_xlsx') return 'C:\\report_rekreacne_2025.xlsx'
      if (isReportCommand(cmd)) return []
      throw new Error(`unexpected invoke ${cmd}`)
    })

    renderReports(onSwitch)

    await waitFor(() => expect(mockedInvoke).toHaveBeenCalledWith('get_yearly_doklady_report', { rok: 2025 }))
    expect(await screen.findByText(/Celkom: 425,50 €/)).toBeTruthy()
    expect(screen.getByText('(2 zamestnanci, 5 dokladov)')).toBeTruthy()

    // Print twice within the same minute -> both trigger window.print()
    const printBtn = screen.getByRole('button', { name: 'Tlačiť' })
    fireEvent.click(printBtn)
    await waitFor(() => expect(window.print).toHaveBeenCalledTimes(1))
    fireEvent.click(printBtn)
    await waitFor(() => expect(window.print).toHaveBeenCalledTimes(2))

    // Export Excel
    fireEvent.click(screen.getByRole('button', { name: 'Export Excel' }))
    await waitFor(() =>
      expect(mockedInvoke).toHaveBeenCalledWith('export_report_xlsx', {
        filename: 'report_rekreacne_2025.xlsx',
        title: 'Ročný report – Rekreačné doklady',
        period: 'Rok 2025',
        rows: [
          { meno: 'Ján', priezvisko: 'Novák', preplatene: 150.5 },
          { meno: 'Anna', priezvisko: 'Kováčová', preplatene: 275 }
        ]
      })
    )
    expect(toastSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: 'success',
        detail: 'Report bol exportovaný do Excelu.'
      })
    )

    // Click row to drill down into employee's vouchers
    const main = within(screen.getByRole('main'))
    fireEvent.click(main.getByText('Novák'))
    expect(onSwitch).toHaveBeenCalledWith('Doklady', 1)
  })

  test('auto-generates monthly sport report and displays excluded-count banner', async () => {
    const currentMesiac = new Date().getMonth() + 1
    mockedInvoke.mockImplementation(async cmd => {
      if (cmd === 'get_roky') return [{ Rok: 2025 }]
      if (cmd === 'get_sport_roky') return []
      if (cmd === 'get_monthly_sport_report') {
        return [{ ID: 1, Meno: 'Peter', Priezvisko: 'Horváth', TotalPreplatene: 100, DokladyCount: 1 }]
      }
      if (cmd === 'get_monthly_report_excluded_count') return 2
      if (isReportCommand(cmd)) return []
      throw new Error(`unexpected invoke ${cmd}`)
    })

    renderReports()
    await waitFor(() => expect(mockedInvoke).toHaveBeenCalledWith('get_yearly_doklady_report', { rok: 2025 }))
    await waitFor(() => expect(screen.getByText('Žiadne dáta pre vybrané obdobie.')).toBeTruthy())

    await selectOption('report-doc-type', 'Športové doklady')
    await selectOption('report-period-type', 'Mesačný')

    await waitFor(() =>
      expect(mockedInvoke).toHaveBeenCalledWith('get_monthly_sport_report', { rok: 2025, mesiac: currentMesiac })
    )
    expect(await screen.findByRole('status')).toBeTruthy()
    expect(screen.getByRole('status').textContent).toContain('2 schválené doklady')

    await selectOption('report-mesiac', 'Jún')
    await waitFor(() => expect(mockedInvoke).toHaveBeenCalledWith('get_monthly_sport_report', { rok: 2025, mesiac: 6 }))
    expect(await screen.findByText('(1 zamestnanec, 1 doklad)')).toBeTruthy()
  })

  test('clears stale report data when query fails', async () => {
    let shouldFail = false
    mockedInvoke.mockImplementation(async cmd => {
      if (cmd === 'get_roky') return [{ Rok: 2025 }]
      if (cmd === 'get_sport_roky') return []
      if (cmd === 'get_yearly_doklady_report') {
        return [{ ID: 1, Meno: 'Ján', Priezvisko: 'Novák', TotalPreplatene: 100, DokladyCount: 1 }]
      }
      if (cmd === 'get_yearly_sport_report') {
        if (shouldFail) throw 'DB error'
        return []
      }
      return []
    })

    renderReports()
    const main = within(screen.getByRole('main'))
    expect(await main.findByText('Novák')).toBeTruthy()

    shouldFail = true
    await selectOption('report-doc-type', 'Športové doklady')
    await waitFor(() => expect(main.queryByText('Novák')).toBeNull())
    expect((screen.getByRole('button', { name: 'Tlačiť' }) as HTMLButtonElement).disabled).toBe(true)
  })

  test('calls onSwitch with Zamestnanci on back and formats Slovak pluralization for 5 entries', async () => {
    mockedInvoke.mockImplementation(async cmd => {
      if (cmd === 'get_roky') return [{ Rok: 2025 }]
      if (cmd === 'get_sport_roky') return []
      if (cmd === 'get_yearly_doklady_report') {
        return [
          { ID: 1, Meno: 'A', Priezvisko: 'B', TotalPreplatene: 10, DokladyCount: 2 },
          { ID: 2, Meno: 'C', Priezvisko: 'D', TotalPreplatene: 20, DokladyCount: 1 },
          { ID: 3, Meno: 'E', Priezvisko: 'F', TotalPreplatene: 30, DokladyCount: 1 },
          { ID: 4, Meno: 'G', Priezvisko: 'H', TotalPreplatene: 40, DokladyCount: 1 },
          { ID: 5, Meno: 'I', Priezvisko: 'J', TotalPreplatene: 50, DokladyCount: 1 }
        ]
      }
      return []
    })
    const onSwitch = vi.fn<(view: ViewName, data?: unknown) => void>()

    renderReports(onSwitch)
    expect(await screen.findByText('(5 zamestnancov, 6 dokladov)')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Späť' }))
    expect(onSwitch).toHaveBeenCalledWith('Zamestnanci')
  })
})
