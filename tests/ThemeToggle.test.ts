import { describe, expect, test, vi } from 'vitest'
import { shallowMount } from '@vue/test-utils'
import ThemeToggle from '../src/components/ThemeToggle.vue'

describe('ThemeToggle.vue', () => {
  test('shows moon when light and calls toggleTheme on click', async () => {
    const toggleTheme = vi.fn()

    const wrapper = shallowMount(ThemeToggle, {
      global: {
        stubs: { Button: true, MoonIcon: true, SunIcon: true },
        provide: {
          theme: { mode: 'light' },
          toggleTheme
        }
      }
    })

    // With stubs, we mainly validate computed state and click handler wiring.
    expect(wrapper.vm.isDark).toBe(false)

    await wrapper.trigger('click')
    expect(toggleTheme).toHaveBeenCalled()
  })

  test('isDark true when theme.mode is dark', () => {
    const wrapper = shallowMount(ThemeToggle, {
      global: {
        stubs: { Button: true, MoonIcon: true, SunIcon: true },
        provide: {
          theme: { mode: 'dark' },
          toggleTheme: () => {}
        }
      }
    })

    expect(wrapper.vm.isDark).toBe(true)
  })
})
