import { describe, expect, test, vi, beforeEach } from 'vitest'
import { shallowMount } from '@vue/test-utils'

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn()
}))

import { invoke } from '@tauri-apps/api/core'
import ZamestnanciAdd from '../src/components/ZamestnanciAdd.vue'

const mockedInvoke = vi.mocked(invoke)

async function flushPromises(): Promise<void> {
  await Promise.resolve()
  await Promise.resolve()
}

describe('ZamestnanciAdd.vue', () => {
  const toast = { add: vi.fn() }

  beforeEach(() => {
    vi.clearAllMocks()
  })

  test('validates required fields', async () => {
    const wrapper = shallowMount(ZamestnanciAdd, {
      global: {
        stubs: { ThemeToggle: true, Button: true, InputText: true },
        mocks: { $toast: toast }
      }
    })

    await wrapper.vm.submit()
    expect(toast.add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'warn' }))
    expect(mockedInvoke).not.toHaveBeenCalled()
  })

  test('trims inputs, submits add_zamestnanec, and navigates back', async () => {
    mockedInvoke.mockResolvedValueOnce(null)

    const wrapper = shallowMount(ZamestnanciAdd, {
      global: {
        stubs: { ThemeToggle: true, Button: true, InputText: true },
        mocks: { $toast: toast }
      }
    })

    wrapper.vm.form.meno = '  Ján  '
    wrapper.vm.form.priezvisko = ' Novák '

    await wrapper.vm.submit()
    await flushPromises()

    expect(mockedInvoke).toHaveBeenCalledWith('add_zamestnanec', { meno: 'Ján', priezvisko: 'Novák' })
    expect(wrapper.emitted('switch')![0]).toEqual(['Zamestnanci'])
    expect(wrapper.vm.submitting).toBe(false)
  })

  test('maps duplicate error from Rust backend to user-friendly toast', async () => {
    mockedInvoke.mockRejectedValueOnce('Employee already exists')

    const wrapper = shallowMount(ZamestnanciAdd, {
      global: {
        stubs: { ThemeToggle: true, Button: true, InputText: true },
        mocks: { $toast: toast }
      }
    })

    wrapper.vm.form.meno = 'Ján'
    wrapper.vm.form.priezvisko = 'Novák'

    await wrapper.vm.submit()

    expect(toast.add).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: 'error',
        detail: 'Tento zamestnanec už existuje'
      })
    )
  })
})
