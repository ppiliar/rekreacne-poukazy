import { describe, expect, test, vi, beforeEach } from 'vitest'
import { shallowMount } from '@vue/test-utils'

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn()
}))

import { invoke } from '@tauri-apps/api/core'
import DokladyAdd from '../src/components/DokladyAdd.vue'

const mockedInvoke = vi.mocked(invoke)

async function flushPromises(): Promise<void> {
  await Promise.resolve()
  await Promise.resolve()
}

describe('DokladyAdd.vue', () => {
  const toast = { add: vi.fn() }

  beforeEach(() => {
    vi.clearAllMocks()
  })

  test('auto-calculates preplatene using only approved existing sums and loads once on mount', async () => {
    const year = new Date().getFullYear()

    mockedInvoke.mockImplementation(async cmd => {
      if (cmd === 'get_doklady') {
        return [
          { ID: 1, Preplatene: 200, Suma: 0, Datum: '-', Schvalene: 'Schválené', Poznamka: '', Rok: year, ZAM_ID: 10 },
          { ID: 2, Preplatene: 50, Suma: 0, Datum: '-', Schvalene: 'Čakajúce', Poznamka: '', Rok: year, ZAM_ID: 10 }
        ]
      }
      throw new Error(`unexpected invoke ${cmd}`)
    })

    const wrapper = shallowMount(DokladyAdd, {
      props: { compData: 10 },
      global: {
        stubs: { ThemeToggle: true, Button: true, DatePicker: true, Select: true, InputNumber: true, Textarea: true },
        mocks: { $toast: toast }
      }
    })

    await flushPromises()

    expect(mockedInvoke.mock.calls.filter(c => c[0] === 'get_doklady')).toHaveLength(1)

    wrapper.vm.form.rok = year
    wrapper.vm.form.suma = 1000
    await wrapper.vm.$nextTick()

    expect(wrapper.vm.form.preplatene).toBe(75)

    wrapper.vm.form.schvalene = 'Zamietnuté'
    await wrapper.vm.$nextTick()
    expect(wrapper.vm.form.preplatene).toBe(0)
  })

  test('submit validates suma and rok and calls add_doklad without client preplatene', async () => {
    mockedInvoke.mockImplementation(async cmd => {
      if (cmd === 'get_doklady') return []
      if (cmd === 'add_doklad') return null
      throw new Error(`unexpected invoke ${cmd}`)
    })

    const wrapper = shallowMount(DokladyAdd, {
      props: { compData: 10 },
      global: {
        stubs: { ThemeToggle: true, Button: true, DatePicker: true, Select: true, InputNumber: true, Textarea: true },
        mocks: { $toast: toast }
      }
    })

    await flushPromises()

    wrapper.vm.form.suma = 0
    await wrapper.vm.submit()
    expect(toast.add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'warn' }))

    vi.clearAllMocks()
    wrapper.vm.form.suma = 100
    wrapper.vm.form.rok = null
    await wrapper.vm.submit()
    expect(toast.add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'warn' }))
    expect(mockedInvoke).not.toHaveBeenCalledWith('add_doklad', expect.anything())

    vi.clearAllMocks()
    wrapper.vm.form.suma = 100
    wrapper.vm.form.datum = new Date(2025, 0, 2)
    wrapper.vm.form.schvalene = 'Schválené'
    wrapper.vm.form.poznamka = 'x'
    wrapper.vm.form.rok = 2025

    await wrapper.vm.submit()

    expect(mockedInvoke).toHaveBeenCalledWith('add_doklad', {
      suma: 100,
      zamId: 10,
      rok: 2025,
      schvalene: 'Schválené',
      poznamka: 'x',
      datum: '2025-01-02'
    })

    expect(wrapper.emitted('switch')?.[0]).toEqual(['Doklady', 10])
  })

  test('submit formats null date to dash for database', async () => {
    mockedInvoke.mockImplementation(async cmd => {
      if (cmd === 'get_doklady') return []
      if (cmd === 'add_doklad') return null
      throw new Error(`unexpected invoke ${cmd}`)
    })

    const wrapper = shallowMount(DokladyAdd, {
      props: { compData: 11 },
      global: {
        stubs: { ThemeToggle: true, Button: true, DatePicker: true, Select: true, InputNumber: true, Textarea: true },
        mocks: { $toast: toast }
      }
    })

    await flushPromises()

    wrapper.vm.form.suma = 150
    wrapper.vm.form.datum = null
    wrapper.vm.form.schvalene = 'Čakajúce'
    wrapper.vm.form.rok = 2025

    await wrapper.vm.submit()

    expect(mockedInvoke).toHaveBeenCalledWith(
      'add_doklad',
      expect.objectContaining({
        datum: '-'
      })
    )
  })
})
