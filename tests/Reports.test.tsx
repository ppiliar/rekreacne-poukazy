import { beforeEach, describe, expect, test, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Tooltip } from 'radix-ui'

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn()
}))

import { invoke } from '@tauri-apps/api/core'
import { Reports } from '../src/components/Reports'
import { resetToasts } from '../src/utils/toast'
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
    <Tooltip.Provider>
      <Reports onSwitch={onSwitch} />
    </Tooltip.Provider>
  )
}

async function selectOption(triggerId: string, optionText: string) {
  const trigger = document.getElementById(triggerId)!
  fireEvent.keyDown(trigger, { key: 'Enter' })
  const option = await screen.findByRole('option', { name: optionText })
  fireEvent.click(option)
}

describe('Reports', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    resetToasts()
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

    fireEvent.keyDown(document.getElementById('report-rok')!, { key: 'Enter' })
    expect(await screen.findByRole('option', { name: '2025' })).toBeTruthy()
    expect(screen.getByRole('option', { name: '2024' })).toBeTruthy()
    expect(screen.getByRole('option', { name: '2023' })).toBeTruthy()
  })

  test('defaults rok to latest available data year when current year has no data', async () => {
    mockedInvoke.mockImplementation(async cmd => {
      if (cmd === 'get_roky') return [{ Rok: 2024 }]
      if (cmd === 'get_sport_roky') return [{ Rok: 2025 }]
      if (isReportCommand(cmd)) return []
      throw new Error(`unexpected invoke ${cmd}`)
    })

    renderReports()

    await waitFor(() => expect(mockedInvoke).toHaveBeenCalledWith('get_yearly_doklady_report', { rok: 2025 }))
  })

  test('generates yearly doklady report and computes exact total and Slovak pluralization', async () => {
    mockedInvoke.mockImplementation(async cmd => {
      if (cmd === 'get_roky') return [{ Rok: 2025 }]
      if (cmd === 'get_sport_roky') return []
      if (cmd === 'get_yearly_doklady_report') {
        return [
          { ID: 1, Meno: 'Ján', Priezvisko: 'Novák', TotalPreplatene: 150.5, DokladyCount: 2 },
          { ID: 2, Meno: 'Anna', Priezvisko: 'Kováčová', TotalPreplatene: 275, DokladyCount: 3 }
        ]
      }
      if (isReportCommand(cmd)) return []
      throw new Error(`unexpected invoke ${cmd}`)
    })

    renderReports()

    await waitFor(() => expect(mockedInvoke).toHaveBeenCalledWith('get_yearly_doklady_report', { rok: 2025 }))
    expect(await screen.findByText(/Celkom: 425,50 €/)).toBeTruthy()
    expect(screen.getByText('(2 zamestnanci, 5 dokladov)')).toBeTruthy()
  })

  test('auto-generates monthly sport report when filters change', async () => {
    const currentMesiac = new Date().getMonth() + 1
    mockedInvoke.mockImplementation(async cmd => {
      if (cmd === 'get_roky') return [{ Rok: 2025 }]
      if (cmd === 'get_sport_roky') return []
      if (cmd === 'get_monthly_sport_report') {
        return [{ ID: 1, Meno: 'Peter', Priezvisko: 'Horváth', TotalPreplatene: 100, DokladyCount: 1 }]
      }
      if (isReportCommand(cmd)) return []
      throw new Error(`unexpected invoke ${cmd}`)
    })

    renderReports()
    await waitFor(() => expect(mockedInvoke).toHaveBeenCalledWith('get_yearly_doklady_report', { rok: 2025 }))

    await selectOption('report-doc-type', 'Športové doklady')
    await selectOption('report-period-type', 'Mesačný')

    await waitFor(() =>
      expect(mockedInvoke).toHaveBeenCalledWith('get_monthly_sport_report', { rok: 2025, mesiac: currentMesiac })
    )

    await selectOption('report-mesiac', 'Jún')
    await waitFor(() => expect(mockedInvoke).toHaveBeenCalledWith('get_monthly_sport_report', { rok: 2025, mesiac: 6 }))
    expect(await screen.findByText('(1 zamestnanec, 1 doklad)')).toBeTruthy()
  })

  test('calls onSwitch with Zamestnanci on back', async () => {
    mockedInvoke.mockImplementation(async cmd => {
      if (cmd === 'get_roky') return []
      if (cmd === 'get_sport_roky') return []
      if (isReportCommand(cmd)) return []
      throw new Error(`unexpected invoke ${cmd}`)
    })
    const onSwitch = vi.fn<(view: ViewName, data?: unknown) => void>()

    renderReports(onSwitch)
    await waitFor(() => expect(mockedInvoke).toHaveBeenCalledWith('get_roky'))

    fireEvent.click(screen.getByRole('button', { name: 'Späť' }))
    expect(onSwitch).toHaveBeenCalledWith('Zamestnanci')
  })

  test('formats Slovak pluralization for 5 entries', async () => {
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

    renderReports()

    expect(await screen.findByText('(5 zamestnancov, 6 dokladov)')).toBeTruthy()
  })
})
