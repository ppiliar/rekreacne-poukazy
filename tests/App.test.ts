import { describe, expect, test, vi, beforeEach } from 'vitest'
import { shallowMount } from '@vue/test-utils'
import App from '../src/App.vue'

describe('App', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    document.documentElement.removeAttribute('data-theme')
    window.localStorage.clear()
  })

  test('mounts with Zamestnanci as initial view and switches views', async () => {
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

    expect(wrapper.vm.currentComponent).toBe('Zamestnanci')

    wrapper.vm.handleSwitch('Doklady', 42)
    expect(wrapper.vm.currentComponent).toBe('Doklady')
    expect(wrapper.vm.componentData).toBe(42)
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

    wrapper.vm.toggleTheme()
    expect(document.documentElement.getAttribute('data-theme')).toBe(null)
    expect(window.localStorage.getItem('theme.mode')).toBe('light')
  })
})
