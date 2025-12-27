import { describe, expect, test, vi, beforeEach } from 'vitest'
import { shallowMount } from '@vue/test-utils'

// Mock Tauri invoke used by App.vue
vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn(() => Promise.resolve())
}))

import { invoke } from '@tauri-apps/api/core'
import App from '../src/App.vue'

describe('App', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    document.documentElement.removeAttribute('data-theme')
    window.localStorage.clear()
  })

  test('calls init_db on mount', async () => {
    shallowMount(App, {
      global: {
        stubs: {
          Toast: true,
          ConfirmDialog: true
        },
        mocks: {
          $toast: { add: vi.fn() }
        }
      }
    })

    // Wait microtasks
    await Promise.resolve()

    expect(invoke).toHaveBeenCalledWith('init_db')
  })

  test('setTheme toggles html attribute and persists mode', async () => {
    const wrapper = shallowMount(App, {
      global: {
        stubs: {
          Toast: true,
          ConfirmDialog: true
        },
        mocks: {
          $toast: { add: vi.fn() }
        }
      }
    })

    wrapper.vm.setTheme('dark')
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark')
    expect(window.localStorage.getItem('theme.mode')).toBe('dark')

    wrapper.vm.setTheme('light')
    expect(document.documentElement.getAttribute('data-theme')).toBe(null)
    expect(window.localStorage.getItem('theme.mode')).toBe('light')
  })
})
