import { describe, expect, test, vi, beforeEach } from 'vitest'
import { shallowMount } from '@vue/test-utils'

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn()
}))

import { invoke } from '@tauri-apps/api/core'
import DokladyEdit from '../src/components/DokladyEdit.vue'

const mockedInvoke = vi.mocked(invoke)

async function flushPromises(): Promise<void> {
  await Promise.resolve()
  await Promise.resolve()
}

describe('DokladyEdit.vue', () => {
  const toast = { add: vi.fn() }

  beforeEach(() => {
    vi.clearAllMocks()
  })

  test('loads doklad on mount, maps dash date to null, and excludes current doc from cap calculation', async () => {
    mockedInvoke.mockImplementation(async (cmd, args) => {
      if (cmd === 'get_doklad') {
        expect(args).toEqual({ id: 7 })
        return {
          ID: 7,
          Suma: 1000,
          Preplatene: 0,
          Datum: '-',
          Schvalene: 'Schválené',
          Poznamka: 'n',
          Rok: 2025,
          ZAM_ID: 10
        }
      }
      if (cmd === 'get_doklady') {
        return [
          { ID: 7, Preplatene: 100, Schvalene: 'Schválené' },
          { ID: 8, Preplatene: 200, Schvalene: 'Schválené' },
          { ID: 9, Preplatene: 50, Schvalene: 'Čakajúce' }
        ]
      }
      throw new Error(`unexpected invoke ${cmd}`)
    })

    const wrapper = shallowMount(DokladyEdit, {
      props: { compData: { zamId: 10, dokladId: 7 } },
      global: {
        stubs: { ThemeToggle: true, Button: true, DatePicker: true, Select: true, InputNumber: true, Textarea: true },
        mocks: { $toast: toast }
      }
    })

    await flushPromises()
    await wrapper.vm.$nextTick()

    expect(mockedInvoke).toHaveBeenCalledWith('get_doklad', { id: 7 })
    expect(wrapper.vm.form.datum).toBe(null)
    expect(wrapper.vm.form.rok).toBe(2025)
    expect(wrapper.vm.form.preplatene).toBe(75)
  })

  test('parses DD.MM.YYYY and ISO date formats from database', async () => {
    mockedInvoke.mockImplementation(async cmd => {
      if (cmd === 'get_doklad') {
        return {
          ID: 8,
          Suma: 150,
          Preplatene: 82.5,
          Datum: '25.12.2024',
          Schvalene: 'Schválené',
          Poznamka: 'test',
          Rok: 2024,
          ZAM_ID: 11
        }
      }
      if (cmd === 'get_doklady') return []
      throw new Error(`unexpected invoke ${cmd}`)
    })

    const wrapper = shallowMount(DokladyEdit, {
      props: { compData: { zamId: 11, dokladId: 8 } },
      global: {
        stubs: { ThemeToggle: true, Button: true, DatePicker: true, Select: true, InputNumber: true, Textarea: true },
        mocks: { $toast: toast }
      }
    })

    await flushPromises()

    expect(wrapper.vm.form.datum).toBeInstanceOf(Date)
    expect(wrapper.vm.form.datum!.getFullYear()).toBe(2024)
    expect(wrapper.vm.form.datum!.getMonth()).toBe(11)
    expect(wrapper.vm.form.datum!.getDate()).toBe(25)
  })

  test('submit validates and calls update_doklad without client preplatene then navigates back', async () => {
    mockedInvoke.mockImplementation(async cmd => {
      if (cmd === 'get_doklad') {
        return {
          ID: 7,
          Suma: 100,
          Preplatene: 55,
          Datum: '2025-01-02',
          Schvalene: 'Čakajúce',
          Poznamka: 'n',
          Rok: 2025,
          ZAM_ID: 10
        }
      }
      if (cmd === 'get_doklady') return []
      if (cmd === 'update_doklad') return null
      throw new Error(`unexpected invoke ${cmd}`)
    })

    const wrapper = shallowMount(DokladyEdit, {
      props: { compData: { zamId: 10, dokladId: 7 } },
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

    wrapper.vm.form.suma = 200
    wrapper.vm.form.datum = new Date(2025, 0, 15)
    wrapper.vm.form.schvalene = 'Schválené'
    wrapper.vm.form.poznamka = ''
    wrapper.vm.form.rok = 2025

    await wrapper.vm.submit()

    expect(mockedInvoke).toHaveBeenCalledWith('update_doklad', {
      id: 7,
      suma: 200,
      datum: '2025-01-15',
      schvalene: 'Schválené',
      poznamka: '',
      rok: 2025
    })

    expect(wrapper.emitted('switch')![0]).toEqual(['Doklady', 10])
  })
})
