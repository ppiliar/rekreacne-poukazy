import { describe, expect, test, vi, beforeEach } from 'vitest'
import { shallowMount } from '@vue/test-utils'

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn()
}))

import { invoke } from '@tauri-apps/api/core'
import ZamestnanciEdit from '../src/components/ZamestnanciEdit.vue'

async function flushPromises() {
  await Promise.resolve()
  await Promise.resolve()
}

describe('ZamestnanciEdit.vue', () => {
  const toast = { add: vi.fn() }

  beforeEach(() => {
    vi.clearAllMocks()
  })

  test('loads employee on mount', async () => {
    invoke.mockResolvedValueOnce({ ID: 5, Meno: 'Ján', Priezvisko: 'Novák' })

    const wrapper = shallowMount(ZamestnanciEdit, {
      props: { compData: 5 },
      global: {
        stubs: { ThemeToggle: true, Button: true, InputText: true },
        mocks: { $toast: toast }
      }
    })

    await flushPromises()

    expect(invoke).toHaveBeenCalledWith('get_zamestnanec', { id: 5 })
    expect(wrapper.vm.form.meno).toBe('Ján')
    expect(wrapper.vm.form.priezvisko).toBe('Novák')
  })

  test('validates and submits edit_zamestnanec', async () => {
    invoke.mockResolvedValueOnce({ ID: 5, Meno: 'Ján', Priezvisko: 'Novák' })

    const wrapper = shallowMount(ZamestnanciEdit, {
      props: { compData: 5 },
      global: {
        stubs: { ThemeToggle: true, Button: true, InputText: true },
        mocks: { $toast: toast }
      }
    })

    await flushPromises()

    invoke.mockResolvedValueOnce(null) // edit
    wrapper.vm.form.meno = 'Peter'
    wrapper.vm.form.priezvisko = 'Hronec'

    await wrapper.vm.submit()

    expect(invoke).toHaveBeenCalledWith('edit_zamestnanec', { id: 5, meno: 'Peter', priezvisko: 'Hronec' })
    expect(wrapper.emitted('switch')[0]).toEqual(['Zamestnanci'])
  })
})
