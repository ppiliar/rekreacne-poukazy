import { describe, expect, test, vi, beforeEach, afterEach } from 'vitest'
import { shallowMount } from '@vue/test-utils'

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn()
}))

import { invoke } from '@tauri-apps/api/core'
import Doklady from '../src/components/Doklady.vue'
import { parseDecimal } from '../src/utils/numberFormat'

async function flushPromises() {
  await Promise.resolve()
  await Promise.resolve()
}

describe('Doklady.vue', () => {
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

  test('loads employee, years and doklady on mount and computes totals', async () => {
    const currentYear = new Date().getFullYear()

    invoke.mockImplementation(async (cmd, args) => {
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
          { ID: 1, Suma: '100', Preplatene: '55', Datum: '-', Schvalene: 'Schválené', Poznamka: '' },
          { ID: 2, Suma: '200', Preplatene: '110', Datum: '-', Schvalene: 'Schválené', Poznamka: '' }
        ]
      }
      throw new Error(`unexpected invoke ${cmd}`)
    })

    const wrapper = shallowMount(Doklady, {
      props: { compData: 123 },
      global: {
        stubs: {
          ThemeToggle: true,
          Button: true,
          DataTable: true,
          Column: true,
          Dropdown: true,
          Knob: true
        },
        mocks: {
          $toast: toast,
          $confirm: confirm
        }
      }
    })

    await flushPromises()
    await wrapper.vm.$nextTick()
    await flushPromises()

    expect(invoke).toHaveBeenCalledWith('get_zamestnanec', { id: 123 })
    expect(invoke).toHaveBeenCalledWith('get_roky')
    expect(invoke).toHaveBeenCalledWith('get_doklady', { zamId: 123, rok: currentYear })

    // ensures current year was added to roky if missing
    expect(wrapper.vm.roky.some(r => r.Rok === currentYear)).toBe(true)

    // totals are formatted strings; assert numerically to avoid locale brittleness
    expect(parseDecimal(wrapper.vm.celkSuma)).toBeCloseTo(300)
    expect(parseDecimal(wrapper.vm.celkPrep)).toBeCloseTo(165)

    // computed
    expect(parseDecimal(wrapper.vm.moznePrep)).toBeCloseTo(110)

    // registered afterprint listener
    expect(window.addEventListener).toHaveBeenCalledWith('afterprint', wrapper.vm.onAfterPrint)

    wrapper.unmount()
    expect(window.removeEventListener).toHaveBeenCalledWith('afterprint', wrapper.vm.onAfterPrint)
  })

  test('changing rok triggers updateTable', async () => {
    const currentYear = new Date().getFullYear()

    invoke.mockImplementation(async cmd => {
      if (cmd === 'get_zamestnanec') return { ID: 123, Meno: 'A', Priezvisko: 'B' }
      if (cmd === 'get_roky') return [{ Rok: currentYear }, { Rok: currentYear - 1 }]
      if (cmd === 'get_doklady') return []
      throw new Error(`unexpected invoke ${cmd}`)
    })

    const wrapper = shallowMount(Doklady, {
      props: { compData: 123 },
      global: {
        stubs: { ThemeToggle: true, Button: true, DataTable: true, Column: true, Dropdown: true, Knob: true },
        mocks: { $toast: toast, $confirm: confirm }
      }
    })

    await flushPromises()
    const callsBefore = invoke.mock.calls.filter(c => c[0] === 'get_doklady').length

    wrapper.vm.rok = currentYear - 1
    await flushPromises()

    const callsAfter = invoke.mock.calls.filter(c => c[0] === 'get_doklady').length
    expect(callsAfter).toBeGreaterThan(callsBefore)
  })

  test('remove with invalid id shows toast error and does not open confirm', async () => {
    invoke.mockImplementation(async cmd => {
      if (cmd === 'get_zamestnanec') return { ID: 123, Meno: 'A', Priezvisko: 'B' }
      if (cmd === 'get_roky') return [{ Rok: new Date().getFullYear() }]
      if (cmd === 'get_doklady') return []
      return null
    })

    const wrapper = shallowMount(Doklady, {
      props: { compData: 123 },
      global: {
        stubs: { ThemeToggle: true, Button: true, DataTable: true, Column: true, Dropdown: true, Knob: true },
        mocks: { $toast: toast, $confirm: confirm }
      }
    })

    await flushPromises()

    wrapper.vm.remove('abc')
    expect(toast.add).toHaveBeenCalled()
    expect(confirm.require).not.toHaveBeenCalled()
  })

  test('remove uses ConfirmDialog and on accept removes and refreshes table', async () => {
    const currentYear = new Date().getFullYear()

    invoke.mockImplementation(async cmd => {
      if (cmd === 'get_zamestnanec') return { ID: 123, Meno: 'A', Priezvisko: 'B' }
      if (cmd === 'get_roky') return [{ Rok: currentYear }]
      if (cmd === 'get_doklady') return []
      if (cmd === 'remove_doklad') return null
      throw new Error(`unexpected invoke ${cmd}`)
    })

    const wrapper = shallowMount(Doklady, {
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
    expect(opts.acceptLabel).toBe('Áno')

    await opts.accept()

    expect(invoke).toHaveBeenCalledWith('remove_doklad', { id: 7 })
    expect(updateSpy).toHaveBeenCalled()
    expect(toast.add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'success' }))
  })

  test('printPdf sets createdAt and calls window.print on nextTick', async () => {
    invoke.mockImplementation(async cmd => {
      if (cmd === 'get_zamestnanec') return { ID: 123, Meno: 'A', Priezvisko: 'B' }
      if (cmd === 'get_roky') return [{ Rok: new Date().getFullYear() }]
      if (cmd === 'get_doklady') return []
      throw new Error(`unexpected invoke ${cmd}`)
    })

    const wrapper = shallowMount(Doklady, {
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

  test('remaining (moznePrep) caps at 0 when preplatene exceeds limit across multiple entries', async () => {
    const currentYear = new Date().getFullYear()

    invoke.mockImplementation(async cmd => {
      if (cmd === 'get_zamestnanec') return { ID: 123, Meno: 'A', Priezvisko: 'B' }
      if (cmd === 'get_roky') return [{ Rok: currentYear }]
      if (cmd === 'get_doklady') return []
      throw new Error(`unexpected invoke ${cmd}`)
    })

    const wrapper = shallowMount(Doklady, {
      props: { compData: 123 },
      global: {
        stubs: { ThemeToggle: true, Button: true, DataTable: true, Column: true, Dropdown: true, Knob: true },
        mocks: { $toast: toast, $confirm: confirm }
      }
    })

    await flushPromises()

    wrapper.vm.tableData = [
      { ID: 1, Suma: '100', Preplatene: '200', Datum: '-', Schvalene: 'Schválené', Poznamka: '' },
      { ID: 2, Suma: '100', Preplatene: '80', Datum: '-', Schvalene: 'Schválené', Poznamka: '' },
      { ID: 3, Suma: '100', Preplatene: '30', Datum: '-', Schvalene: 'Schválené', Poznamka: '' }
    ]
    wrapper.vm.calculateTotals()

    expect(parseDecimal(wrapper.vm.celkPrep)).toBeCloseTo(310)
    expect(parseDecimal(wrapper.vm.moznePrep)).toBeCloseTo(0)
  })
})
