import { beforeEach, describe, expect, test, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn().mockResolvedValue([])
}))

import App, { AppErrorBoundary, setAppErrorReporter } from '../src/App'
import { AppProvider, useAppContext } from '../src/context/AppContext'

describe('App', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    setAppErrorReporter(null)
    document.documentElement.removeAttribute('data-theme')
    window.localStorage.clear()
  })

  test('mounts with Zamestnanci as initial view and switches views', async () => {
    render(<App />)

    expect(await screen.findByRole('heading', { name: 'Zamestnanci' })).toBeTruthy()
    // First-boot theme initialization must not freeze OS theme into localStorage
    expect(window.localStorage.getItem('theme.mode')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Pridať zamestnanca' }))
    expect(await screen.findByRole('heading', { name: 'Pridať zamestnanca' })).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Späť' }))
    expect(await screen.findByRole('heading', { name: 'Zamestnanci' })).toBeTruthy()
  })

  test('Alt+Left navigates back to parent view when no overlay is open', async () => {
    render(<App />)

    expect(await screen.findByRole('heading', { name: 'Zamestnanci' })).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Pridať zamestnanca' }))
    expect(await screen.findByRole('heading', { name: 'Pridať zamestnanca' })).toBeTruthy()

    fireEvent.keyDown(window, { key: 'ArrowLeft', altKey: true })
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

  test('AppErrorBoundary catches render errors, logs via reporter, and allows recovery', () => {
    const reporter = vi.fn()
    setAppErrorReporter(reporter)
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const onResetHome = vi.fn()

    function BrokenChild(): never {
      throw new Error('Test render boom')
    }

    render(
      <AppErrorBoundary onResetHome={onResetHome}>
        <BrokenChild />
      </AppErrorBoundary>
    )

    expect(screen.getByRole('alert')).toBeTruthy()
    expect(screen.getByText('Nastala neočakávaná chyba')).toBeTruthy()
    expect(screen.getByText('Test render boom')).toBeTruthy()
    expect(reporter).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByRole('button', { name: 'Späť na zamestnancov' }))
    expect(onResetHome).toHaveBeenCalledTimes(1)

    consoleSpy.mockRestore()
  })

  test('useAppContext throws outside AppProvider and resetSessionState clears session state', () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    function OutsideConsumer() {
      useAppContext()
      return null
    }
    expect(() => render(<OutsideConsumer />)).toThrow(/AppProvider/)
    consoleSpy.mockRestore()

    let ctxRef!: ReturnType<typeof useAppContext>
    function InsideConsumer() {
      ctxRef = useAppContext()
      return <div>{ctxRef.reportsFilter.docType}</div>
    }

    render(
      <AppProvider>
        <InsideConsumer />
      </AppProvider>
    )

    act(() => {
      ctxRef.setCurrentEmployee({
        ID: 1,
        Meno: 'Ján',
        Priezvisko: 'Novák',
        Archivovany: 0,
        DokladyCount: 0
      })
      ctxRef.setSelectedRok('doklady:1', 2024)
      ctxRef.setReportsFilter({ docType: 'sport', periodType: 'month', rok: 2024, mesiac: 3 })
    })

    expect(ctxRef.getUiState().currentEmployee?.ID).toBe(1)
    expect(ctxRef.getUiState().selectedRokByScope['doklady:1']).toBe(2024)
    expect(ctxRef.reportsFilter.docType).toBe('sport')

    act(() => {
      ctxRef.resetSessionState()
    })

    expect(ctxRef.getUiState().currentEmployee).toBeNull()
    expect(ctxRef.getUiState().selectedRokByScope).toEqual({})
    expect(ctxRef.reportsFilter.docType).toBe('doklady')
    expect(ctxRef.reportsFilter.periodType).toBe('year')
    expect(ctxRef.reportsFilter.rok).toBeNull()
  })
})
