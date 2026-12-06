import { beforeEach, describe, expect, test, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Tooltip } from 'radix-ui'

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn()
}))

import { invoke } from '@tauri-apps/api/core'
import { ZamestnanciAdd } from '../src/components/ZamestnanciAdd'
import { resetToasts, toastService } from '../src/utils/toast'
import type { ViewName } from '../src/types/models'

const mockedInvoke = vi.mocked(invoke)

function renderAdd(onSwitch = vi.fn<(view: ViewName, data?: unknown) => void>()) {
  return render(
    <Tooltip.Provider>
      <ZamestnanciAdd onSwitch={onSwitch} />
    </Tooltip.Provider>
  )
}

describe('ZamestnanciAdd', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    resetToasts()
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
      expect(mockedInvoke).toHaveBeenCalledWith('add_zamestnanec', { meno: 'Ján', priezvisko: 'Novák' })
    )
    expect(onSwitch).toHaveBeenCalledWith('Zamestnanci')
  })

  test('maps duplicate error from Rust backend to user-friendly toast', async () => {
    const toastSpy = vi.spyOn(toastService, 'add')
    mockedInvoke.mockRejectedValueOnce('Employee already exists')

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
    mockedInvoke.mockRejectedValueOnce('Employee already exists in archive')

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
})
