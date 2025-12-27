import { describe, expect, test, vi, beforeEach } from 'vitest'
import { shallowMount } from '@vue/test-utils'

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn()
}))

import { invoke } from '@tauri-apps/api/core'
import DokladyEdit from '../src/components/DokladyEdit.vue'

async function flushPromises() {
  await Promise.resolve()
  await Promise.resolve()
}

describe('DokladyEdit.vue', () => {
  const toast = { add: vi.fn() }

  beforeEach(() => {
    vi.clearAllMocks()
  })

  test('loads doklad on mount and maps dash date to null', async () => {
    invoke.mockResolvedValueOnce({
      ID: 7,
      Suma: 100,
      Preplatene: 55,
      Datum: '-',
      Schvalene: 'Čakajúce',
      Poznamka: 'n',
      Rok: 2025,
      ZAM_ID: 10
    })

    const wrapper = shallowMount(DokladyEdit, {
      props: { compData: { zamId: 10, dokladId: 7 } },
      global: {
        stubs: { ThemeToggle: true, Button: true, DatePicker: true, Dropdown: true, InputNumber: true, Textarea: true },
        mocks: { $toast: toast }
      }
    })

    await flushPromises()

    expect(invoke).toHaveBeenCalledWith('get_doklad', { id: 7 })
    expect(wrapper.vm.form.datum).toBe(null)
    expect(wrapper.vm.form.rok).toBe(2025)
  })

  test('parses DD.MM.YYYY date format from database', async () => {
    invoke.mockResolvedValueOnce({
      ID: 8,
      Suma: 150,
      Preplatene: 82.5,
      Datum: '25.12.2024',
      Schvalene: 'Schválené',
      Poznamka: 'test',
      Rok: 2024,
      ZAM_ID: 11
    })

    const wrapper = shallowMount(DokladyEdit, {
      props: { compData: { zamId: 11, dokladId: 8 } },
      global: {
        stubs: { ThemeToggle: true, Button: true, DatePicker: true, Dropdown: true, InputNumber: true, Textarea: true },
        mocks: { $toast: toast }
      }
    })

    await flushPromises()

    expect(wrapper.vm.form.datum).toBeInstanceOf(Date)
    expect(wrapper.vm.form.datum.getFullYear()).toBe(2024)
    expect(wrapper.vm.form.datum.getMonth()).toBe(11) // December
    expect(wrapper.vm.form.datum.getDate()).toBe(25)
  })

  test('parses ISO date format from database', async () => {
    invoke.mockResolvedValueOnce({
      ID: 9,
      Suma: 200,
      Preplatene: 110,
      Datum: '2024-12-25',
      Schvalene: 'Schválené',
      Poznamka: 'ISO test',
      Rok: 2024,
      ZAM_ID: 12
    })

    const wrapper = shallowMount(DokladyEdit, {
      props: { compData: { zamId: 12, dokladId: 9 } },
      global: {
        stubs: { ThemeToggle: true, Button: true, DatePicker: true, Dropdown: true, InputNumber: true, Textarea: true },
        mocks: { $toast: toast }
      }
    })

    await flushPromises()

    expect(wrapper.vm.form.datum).toBeInstanceOf(Date)
    expect(wrapper.vm.form.datum.getFullYear()).toBe(2024)
    expect(wrapper.vm.form.datum.getMonth()).toBe(11)
    expect(wrapper.vm.form.datum.getDate()).toBe(25)
  })

  test('submit validates and calls update_doklad then navigates back', async () => {
    invoke.mockResolvedValueOnce({
      ID: 7,
      Suma: 100,
      Preplatene: 55,
      Datum: '2025-01-02',
      Schvalene: 'Čakajúce',
      Poznamka: 'n',
      Rok: 2025,
      ZAM_ID: 10
    })

    const wrapper = shallowMount(DokladyEdit, {
      props: { compData: { zamId: 10, dokladId: 7 } },
      global: {
        stubs: { ThemeToggle: true, Button: true, DatePicker: true, Dropdown: true, InputNumber: true, Textarea: true },
        mocks: { $toast: toast }
      }
    })

    await flushPromises()

    // invalid
    wrapper.vm.form.suma = 0
    await wrapper.vm.submit()
    expect(toast.add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'warn' }))

    vi.clearAllMocks()
    invoke.mockResolvedValueOnce(null)

    wrapper.vm.form.suma = 200
    wrapper.vm.form.preplatene = 110
    wrapper.vm.form.datum = null
    wrapper.vm.form.schvalene = 'Schválené'
    wrapper.vm.form.poznamka = ''
    wrapper.vm.form.rok = 2025

    await wrapper.vm.submit()

    expect(invoke).toHaveBeenCalledWith('update_doklad', {
      id: 7,
      suma: 200,
      preplatene: 110,
      datum: '-',
      schvalene: 'Schválené',
      poznamka: '',
      rok: 2025
    })

    expect(wrapper.emitted('switch')[0]).toEqual(['Doklady', 10])
  })

  test('submit formats Date object to ISO string for database', async () => {
    invoke.mockResolvedValueOnce({
      ID: 10,
      Suma: 100,
      Preplatene: 55,
      Datum: '-',
      Schvalene: 'Čakajúce',
      Poznamka: '',
      Rok: 2025,
      ZAM_ID: 13
    })

    const wrapper = shallowMount(DokladyEdit, {
      props: { compData: { zamId: 13, dokladId: 10 } },
      global: {
        stubs: { ThemeToggle: true, Button: true, DatePicker: true, Dropdown: true, InputNumber: true, Textarea: true },
        mocks: { $toast: toast }
      }
    })

    await flushPromises()

    invoke.mockResolvedValueOnce(null)

    wrapper.vm.form.datum = new Date(2025, 0, 15) // Jan 15, 2025
    await wrapper.vm.submit()

    expect(invoke).toHaveBeenCalledWith('update_doklad', {
      id: 10,
      suma: 100,
      preplatene: 55,
      datum: '2025-01-15',
      schvalene: 'Čakajúce',
      poznamka: '',
      rok: 2025
    })
  })
})
