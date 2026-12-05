import { describe, expect, test, vi, beforeEach, afterEach } from 'vitest'
import { shallowMount } from '@vue/test-utils'

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn()
}))

import { invoke } from '@tauri-apps/api/core'
import SportDoklady from '../src/components/SportDoklady.vue'
import { parseDecimal } from '../src/utils/numberFormat'

const mockedInvoke = vi.mocked(invoke)

async function flushPromises(): Promise<void> {
  await Promise.resolve()
  await Promise.resolve()
}

describe('SportDoklady.vue', () => {
  const toast = { add: vi.fn() }
  const confirm = { require: vi.fn() }

  const originalPrint = window.print
  const originalAddEvent = window.addEventListener
  const originalRemoveEvent = window.removeEventListener

  beforeEach(() => {
    vi.clearAllMocks()
    window.print = vi.fn()
    window.addEventListener = vi.fn()
    window.removeEventListener = vi.fn()
  })

  afterEach(() => {
    window.print = originalPrint
    window.addEventListener = originalAddEvent
    window.removeEventListener = originalRemoveEvent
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

    const wrapper = shallowMount(SportDoklady, {
      props: { compData: 123 },
      global: {
        stubs: { ThemeToggle: true, Button: true, DataTable: true, Column: true, Select: true, Knob: true },
        mocks: { $toast: toast, $confirm: confirm }
      }
    })

    for (let i = 0; i < 4; i++) {
      await flushPromises()
      await wrapper.vm.$nextTick()
    }

    expect(wrapper.vm.roky.some(r => r.Rok === currentYear)).toBe(true)
    expect(parseDecimal(wrapper.vm.celkSuma)).toBeCloseTo(300)
    expect(parseDecimal(wrapper.vm.celkPrepSchvalene)).toBeCloseTo(55)
    expect(parseDecimal(wrapper.vm.moznePrep)).toBeCloseTo(220)
    expect(wrapper.html()).toContain('14.03.2025')

    expect(window.addEventListener).toHaveBeenCalledWith('afterprint', wrapper.vm.onAfterPrint)

    wrapper.unmount()
    expect(window.removeEventListener).toHaveBeenCalledWith('afterprint', wrapper.vm.onAfterPrint)
  })

  test('remove uses confirm and on accept removes and refreshes table', async () => {
    const currentYear = new Date().getFullYear()

    mockedInvoke.mockImplementation(async cmd => {
      if (cmd === 'get_zamestnanec') return { ID: 123, Meno: 'A', Priezvisko: 'B' }
      if (cmd === 'get_sport_roky') return [{ Rok: currentYear }]
      if (cmd === 'get_sport_doklady') return []
      if (cmd === 'remove_sport_doklad') return null
      throw new Error(`unexpected invoke ${cmd}`)
    })

    const wrapper = shallowMount(SportDoklady, {
      props: { compData: 123 },
      global: {
        stubs: { ThemeToggle: true, Button: true, DataTable: true, Column: true, Select: true, Knob: true },
        mocks: { $toast: toast, $confirm: confirm }
      }
    })

    await flushPromises()

    const updateSpy = vi.spyOn(wrapper.vm, 'updateTable').mockResolvedValue()

    wrapper.vm.remove(7)
    expect(confirm.require).toHaveBeenCalled()

    const opts = confirm.require.mock.calls[0][0] as { accept: () => Promise<void> }
    await opts.accept()

    expect(mockedInvoke).toHaveBeenCalledWith('remove_sport_doklad', { id: 7 })
    expect(updateSpy).toHaveBeenCalled()
  })

  test('printPdf calls window.print', async () => {
    mockedInvoke.mockImplementation(async cmd => {
      if (cmd === 'get_zamestnanec') return { ID: 123, Meno: 'A', Priezvisko: 'B' }
      if (cmd === 'get_sport_roky') return [{ Rok: new Date().getFullYear() }]
      if (cmd === 'get_sport_doklady') return []
      throw new Error(`unexpected invoke ${cmd}`)
    })

    const wrapper = shallowMount(SportDoklady, {
      props: { compData: 123 },
      global: {
        stubs: { ThemeToggle: true, Button: true, DataTable: true, Column: true, Select: true, Knob: true },
        mocks: { $toast: toast, $confirm: confirm }
      }
    })

    await flushPromises()

    wrapper.vm.printPdf()
    expect(wrapper.vm.printCreatedAt).toBeTruthy()

    await wrapper.vm.$nextTick()
    expect(window.print).toHaveBeenCalled()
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

    const wrapper = shallowMount(SportDoklady, {
      props: { compData: 123 },
      global: {
        stubs: { ThemeToggle: true, Button: true, DataTable: true, Column: true, Select: true, Knob: true },
        mocks: { $toast: toast, $confirm: confirm }
      }
    })

    for (let i = 0; i < 4; i++) {
      await flushPromises()
      await wrapper.vm.$nextTick()
    }

    expect(parseDecimal(wrapper.vm.celkPrepSchvalene)).toBeCloseTo(300)
    expect(parseDecimal(wrapper.vm.moznePrep)).toBeCloseTo(0)
    expect(wrapper.vm.percent).toBe(100)
  })
})
