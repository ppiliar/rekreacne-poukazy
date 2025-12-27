import { describe, expect, test, vi, beforeEach } from 'vitest'
import { shallowMount } from '@vue/test-utils'

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn()
}))

import { invoke } from '@tauri-apps/api/core'
import SportDokladyAdd from '../src/components/SportDokladyAdd.vue'

async function flushPromises() {
  await Promise.resolve()
  await Promise.resolve()
}

describe('SportDokladyAdd.vue', () => {
  const toast = { add: vi.fn() }

  beforeEach(() => {
    vi.clearAllMocks()
  })

  test('auto-calculates preplatene using only approved existing sums', async () => {
    invoke.mockImplementation(async cmd => {
      if (cmd === 'get_sport_doklady') {
        return [
          { ID: 1, Preplatene: '200', Schvalene: 'Schválené' },
          { ID: 2, Preplatene: '50', Schvalene: 'Čakajúce' }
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
          Dropdown: true,
          InputNumber: true,
          InputText: true,
          Textarea: true
        },
        mocks: { $toast: toast }
      }
    })

    await flushPromises()

    wrapper.vm.form.suma = 1000
    await wrapper.vm.$nextTick()

    // remaining is 75 (275-200)
    expect(wrapper.vm.form.preplatene).toBe(75)

    wrapper.vm.form.schvalene = 'Zamietnuté'
    await wrapper.vm.$nextTick()
    expect(wrapper.vm.form.preplatene).toBe(0)
  })

  test('submit validates suma and calls add_sport_doklad', async () => {
    invoke.mockImplementation(async cmd => {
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
          Dropdown: true,
          InputNumber: true,
          InputText: true,
          Textarea: true
        },
        mocks: { $toast: toast }
      }
    })

    await flushPromises()

    wrapper.vm.form.suma = 0
    await wrapper.vm.submit()
    expect(toast.add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'warn' }))

    vi.clearAllMocks()

    wrapper.vm.form.dietaMeno = 'A'
    wrapper.vm.form.dietaPriezvisko = 'B'
    wrapper.vm.form.suma = 100
    wrapper.vm.form.datum = new Date('2025-02-03T00:00:00Z')
    wrapper.vm.form.rok = 2025
    wrapper.vm.form.clenstvo6m = true
    wrapper.vm.form.trvalyPobytSR = false

    await wrapper.vm.submit()

    expect(invoke).toHaveBeenCalledWith(
      'add_sport_doklad',
      expect.objectContaining({
        zamId: 10,
        suma: 100,
        rok: 2025,
        datum: '2025-02-03',
        clenstvo6m: 1,
        trvalyPobytSr: 0
      })
    )

    expect(wrapper.emitted('switch')?.[0]).toEqual(['SportDoklady', 10])
  })

  test('submit formats null dates properly', async () => {
    invoke.mockImplementation(async cmd => {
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
          Dropdown: true,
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

    expect(invoke).toHaveBeenCalledWith(
      'add_sport_doklad',
      expect.objectContaining({
        datum: '-',
        dietaDatumNarodenia: '',
        obdobieOd: '',
        obdobieDo: ''
      })
    )
  })
})
