import { beforeEach, describe, expect, test, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Tooltip } from 'radix-ui'

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn()
}))

import { invoke } from '@tauri-apps/api/core'
import { AppProvider } from '../src/context/AppContext'
import { ZamestnanciAdd } from '../src/components/ZamestnanciAdd'
import { confirmService, resetConfirm } from '../src/utils/confirm'
import { resetToasts, toastService } from '../src/utils/toast'
import type { ViewName } from '../src/types/models'

const mockedInvoke = vi.mocked(invoke)

function renderAdd(onSwitch = vi.fn<(view: ViewName, data?: unknown) => void>()) {
  return render(
    <AppProvider>
      <Tooltip.Provider>
        <ZamestnanciAdd onSwitch={onSwitch} />
      </Tooltip.Provider>
    </AppProvider>
  )
}

describe('ZamestnanciAdd', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    resetToasts()
    resetConfirm()
  })

  test('validates required fields', () => {
    const toastSpy = vi.spyOn(toastService, 'add')
    renderAdd()

    fireEvent.click(screen.getByRole('button', { name: 'Pridať' }))
    expect(toastSpy).toHaveBeenCalledWith(expect.objectContaining({ severity: 'warn' }))
    expect(mockedInvoke).not.toHaveBeenCalled()
  })

  test('trims inputs, submits add_zamestnanec, and navigates back', async () => {
    mockedInvoke.mockResolvedValueOnce(null)
    const onSwitch = vi.fn<(view: ViewName, data?: unknown) => void>()

    renderAdd(onSwitch)

    fireEvent.change(screen.getByLabelText(/Meno/), { target: { value: '  Ján  ' } })
    fireEvent.change(screen.getByLabelText(/Priezvisko/), { target: { value: ' Novák ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Pridať' }))

    await waitFor(() =>
      expect(mockedInvoke).toHaveBeenCalledWith('add_zamestnanec', {
        meno: 'Ján',
        priezvisko: 'Novák',
        uvazokPercent: 100
      })
    )
    expect(onSwitch).toHaveBeenCalledWith('Zamestnanci')
  })

  test('supports úväzok presets, live annual limit hint, and part-time submission', async () => {
    mockedInvoke.mockResolvedValueOnce(null)
    const onSwitch = vi.fn<(view: ViewName, data?: unknown) => void>()

    renderAdd(onSwitch)
    expect(screen.getByText('Ročný limit (rekreácia aj šport): 275,00 €')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: '50 %' }))
    expect(screen.getByText('Ročný limit (rekreácia aj šport): 137,50 €')).toBeTruthy()

    fireEvent.change(screen.getByLabelText(/Meno/), { target: { value: 'Anna' } })
    fireEvent.change(screen.getByLabelText(/Priezvisko/), { target: { value: 'Polovičná' } })
    fireEvent.click(screen.getByRole('button', { name: 'Pridať' }))

    await waitFor(() =>
      expect(mockedInvoke).toHaveBeenCalledWith('add_zamestnanec', {
        meno: 'Anna',
        priezvisko: 'Polovičná',
        uvazokPercent: 50
      })
    )
    expect(onSwitch).toHaveBeenCalledWith('Zamestnanci')
  })

  test('maps Slovak duplicate error from Rust backend to user-friendly toast', async () => {
    const toastSpy = vi.spyOn(toastService, 'add')
    mockedInvoke.mockRejectedValueOnce('Zamestnanec s týmto menom a priezviskom už existuje.')

    renderAdd()

    fireEvent.change(screen.getByLabelText(/Meno/), { target: { value: 'Ján' } })
    fireEvent.change(screen.getByLabelText(/Priezvisko/), { target: { value: 'Novák' } })
    fireEvent.click(screen.getByRole('button', { name: 'Pridať' }))

    await waitFor(() =>
      expect(toastSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          severity: 'error',
          detail: 'Tento zamestnanec už existuje'
        })
      )
    )
  })

  test('maps archived duplicate error to archive restore hint', async () => {
    const toastSpy = vi.spyOn(toastService, 'add')
    mockedInvoke.mockRejectedValueOnce('Zamestnanec s týmto menom a priezviskom už existuje v archíve.')

    renderAdd()

    fireEvent.change(screen.getByLabelText(/Meno/), { target: { value: 'Ján' } })
    fireEvent.change(screen.getByLabelText(/Priezvisko/), { target: { value: 'Novák' } })
    fireEvent.click(screen.getByRole('button', { name: 'Pridať' }))

    await waitFor(() =>
      expect(toastSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          severity: 'error',
          detail: expect.stringContaining('v archíve')
        })
      )
    )
  })

  test('prompts unsaved-changes confirmation when navigating back with dirty form', () => {
    const confirmSpy = vi.spyOn(confirmService, 'require')
    const onSwitch = vi.fn<(view: ViewName, data?: unknown) => void>()

    renderAdd(onSwitch)
    fireEvent.change(screen.getByLabelText(/Meno/), { target: { value: 'Ján' } })
    fireEvent.click(screen.getByRole('button', { name: 'Späť' }))

    expect(confirmSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        header: 'Neuložené zmeny',
        severity: 'danger'
      })
    )
    expect(onSwitch).not.toHaveBeenCalled()
  })
})
