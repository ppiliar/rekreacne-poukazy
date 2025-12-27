import { describe, expect, test, vi, beforeEach, afterEach } from 'vitest'
import { shallowMount } from '@vue/test-utils'

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn()
}))

import { invoke } from '@tauri-apps/api/core'
import Zamestnanci from '../src/components/Zamestnanci.vue'
import { parseDecimal } from '../src/utils/numberFormat'

async function flushPromises() {
  await Promise.resolve()
  await Promise.resolve()
}

describe('Zamestnanci.vue', () => {
  const toast = { add: vi.fn() }
  const confirm = { require: vi.fn() }
  const originalPrint = window.print

  beforeEach(() => {
    vi.clearAllMocks()
    window.print = vi.fn()
  })

  afterEach(() => {
    window.print = originalPrint
  })

  test('loads employees on mount and filters by search', async () => {
    invoke.mockResolvedValueOnce([
      { ID: 1, Meno: 'Ján', Priezvisko: 'Novák' },
      { ID: 2, Meno: 'Peter', Priezvisko: 'Hronec' }
    ])

    const wrapper = shallowMount(Zamestnanci, {
      global: {
        stubs: { ThemeToggle: true, Button: true, DataTable: true, Column: true, InputText: true },
        mocks: { $toast: toast, $confirm: confirm }
      }
    })

    await flushPromises()

    expect(invoke).toHaveBeenCalledWith('get_zamestnanci')
    expect(wrapper.vm.zamestnanci).toHaveLength(2)

    wrapper.vm.search = 'nov'
    expect(wrapper.vm.filteredZamestnanci).toHaveLength(1)
    expect(wrapper.vm.filteredZamestnanci[0].ID).toBe(1)
  })

  test('navigation emits correct switch events', async () => {
    invoke.mockResolvedValueOnce([])

    const wrapper = shallowMount(Zamestnanci, {
      global: {
        stubs: { ThemeToggle: true, Button: true, DataTable: true, Column: true, InputText: true },
        mocks: { $toast: toast, $confirm: confirm }
      }
    })

    await flushPromises()

    wrapper.vm.add()
    wrapper.vm.edit(5)
    wrapper.vm.doklady(10)
    wrapper.vm.sportDoklady(11)

    const events = wrapper.emitted('switch')
    expect(events[0]).toEqual(['ZamestnanciAdd'])
    expect(events[1]).toEqual(['ZamestnanciEdit', 5])
    expect(events[2]).toEqual(['Doklady', 10])
    expect(events[3]).toEqual(['SportDoklady', 11])
  })

  test('remove uses confirm and invokes backend on accept', async () => {
    invoke.mockResolvedValueOnce([{ ID: 1, Meno: 'Ján', Priezvisko: 'Novák' }])

    const wrapper = shallowMount(Zamestnanci, {
      global: {
        stubs: { ThemeToggle: true, Button: true, DataTable: true, Column: true, InputText: true },
        mocks: { $toast: toast, $confirm: confirm }
      }
    })

    await flushPromises()

    const reloadSpy = vi.spyOn(wrapper.vm, 'loadZamestnanci').mockResolvedValue()
    invoke.mockResolvedValueOnce(null) // remove_zamestnanec

    wrapper.vm.remove(1)
    expect(confirm.require).toHaveBeenCalled()

    const opts = confirm.require.mock.calls[0][0]
    await opts.accept()

    expect(invoke).toHaveBeenCalledWith('remove_zamestnanec', { id: 1 })
    expect(reloadSpy).toHaveBeenCalled()
    expect(toast.add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'success' }))
  })

  test('printAllPdf loads report rows once and calls window.print', async () => {
    invoke.mockResolvedValueOnce([]) // initial get_zamestnanci

    const wrapper = shallowMount(Zamestnanci, {
      global: {
        stubs: { ThemeToggle: true, Button: true, DataTable: true, Column: true, InputText: true },
        mocks: { $toast: toast, $confirm: confirm }
      }
    })

    await flushPromises()

    const year = wrapper.vm.reportYear
    invoke.mockResolvedValueOnce([
      { ID: 1, Meno: 'Ján', Priezvisko: 'Novák', TotalSuma: 100, TotalPreplatene: 55 },
      { ID: 2, Meno: 'Peter', Priezvisko: 'Hronec', TotalSuma: 200, TotalPreplatene: 0 }
    ])

    await wrapper.vm.printAllPdf()

    expect(invoke).toHaveBeenCalledWith('get_zamestnanci_report', { rok: year })
    expect(wrapper.vm.reportRows).toHaveLength(2)

    // totals are strings; validate numerically
    expect(parseDecimal(wrapper.vm.reportTotals.totalSuma)).toBeCloseTo(300)
    expect(parseDecimal(wrapper.vm.reportTotals.totalPreplatene)).toBeCloseTo(55)

    expect(window.print).toHaveBeenCalled()
  })

  test('report remaining is computed correctly across multiple employees (cap at 0)', async () => {
    invoke.mockResolvedValueOnce([]) // initial get_zamestnanci

    const wrapper = shallowMount(Zamestnanci, {
      global: {
        stubs: { ThemeToggle: true, Button: true, DataTable: true, Column: true, InputText: true },
        mocks: { $toast: toast, $confirm: confirm }
      }
    })

    await flushPromises()

    const year = wrapper.vm.reportYear

    invoke.mockResolvedValueOnce([
      { ID: 1, Meno: 'A', Priezvisko: 'Alpha', TotalSuma: 0, TotalPreplatene: 50 },
      { ID: 2, Meno: 'B', Priezvisko: 'Beta', TotalSuma: 0, TotalPreplatene: 275 },
      { ID: 3, Meno: 'C', Priezvisko: 'Gamma', TotalSuma: 0, TotalPreplatene: 300 }
    ])

    await wrapper.vm.printAllPdf()

    expect(invoke).toHaveBeenCalledWith('get_zamestnanci_report', { rok: year })

    const byId = new Map(wrapper.vm.reportRows.map(r => [r.id, r]))

    expect(parseDecimal(byId.get(1).remaining)).toBeCloseTo(225)
    expect(parseDecimal(byId.get(2).remaining)).toBeCloseTo(0)
    expect(parseDecimal(byId.get(3).remaining)).toBeCloseTo(0)

    expect(parseDecimal(wrapper.vm.reportTotals.remaining)).toBeCloseTo(225)
  })
})
