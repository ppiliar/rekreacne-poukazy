import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { Tooltip } from 'radix-ui'
import { AppProvider } from '../src/context/AppContext'
import { ThemeToggle } from '../src/components/ThemeToggle'

describe('ThemeToggle', () => {
  const originalMatchMedia = window.matchMedia

  beforeEach(() => {
    document.documentElement.removeAttribute('data-theme')
    window.localStorage.clear()
  })

  afterEach(() => {
    window.matchMedia = originalMatchMedia
  })

  test('toggles light and dark theme, updates accessible label, and persists explicit override', () => {
    render(
      <AppProvider>
        <Tooltip.Provider>
          <ThemeToggle />
        </Tooltip.Provider>
      </AppProvider>
    )

    // No explicit choice yet -> localStorage remains unset
    expect(window.localStorage.getItem('theme.mode')).toBeNull()

    const btn = screen.getByRole('button', { name: 'Prepnúť na tmavý režim' })
    fireEvent.click(btn)

    expect(document.documentElement.getAttribute('data-theme')).toBe('dark')
    expect(window.localStorage.getItem('theme.mode')).toBe('dark')
    expect(screen.getByRole('button', { name: 'Prepnúť na svetlý režim' })).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Prepnúť na svetlý režim' }))
    expect(document.documentElement.getAttribute('data-theme')).toBeNull()
    expect(window.localStorage.getItem('theme.mode')).toBe('light')
    expect(screen.getByRole('button', { name: 'Prepnúť na tmavý režim' })).toBeTruthy()
  })

  test('follows live OS matchMedia changes until user explicitly toggles theme', () => {
    let changeListener: ((event: MediaQueryListEvent) => void) | null = null
    window.matchMedia = vi.fn().mockImplementation(
      (query: string): MediaQueryList => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: (_type: string, cb: EventListenerOrEventListenerObject) => {
          changeListener = cb as (event: MediaQueryListEvent) => void
        },
        removeEventListener: () => {
          changeListener = null
        },
        dispatchEvent: () => false
      })
    )

    render(
      <AppProvider>
        <Tooltip.Provider>
          <ThemeToggle />
        </Tooltip.Provider>
      </AppProvider>
    )

    expect(document.documentElement.getAttribute('data-theme')).toBeNull()

    act(() => {
      changeListener?.({ matches: true } as MediaQueryListEvent)
    })
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark')
    expect(window.localStorage.getItem('theme.mode')).toBeNull()

    // Explicit click locks user override to light
    fireEvent.click(screen.getByRole('button', { name: 'Prepnúť na svetlý režim' }))
    expect(window.localStorage.getItem('theme.mode')).toBe('light')

    // Subsequent OS change is ignored
    act(() => {
      changeListener?.({ matches: true } as MediaQueryListEvent)
    })
    expect(document.documentElement.getAttribute('data-theme')).toBeNull()
  })
})
