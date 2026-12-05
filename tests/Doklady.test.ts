import { describe, expect, test, vi, beforeEach, afterEach } from 'vitest'
import { shallowMount } from '@vue/test-utils'

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn()
}))

import { invoke } from '@tauri-apps/api/core'
import Doklady from '../src/components/Doklady.vue'
import { parseDecimal } from '../src/utils/numberFormat'
import type { Doklad } from '../src/types/models'

const mockedInvoke = vi.mocked(invoke)

async function flushPromises(): Promise<void> {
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

    const wrapper = shallowMount(Doklady, {
      props: { compData: 123 },
      global: {
        stubs: {
          ThemeToggle: true,
          Button: true,
          DataTable: true,
          Column: true,
          Select: true,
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

    expect(wrapper.vm.roky.some(r => r.Rok === currentYear)).toBe(true)

    expect(parseDecimal(wrapper.vm.celkSuma)).toBeCloseTo(600)
    expect(parseDecimal(wrapper.vm.celkPrep)).toBeCloseTo(55)
    expect(parseDecimal(wrapper.vm.moznePrep)).toBeCloseTo(220)
    expect(wrapper.html()).toContain('10.01.2025')

    expect(window.addEventListener).toHaveBeenCalledWith('afterprint', wrapper.vm.onAfterPrint)

    wrapper.unmount()
    expect(window.removeEventListener).toHaveBeenCalledWith('afterprint', wrapper.vm.onAfterPrint)
  })

  test('loadRoky falls back to current year on error', async () => {
    const currentYear = new Date().getFullYear()
    mockedInvoke.mockImplementation(async cmd => {
      if (cmd === 'get_zamestnanec') return { ID: 123, Meno: 'A', Priezvisko: 'B' }
      if (cmd === 'get_roky') throw new Error('db fail')
      if (cmd === 'get_doklady') return []
      throw new Error(`unexpected invoke ${cmd}`)
    })

    const wrapper = shallowMount(Doklady, {
      props: { compData: 123 },
      global: {
        stubs: { ThemeToggle: true, Button: true, DataTable: true, Column: true, Select: true, Knob: true },
        mocks: { $toast: toast, $confirm: confirm }
      }
    })

    await flushPromises()
    expect(wrapper.vm.roky).toEqual([{ Rok: currentYear }])
  })

  test('changing rok triggers updateTable', async () => {
    const currentYear = new Date().getFullYear()

    mockedInvoke.mockImplementation(async cmd => {
      if (cmd === 'get_zamestnanec') return { ID: 123, Meno: 'A', Priezvisko: 'B' }
      if (cmd === 'get_roky') return [{ Rok: currentYear }, { Rok: currentYear - 1 }]
      if (cmd === 'get_doklady') return []
      throw new Error(`unexpected invoke ${cmd}`)
    })

    const wrapper = shallowMount(Doklady, {
      props: { compData: 123 },
      global: {
        stubs: { ThemeToggle: true, Button: true, DataTable: true, Column: true, Select: true, Knob: true },
        mocks: { $toast: toast, $confirm: confirm }
      }
    })

    await flushPromises()
    const callsBefore = mockedInvoke.mock.calls.filter(c => c[0] === 'get_doklady').length

    wrapper.vm.rok = currentYear - 1
    await flushPromises()

    const callsAfter = mockedInvoke.mock.calls.filter(c => c[0] === 'get_doklady').length
    expect(callsAfter).toBeGreaterThan(callsBefore)
  })

  test('remove with invalid id shows toast error and does not open confirm', async () => {
    mockedInvoke.mockImplementation(async cmd => {
      if (cmd === 'get_zamestnanec') return { ID: 123, Meno: 'A', Priezvisko: 'B' }
      if (cmd === 'get_roky') return [{ Rok: new Date().getFullYear() }]
      if (cmd === 'get_doklady') return []
      return null
    })

    const wrapper = shallowMount(Doklady, {
      props: { compData: 123 },
      global: {
        stubs: { ThemeToggle: true, Button: true, DataTable: true, Column: true, Select: true, Knob: true },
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

    mockedInvoke.mockImplementation(async cmd => {
      if (cmd === 'get_zamestnanec') return { ID: 123, Meno: 'A', Priezvisko: 'B' }
      if (cmd === 'get_roky') return [{ Rok: currentYear }]
      if (cmd === 'get_doklady') return []
      if (cmd === 'remove_doklad') return null
      throw new Error(`unexpected invoke ${cmd}`)
    })

    const wrapper = shallowMount(Doklady, {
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

    const opts = confirm.require.mock.calls[0][0] as { acceptLabel: string; accept: () => Promise<void> }
    expect(opts.acceptLabel).toBe('Áno')

    await opts.accept()

    expect(mockedInvoke).toHaveBeenCalledWith('remove_doklad', { id: 7 })
    expect(updateSpy).toHaveBeenCalled()
    expect(toast.add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'success' }))
  })

  test('printPdf sets createdAt and calls window.print on nextTick', async () => {
    mockedInvoke.mockImplementation(async cmd => {
      if (cmd === 'get_zamestnanec') return { ID: 123, Meno: 'A', Priezvisko: 'B' }
      if (cmd === 'get_roky') return [{ Rok: new Date().getFullYear() }]
      if (cmd === 'get_doklady') return []
      throw new Error(`unexpected invoke ${cmd}`)
    })

    const wrapper = shallowMount(Doklady, {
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

  test('remaining (moznePrep) and percent clamp when approved sum exceeds limit', async () => {
    const currentYear = new Date().getFullYear()

    mockedInvoke.mockImplementation(async cmd => {
      if (cmd === 'get_zamestnanec') return { ID: 123, Meno: 'A', Priezvisko: 'B' }
      if (cmd === 'get_roky') return [{ Rok: currentYear }]
      if (cmd === 'get_doklady') return []
      throw new Error(`unexpected invoke ${cmd}`)
    })

    const wrapper = shallowMount(Doklady, {
      props: { compData: 123 },
      global: {
        stubs: { ThemeToggle: true, Button: true, DataTable: true, Column: true, Select: true, Knob: true },
        mocks: { $toast: toast, $confirm: confirm }
      }
    })

    await flushPromises()

    const rows: Doklad[] = [
      { ID: 1, Suma: 100, Preplatene: 200, Datum: '-', Schvalene: 'Schválené', Poznamka: '', Rok: currentYear, ZAM_ID: 123 },
      { ID: 2, Suma: 100, Preplatene: 80, Datum: '-', Schvalene: 'Schválené', Poznamka: '', Rok: currentYear, ZAM_ID: 123 },
      { ID: 3, Suma: 100, Preplatene: 30, Datum: '-', Schvalene: 'Čakajúce', Poznamka: '', Rok: currentYear, ZAM_ID: 123 }
    ]
    wrapper.vm.tableData = rows
    wrapper.vm.calculateTotals()

    expect(parseDecimal(wrapper.vm.celkPrep)).toBeCloseTo(280)
    expect(parseDecimal(wrapper.vm.moznePrep)).toBeCloseTo(0)
    expect(wrapper.vm.percent).toBe(100)
  })
})
