import { describe, expect, test, vi, beforeEach } from 'vitest'
import { shallowMount } from '@vue/test-utils'

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn()
}))

import { invoke } from '@tauri-apps/api/core'
import ZamestnanciEdit from '../src/components/ZamestnanciEdit.vue'

const mockedInvoke = vi.mocked(invoke)

async function flushPromises(): Promise<void> {
  await Promise.resolve()
  await Promise.resolve()
}

describe('ZamestnanciEdit.vue', () => {
  const toast = { add: vi.fn() }

  beforeEach(() => {
    vi.clearAllMocks()
  })

  test('loads employee on mount', async () => {
    mockedInvoke.mockResolvedValueOnce({ ID: 5, Meno: 'Ján', Priezvisko: 'Novák' })

    const wrapper = shallowMount(ZamestnanciEdit, {
      props: { compData: 5 },
      global: {
        stubs: { ThemeToggle: true, Button: true, InputText: true },
        mocks: { $toast: toast }
      }
    })

    await flushPromises()

    expect(mockedInvoke).toHaveBeenCalledWith('get_zamestnanec', { id: 5 })
    expect(wrapper.vm.form.meno).toBe('Ján')
    expect(wrapper.vm.form.priezvisko).toBe('Novák')
  })

  test('trims, validates, and submits edit_zamestnanec', async () => {
    mockedInvoke.mockResolvedValueOnce({ ID: 5, Meno: 'Ján', Priezvisko: 'Novák' })

    const wrapper = shallowMount(ZamestnanciEdit, {
      props: { compData: 5 },
      global: {
        stubs: { ThemeToggle: true, Button: true, InputText: true },
        mocks: { $toast: toast }
      }
    })

    await flushPromises()

    mockedInvoke.mockResolvedValueOnce(null)
    wrapper.vm.form.meno = ' Peter '
    wrapper.vm.form.priezvisko = ' Hronec '

    await wrapper.vm.submit()

    expect(mockedInvoke).toHaveBeenCalledWith('edit_zamestnanec', { id: 5, meno: 'Peter', priezvisko: 'Hronec' })
    expect(wrapper.emitted('switch')![0]).toEqual(['Zamestnanci'])
  })

  test('maps duplicate error on edit to user-friendly toast', async () => {
    mockedInvoke.mockResolvedValueOnce({ ID: 5, Meno: 'Ján', Priezvisko: 'Novák' })

    const wrapper = shallowMount(ZamestnanciEdit, {
      props: { compData: 5 },
      global: {
        stubs: { ThemeToggle: true, Button: true, InputText: true },
        mocks: { $toast: toast }
      }
    })

    await flushPromises()

    mockedInvoke.mockRejectedValueOnce('Employee already exists')
    await wrapper.vm.submit()

    expect(toast.add).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: 'error',
        detail: 'Tento zamestnanec už existuje'
      })
    )
  })
})
