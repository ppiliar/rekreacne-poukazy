import { describe, expect, test, vi, beforeEach } from 'vitest'
import { shallowMount } from '@vue/test-utils'

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn()
}))

import { invoke } from '@tauri-apps/api/core'
import ZamestnanciAdd from '../src/components/ZamestnanciAdd.vue'

async function flushPromises() {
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
    expect(invoke).not.toHaveBeenCalled()
  })

  test('submits add_zamestnanec and navigates back', async () => {
    invoke.mockResolvedValueOnce(null)

    const wrapper = shallowMount(ZamestnanciAdd, {
      global: {
        stubs: { ThemeToggle: true, Button: true, InputText: true },
        mocks: { $toast: toast }
      }
    })

    wrapper.vm.form.meno = 'Ján'
    wrapper.vm.form.priezvisko = 'Novák'

    await wrapper.vm.submit()
    await flushPromises()

    expect(invoke).toHaveBeenCalledWith('add_zamestnanec', { meno: 'Ján', priezvisko: 'Novák' })
    expect(wrapper.emitted('switch')[0]).toEqual(['Zamestnanci'])
  })

  test('maps duplicate error to user-friendly toast', async () => {
    invoke.mockRejectedValueOnce('QueryReturned')

    const wrapper = shallowMount(ZamestnanciAdd, {
      global: {
        stubs: { ThemeToggle: true, Button: true, InputText: true },
        mocks: { $toast: toast }
      }
    })

    wrapper.vm.form.meno = 'Ján'
    wrapper.vm.form.priezvisko = 'Novák'

    await wrapper.vm.submit()

    expect(toast.add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error' }))
  })
})
