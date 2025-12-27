import { describe, expect, test, vi, beforeEach, afterEach } from 'vitest'
import { shallowMount } from '@vue/test-utils'

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn()
}))

import { invoke } from '@tauri-apps/api/core'
import SportDoklady from '../src/components/SportDoklady.vue'
import { parseDecimal } from '../src/utils/numberFormat'

async function flushPromises() {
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

  test('loads employee, years and sport doklady; totals count only approved for cap', async () => {
    const currentYear = new Date().getFullYear()

    invoke.mockImplementation(async (cmd, args) => {
      if (cmd === 'get_zamestnanec') return { ID: 123, Meno: 'Ján', Priezvisko: 'Novák' }
      if (cmd === 'get_sport_roky') return [{ Rok: currentYear - 1 }]
      if (cmd === 'get_sport_doklady') {
        expect(args).toEqual({ zamId: 123, rok: currentYear })
        return [
          { ID: 1, Suma: '100', Preplatene: '55', Schvalene: 'Schválené', Datum: '-', Poznamka: '' },
          { ID: 2, Suma: '200', Preplatene: '110', Schvalene: 'Čakajúce', Datum: '-', Poznamka: '' }
        ]
      }
      throw new Error(`unexpected invoke ${cmd}`)
    })

    const wrapper = shallowMount(SportDoklady, {
      props: { compData: 123 },
      global: {
        stubs: { ThemeToggle: true, Button: true, DataTable: true, Column: true, Dropdown: true, Knob: true },
        mocks: { $toast: toast, $confirm: confirm }
      }
    })

    // mounted() awaits multiple invokes; give it a few ticks to finish before asserting
    for (let i = 0; i < 4; i++) {
      await flushPromises()
      await wrapper.vm.$nextTick()
    }

    expect(wrapper.vm.roky.some(r => r.Rok === currentYear)).toBe(true)
    expect(parseDecimal(wrapper.vm.celkSuma)).toBeCloseTo(300)
    expect(parseDecimal(wrapper.vm.celkPrepSchvalene)).toBeCloseTo(55)
    expect(parseDecimal(wrapper.vm.moznePrep)).toBeCloseTo(220)

    expect(window.addEventListener).toHaveBeenCalledWith('afterprint', wrapper.vm.onAfterPrint)

    wrapper.unmount()
    expect(window.removeEventListener).toHaveBeenCalledWith('afterprint', wrapper.vm.onAfterPrint)
  })

  test('remove uses confirm and on accept removes and refreshes table', async () => {
    const currentYear = new Date().getFullYear()

    invoke.mockImplementation(async cmd => {
      if (cmd === 'get_zamestnanec') return { ID: 123, Meno: 'A', Priezvisko: 'B' }
      if (cmd === 'get_sport_roky') return [{ Rok: currentYear }]
      if (cmd === 'get_sport_doklady') return []
      if (cmd === 'remove_sport_doklad') return null
      throw new Error(`unexpected invoke ${cmd}`)
    })

    const wrapper = shallowMount(SportDoklady, {
      props: { compData: 123 },
      global: {
        stubs: { ThemeToggle: true, Button: true, DataTable: true, Column: true, Dropdown: true, Knob: true },
        mocks: { $toast: toast, $confirm: confirm }
      }
    })

    await flushPromises()

    const updateSpy = vi.spyOn(wrapper.vm, 'updateTable').mockResolvedValue()

    wrapper.vm.remove(7)
    expect(confirm.require).toHaveBeenCalled()

    const opts = confirm.require.mock.calls[0][0]
    await opts.accept()

    expect(invoke).toHaveBeenCalledWith('remove_sport_doklad', { id: 7 })
    expect(updateSpy).toHaveBeenCalled()
  })

  test('printPdf calls window.print', async () => {
    invoke.mockImplementation(async cmd => {
      if (cmd === 'get_zamestnanec') return { ID: 123, Meno: 'A', Priezvisko: 'B' }
      if (cmd === 'get_sport_roky') return [{ Rok: new Date().getFullYear() }]
      if (cmd === 'get_sport_doklady') return []
      throw new Error(`unexpected invoke ${cmd}`)
    })

    const wrapper = shallowMount(SportDoklady, {
      props: { compData: 123 },
      global: {
        stubs: { ThemeToggle: true, Button: true, DataTable: true, Column: true, Dropdown: true, Knob: true },
        mocks: { $toast: toast, $confirm: confirm }
      }
    })

    await flushPromises()

    wrapper.vm.printPdf()
    expect(wrapper.vm.printCreatedAt).toBeTruthy()

    await wrapper.vm.$nextTick()
    expect(window.print).toHaveBeenCalled()
  })

  test('remaining (moznePrep) is based on multiple approved entries (cap across entries)', async () => {
    const currentYear = new Date().getFullYear()

    invoke.mockImplementation(async (cmd, args) => {
      if (cmd === 'get_zamestnanec') return { ID: 123, Meno: 'A', Priezvisko: 'B' }
      if (cmd === 'get_sport_roky') return [{ Rok: currentYear }]
      if (cmd === 'get_sport_doklady') {
        expect(args).toEqual({ zamId: 123, rok: currentYear })
        return [
          { ID: 1, Suma: '100', Preplatene: '55', Schvalene: 'Schválené', Datum: '-', Poznamka: '' },
          { ID: 2, Suma: '200', Preplatene: '110', Schvalene: 'Schválené', Datum: '-', Poznamka: '' },
          { ID: 3, Suma: '500', Preplatene: '999', Schvalene: 'Čakajúce', Datum: '-', Poznamka: '' }
        ]
      }
      throw new Error(`unexpected invoke ${cmd}`)
    })

    const wrapper = shallowMount(SportDoklady, {
      props: { compData: 123 },
      global: {
        stubs: { ThemeToggle: true, Button: true, DataTable: true, Column: true, Dropdown: true, Knob: true },
        mocks: { $toast: toast, $confirm: confirm }
      }
    })

    for (let i = 0; i < 4; i++) {
      await flushPromises()
      await wrapper.vm.$nextTick()
    }

    // approved-only sum = 55 + 110 = 165 => remaining = 110
    expect(parseDecimal(wrapper.vm.celkPrepSchvalene)).toBeCloseTo(165)
    expect(parseDecimal(wrapper.vm.moznePrep)).toBeCloseTo(110)
  })
})
