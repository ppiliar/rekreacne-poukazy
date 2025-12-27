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

  test('loads doklad on mount and maps dash date to empty', async () => {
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
        stubs: { ThemeToggle: true, Button: true, Dropdown: true, InputNumber: true, Textarea: true },
        mocks: { $toast: toast }
      }
    })

    await flushPromises()

    expect(invoke).toHaveBeenCalledWith('get_doklad', { id: 7 })
    expect(wrapper.vm.form.datum).toBe('')
    expect(wrapper.vm.form.rok).toBe(2025)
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
        stubs: { ThemeToggle: true, Button: true, Dropdown: true, InputNumber: true, Textarea: true },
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
    wrapper.vm.form.datum = ''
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
})
