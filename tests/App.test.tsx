import { beforeEach, describe, expect, test, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn().mockResolvedValue([])
}))

vi.mock('@tauri-apps/plugin-dialog', () => ({
  open: vi.fn(),
  save: vi.fn()
}))

import App from '../src/App'

describe('App', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    document.documentElement.removeAttribute('data-theme')
    window.localStorage.clear()
  })

  test('mounts with Zamestnanci as initial view and switches views', async () => {
    render(<App />)

    expect(await screen.findByRole('heading', { name: 'Zamestnanci' })).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Pridať zamestnanca' }))
    expect(await screen.findByRole('heading', { name: 'Pridať zamestnanca' })).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Späť' }))
    expect(await screen.findByRole('heading', { name: 'Zamestnanci' })).toBeTruthy()
  })

  test('theme toggle updates html data-theme attribute and persists mode', async () => {
    render(<App />)

    await waitFor(() => expect(screen.getByRole('button', { name: /režim/i })).toBeTruthy())
    const toggleBtn = screen.getByRole('button', { name: /režim/i })

    fireEvent.click(toggleBtn)
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark')
    expect(window.localStorage.getItem('theme.mode')).toBe('dark')

    fireEvent.click(screen.getByRole('button', { name: /režim/i }))
    expect(document.documentElement.getAttribute('data-theme')).toBeNull()
    expect(window.localStorage.getItem('theme.mode')).toBe('light')
  })
})
