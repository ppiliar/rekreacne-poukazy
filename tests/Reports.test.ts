import { describe, expect, test, vi, beforeEach } from 'vitest'
import { shallowMount } from '@vue/test-utils'

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn()
}))

import { invoke } from '@tauri-apps/api/core'
import Reports from '../src/components/Reports.vue'

const mockedInvoke = vi.mocked(invoke)

async function flushPromises(): Promise<void> {
  for (let i = 0; i < 6; i++) {
    await Promise.resolve()
  }
}

const defaultStubs = {
  ThemeToggle: true,
  Button: true,
  DataTable: true,
  Column: true,
  Select: true,
  Transition: true
}

function isReportCommand(cmd: string): boolean {
  return [
    'get_yearly_doklady_report',
    'get_yearly_sport_report',
    'get_monthly_doklady_report',
    'get_monthly_sport_report'
  ].includes(cmd)
}

describe('Reports.vue', () => {
  const toast = { add: vi.fn() }

  beforeEach(() => {
    vi.clearAllMocks()
  })

  test('loads years on mount from both doklady and sport sources without duplicate report calls', async () => {
    mockedInvoke.mockImplementation(async cmd => {
      if (cmd === 'get_roky') return [{ Rok: 2024 }, { Rok: 2023 }]
      if (cmd === 'get_sport_roky') return [{ Rok: 2025 }, { Rok: 2024 }]
      if (isReportCommand(cmd)) return []
      throw new Error(`unexpected invoke ${cmd}`)
    })

    const wrapper = shallowMount(Reports, {
      global: {
        stubs: defaultStubs,
        mocks: { $toast: toast }
      }
    })

    await flushPromises()

    expect(wrapper.vm.roky.length).toBeGreaterThanOrEqual(3)
    expect(wrapper.vm.roky.some(r => r.Rok === 2025)).toBe(true)
    expect(wrapper.vm.roky.some(r => r.Rok === 2024)).toBe(true)
    expect(wrapper.vm.roky.some(r => r.Rok === 2023)).toBe(true)
    expect(mockedInvoke.mock.calls.filter(c => isReportCommand(c[0]))).toHaveLength(1)
  })

  test('defaults rok to latest available data year when current year has no data', async () => {
    mockedInvoke.mockImplementation(async cmd => {
      if (cmd === 'get_roky') return [{ Rok: 2024 }]
      if (cmd === 'get_sport_roky') return [{ Rok: 2025 }]
      if (isReportCommand(cmd)) return []
      throw new Error(`unexpected invoke ${cmd}`)
    })

    const wrapper = shallowMount(Reports, {
      global: {
        stubs: defaultStubs,
        mocks: { $toast: toast }
      }
    })

    await flushPromises()

    expect(wrapper.vm.rok).toBe(2025)
  })

  test('generates yearly doklady report and computes exact totalPreplatene and totalDokladyCount', async () => {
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

    const wrapper = shallowMount(Reports, {
      global: {
        stubs: defaultStubs,
        mocks: { $toast: toast }
      }
    })

    await flushPromises()

    wrapper.vm.docType = 'doklady'
    wrapper.vm.periodType = 'yearly'
    wrapper.vm.rok = 2025

    await wrapper.vm.generateReport()

    expect(mockedInvoke).toHaveBeenCalledWith('get_yearly_doklady_report', { rok: 2025 })
    expect(wrapper.vm.reportData).toHaveLength(2)
    expect(wrapper.vm.totalPreplatene).toBe(425.5)
    expect(wrapper.vm.totalDokladyCount).toBe(5)
    expect(wrapper.vm.reportGenerated).toBe(true)
  })

  test('generates monthly sport report', async () => {
    mockedInvoke.mockImplementation(async cmd => {
      if (cmd === 'get_roky') return [{ Rok: 2025 }]
      if (cmd === 'get_sport_roky') return []
      if (cmd === 'get_monthly_sport_report') {
        return [
          { ID: 1, Meno: 'Peter', Priezvisko: 'Horváth', TotalPreplatene: 100, DokladyCount: 1 }
        ]
      }
      if (isReportCommand(cmd)) return []
      throw new Error(`unexpected invoke ${cmd}`)
    })

    const wrapper = shallowMount(Reports, {
      global: {
        stubs: defaultStubs,
        mocks: { $toast: toast }
      }
    })

    await flushPromises()

    wrapper.vm.docType = 'sport'
    wrapper.vm.periodType = 'monthly'
    wrapper.vm.rok = 2025
    wrapper.vm.mesiac = 6

    await wrapper.vm.generateReport()

    expect(mockedInvoke).toHaveBeenCalledWith('get_monthly_sport_report', { rok: 2025, mesiac: 6 })
    expect(wrapper.vm.reportData).toHaveLength(1)
    expect(wrapper.vm.reportData[0].Priezvisko).toBe('Horváth')
  })

  test('emits switch to Zamestnanci on back', async () => {
    mockedInvoke.mockImplementation(async cmd => {
      if (cmd === 'get_roky') return []
      if (cmd === 'get_sport_roky') return []
      if (isReportCommand(cmd)) return []
      throw new Error(`unexpected invoke ${cmd}`)
    })

    const wrapper = shallowMount(Reports, {
      global: {
        stubs: defaultStubs,
        mocks: { $toast: toast }
      }
    })

    await flushPromises()

    wrapper.vm.back()

    expect(wrapper.emitted('switch')?.[0]).toEqual(['Zamestnanci'])
  })

  test('auto-generates monthly report when filters change', async () => {
    mockedInvoke.mockImplementation(async cmd => {
      if (cmd === 'get_roky') return [{ Rok: 2025 }]
      if (cmd === 'get_sport_roky') return []
      if (cmd === 'get_monthly_sport_report') {
        return [
          { ID: 1, Meno: 'Peter', Priezvisko: 'Horváth', TotalPreplatene: 100, DokladyCount: 1 }
        ]
      }
      if (isReportCommand(cmd)) return []
      throw new Error(`unexpected invoke ${cmd}`)
    })

    const wrapper = shallowMount(Reports, {
      global: {
        stubs: defaultStubs,
        mocks: { $toast: toast }
      }
    })

    await flushPromises()

    wrapper.vm.docType = 'sport'
    wrapper.vm.periodType = 'monthly'
    wrapper.vm.rok = 2025
    wrapper.vm.mesiac = 6

    await flushPromises()

    expect(mockedInvoke).toHaveBeenCalledWith('get_monthly_sport_report', { rok: 2025, mesiac: 6 })
    expect(wrapper.vm.reportData).toHaveLength(1)
  })

  test('formats Slovak pluralization in totalsSummary for 1, 2, and 5 entries', async () => {
    mockedInvoke.mockImplementation(async cmd => {
      if (cmd === 'get_roky') return [{ Rok: 2025 }]
      if (cmd === 'get_sport_roky') return []
      if (isReportCommand(cmd)) return []
      throw new Error(`unexpected invoke ${cmd}`)
    })

    const wrapper = shallowMount(Reports, {
      global: {
        stubs: defaultStubs,
        mocks: { $toast: toast }
      }
    })

    await flushPromises()

    wrapper.vm.reportData = [{ ID: 1, Meno: 'A', Priezvisko: 'B', TotalPreplatene: 10, DokladyCount: 1 }]
    expect(wrapper.vm.totalsSummary).toBe('1 zamestnanec, 1 doklad')

    wrapper.vm.reportData = [
      { ID: 1, Meno: 'A', Priezvisko: 'B', TotalPreplatene: 10, DokladyCount: 2 },
      { ID: 2, Meno: 'C', Priezvisko: 'D', TotalPreplatene: 20, DokladyCount: 1 }
    ]
    expect(wrapper.vm.totalsSummary).toBe('2 zamestnanci, 3 doklady')

    wrapper.vm.reportData = [
      { ID: 1, Meno: 'A', Priezvisko: 'B', TotalPreplatene: 10, DokladyCount: 2 },
      { ID: 2, Meno: 'C', Priezvisko: 'D', TotalPreplatene: 20, DokladyCount: 1 },
      { ID: 3, Meno: 'E', Priezvisko: 'F', TotalPreplatene: 30, DokladyCount: 1 },
      { ID: 4, Meno: 'G', Priezvisko: 'H', TotalPreplatene: 40, DokladyCount: 1 },
      { ID: 5, Meno: 'I', Priezvisko: 'J', TotalPreplatene: 50, DokladyCount: 1 }
    ]
    expect(wrapper.vm.totalsSummary).toBe('5 zamestnancov, 6 dokladov')
  })
})
