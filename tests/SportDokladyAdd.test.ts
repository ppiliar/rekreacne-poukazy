import { describe, expect, test, vi, beforeEach } from 'vitest'
import { shallowMount } from '@vue/test-utils'

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn()
}))

import { invoke } from '@tauri-apps/api/core'
import SportDokladyAdd from '../src/components/SportDokladyAdd.vue'

const mockedInvoke = vi.mocked(invoke)

async function flushPromises(): Promise<void> {
  await Promise.resolve()
  await Promise.resolve()
}

describe('SportDokladyAdd.vue', () => {
  const toast = { add: vi.fn() }

  beforeEach(() => {
    vi.clearAllMocks()
  })

  test('auto-calculates preplatene using only approved existing sums and loads once on mount', async () => {
    mockedInvoke.mockImplementation(async cmd => {
      if (cmd === 'get_sport_doklady') {
        return [
          { ID: 1, Preplatene: 200, Schvalene: 'Schválené' },
          { ID: 2, Preplatene: 50, Schvalene: 'Čakajúce' }
        ]
      }
      throw new Error(`unexpected invoke ${cmd}`)
    })

    const wrapper = shallowMount(SportDokladyAdd, {
      props: { compData: 10 },
      global: {
        stubs: {
          ThemeToggle: true,
          Button: true,
          Checkbox: true,
          DatePicker: true,
          Select: true,
          InputNumber: true,
          InputText: true,
          Textarea: true
        },
        mocks: { $toast: toast }
      }
    })

    await flushPromises()

    expect(mockedInvoke.mock.calls.filter(c => c[0] === 'get_sport_doklady')).toHaveLength(1)

    wrapper.vm.form.suma = 1000
    await wrapper.vm.$nextTick()

    expect(wrapper.vm.form.preplatene).toBe(75)

    wrapper.vm.form.schvalene = 'Zamietnuté'
    await wrapper.vm.$nextTick()
    expect(wrapper.vm.form.preplatene).toBe(0)
  })

  test('blocks invalid period range and still allows saving with non-blocking eligibility warning', async () => {
    mockedInvoke.mockImplementation(async cmd => {
      if (cmd === 'get_sport_doklady') return []
      if (cmd === 'add_sport_doklad') return null
      throw new Error(`unexpected invoke ${cmd}`)
    })

    const wrapper = shallowMount(SportDokladyAdd, {
      props: { compData: 10 },
      global: {
        stubs: {
          ThemeToggle: true,
          Button: true,
          Checkbox: true,
          DatePicker: true,
          Select: true,
          InputNumber: true,
          InputText: true,
          Textarea: true
        },
        mocks: { $toast: toast }
      }
    })

    await flushPromises()

    wrapper.vm.form.suma = 100
    wrapper.vm.form.rok = 2025
    wrapper.vm.form.obdobieOd = new Date(2025, 5, 1)
    wrapper.vm.form.obdobieDo = new Date(2025, 0, 1)
    await wrapper.vm.submit()
    expect(toast.add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'warn' }))
    expect(mockedInvoke).not.toHaveBeenCalledWith('add_sport_doklad', expect.anything())

    vi.clearAllMocks()
    wrapper.vm.form.dietaMeno = 'A'
    wrapper.vm.form.dietaPriezvisko = 'B'
    wrapper.vm.form.suma = 100
    wrapper.vm.form.datum = new Date(2025, 1, 3)
    wrapper.vm.form.obdobieOd = new Date(2025, 0, 1)
    wrapper.vm.form.obdobieDo = new Date(2025, 5, 1)
    wrapper.vm.form.schvalene = 'Schválené'
    wrapper.vm.form.rok = 2025
    wrapper.vm.form.clenstvo6m = false
    wrapper.vm.form.trvalyPobytSR = false

    await wrapper.vm.submit()

    expect(toast.add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'warn' }))
    expect(mockedInvoke).toHaveBeenCalledWith(
      'add_sport_doklad',
      expect.objectContaining({
        zamId: 10,
        suma: 100,
        rok: 2025,
        datum: '2025-02-03',
        clenstvo6m: 0,
        trvalyPobytSr: 0
      })
    )

    expect(wrapper.emitted('switch')?.[0]).toEqual(['SportDoklady', 10])
  })

  test('submit formats null dates properly', async () => {
    mockedInvoke.mockImplementation(async cmd => {
      if (cmd === 'get_sport_doklady') return []
      if (cmd === 'add_sport_doklad') return null
      throw new Error(`unexpected invoke ${cmd}`)
    })

    const wrapper = shallowMount(SportDokladyAdd, {
      props: { compData: 11 },
      global: {
        stubs: {
          ThemeToggle: true,
          Button: true,
          Checkbox: true,
          DatePicker: true,
          Select: true,
          InputNumber: true,
          InputText: true,
          Textarea: true
        },
        mocks: { $toast: toast }
      }
    })

    await flushPromises()

    wrapper.vm.form.suma = 150
    wrapper.vm.form.datum = null
    wrapper.vm.form.dietaDatumNarodenia = null
    wrapper.vm.form.obdobieOd = null
    wrapper.vm.form.obdobieDo = null
    wrapper.vm.form.rok = 2025

    await wrapper.vm.submit()

    expect(mockedInvoke).toHaveBeenCalledWith(
      'add_sport_doklad',
      expect.objectContaining({
        datum: '-',
        dietaDatumNarodenia: '',
        obdobieOd: '',
        obdobieDo: ''
      })
    )
  })

  test('does not emit saved eligibility warning toast when add_sport_doklad fails', async () => {
    mockedInvoke.mockImplementation(async cmd => {
      if (cmd === 'get_sport_doklady') return []
      if (cmd === 'add_sport_doklad') throw new Error('db fail')
      throw new Error(`unexpected invoke ${cmd}`)
    })

    const wrapper = shallowMount(SportDokladyAdd, {
      props: { compData: 10 },
      global: {
        stubs: {
          ThemeToggle: true,
          Button: true,
          Checkbox: true,
          DatePicker: true,
          Select: true,
          InputNumber: true,
          InputText: true,
          Textarea: true
        },
        mocks: { $toast: toast }
      }
    })

    await flushPromises()

    wrapper.vm.form.suma = 100
    wrapper.vm.form.rok = 2025
    wrapper.vm.form.schvalene = 'Schválené'
    wrapper.vm.form.clenstvo6m = false

    await wrapper.vm.submit()

    expect(toast.add).toHaveBeenCalledTimes(1)
    expect(toast.add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error' }))
    expect(wrapper.emitted('switch')).toBeUndefined()
  })
})
