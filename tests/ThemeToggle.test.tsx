import { beforeEach, describe, expect, test } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { Tooltip } from 'radix-ui'
import { AppProvider } from '../src/context/AppContext'
import { ThemeToggle } from '../src/components/ThemeToggle'

describe('ThemeToggle', () => {
  beforeEach(() => {
    document.documentElement.removeAttribute('data-theme')
    window.localStorage.clear()
  })

  test('toggles light and dark theme and updates accessible label', () => {
    render(
      <AppProvider>
        <Tooltip.Provider>
          <ThemeToggle />
        </Tooltip.Provider>
      </AppProvider>
    )

    const btn = screen.getByRole('button', { name: 'Prepnúť na tmavý režim' })
    fireEvent.click(btn)

    expect(document.documentElement.getAttribute('data-theme')).toBe('dark')
    expect(screen.getByRole('button', { name: 'Prepnúť na svetlý režim' })).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Prepnúť na svetlý režim' }))
    expect(document.documentElement.getAttribute('data-theme')).toBeNull()
    expect(screen.getByRole('button', { name: 'Prepnúť na tmavý režim' })).toBeTruthy()
  })
})
