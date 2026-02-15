import { describe, expect, test, vi, beforeEach } from 'vitest'
import { shallowMount } from '@vue/test-utils'

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn()
}))

import { invoke } from '@tauri-apps/api/core'
import Reports from '../src/components/Reports.vue'

async function flushPromises() {
  await Promise.resolve()
  await Promise.resolve()
}

const defaultStubs = {
  ThemeToggle: true,
  Button: true,
  DataTable: true,
  Column: true,
  Select: true,
  Transition: true
}

function isReportCommand(cmd) {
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

  test('loads years on mount from both doklady and sport sources', async () => {
    invoke.mockImplementation(async cmd => {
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

    // Should have merged and deduped years: 2025, 2024, 2023, plus current year
    expect(wrapper.vm.roky.length).toBeGreaterThanOrEqual(3)
    expect(wrapper.vm.roky.some(r => r.Rok === 2025)).toBe(true)
    expect(wrapper.vm.roky.some(r => r.Rok === 2024)).toBe(true)
    expect(wrapper.vm.roky.some(r => r.Rok === 2023)).toBe(true)
  })

  test('defaults rok to latest available data year when current year has no data', async () => {
    invoke.mockImplementation(async cmd => {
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

  test('generates yearly doklady report', async () => {
    invoke.mockImplementation(async cmd => {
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

    expect(invoke).toHaveBeenCalledWith('get_yearly_doklady_report', { rok: 2025 })
    expect(wrapper.vm.reportData).toHaveLength(2)
    expect(wrapper.vm.totalPreplatene).toBe(425.5)
    expect(wrapper.vm.reportGenerated).toBe(true)
  })

  test('generates monthly sport report', async () => {
    invoke.mockImplementation(async cmd => {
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

    expect(invoke).toHaveBeenCalledWith('get_monthly_sport_report', { rok: 2025, mesiac: 6 })
    expect(wrapper.vm.reportData).toHaveLength(1)
    expect(wrapper.vm.reportData[0].Priezvisko).toBe('Horváth')
  })

  test('emits switch to Zamestnanci on back', async () => {
    invoke.mockImplementation(async cmd => {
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
    invoke.mockImplementation(async cmd => {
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

    expect(invoke).toHaveBeenCalledWith('get_monthly_sport_report', { rok: 2025, mesiac: 6 })
    expect(wrapper.vm.reportData).toHaveLength(1)
  })
})
