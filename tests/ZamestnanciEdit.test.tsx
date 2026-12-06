import { beforeEach, describe, expect, test, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Tooltip } from 'radix-ui'

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn()
}))

import { invoke } from '@tauri-apps/api/core'
import { ZamestnanciEdit } from '../src/components/ZamestnanciEdit'
import { resetToasts, toastService } from '../src/utils/toast'
import type { ViewName } from '../src/types/models'

const mockedInvoke = vi.mocked(invoke)

function renderEdit(compData: number | string = 5, onSwitch = vi.fn<(view: ViewName, data?: unknown) => void>()) {
  return render(
    <Tooltip.Provider>
      <ZamestnanciEdit compData={compData} onSwitch={onSwitch} />
    </Tooltip.Provider>
  )
}

describe('ZamestnanciEdit', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    resetToasts()
  })

  test('loads employee on mount', async () => {
    mockedInvoke.mockResolvedValueOnce({ ID: 5, Meno: 'Ján', Priezvisko: 'Novák' })

    renderEdit(5)

    await waitFor(() => expect(mockedInvoke).toHaveBeenCalledWith('get_zamestnanec', { id: 5 }))
    expect((screen.getByLabelText(/Meno/) as HTMLInputElement).value).toBe('Ján')
    expect((screen.getByLabelText(/Priezvisko/) as HTMLInputElement).value).toBe('Novák')
  })

  test('trims, validates, and submits edit_zamestnanec', async () => {
    mockedInvoke.mockResolvedValueOnce({ ID: 5, Meno: 'Ján', Priezvisko: 'Novák' })
    const onSwitch = vi.fn<(view: ViewName, data?: unknown) => void>()

    renderEdit(5, onSwitch)

    await waitFor(() => expect((screen.getByLabelText(/Meno/) as HTMLInputElement).value).toBe('Ján'))

    mockedInvoke.mockResolvedValueOnce(null)
    fireEvent.change(screen.getByLabelText(/Meno/), { target: { value: ' Peter ' } })
    fireEvent.change(screen.getByLabelText(/Priezvisko/), { target: { value: ' Hronec ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Uložiť' }))

    await waitFor(() =>
      expect(mockedInvoke).toHaveBeenCalledWith('edit_zamestnanec', { id: 5, meno: 'Peter', priezvisko: 'Hronec' })
    )
    expect(onSwitch).toHaveBeenCalledWith('Zamestnanci')
  })

  test('maps duplicate error on edit to user-friendly toast', async () => {
    const toastSpy = vi.spyOn(toastService, 'add')
    mockedInvoke.mockResolvedValueOnce({ ID: 5, Meno: 'Ján', Priezvisko: 'Novák' })

    renderEdit(5)

    await waitFor(() => expect((screen.getByLabelText(/Meno/) as HTMLInputElement).value).toBe('Ján'))

    mockedInvoke.mockRejectedValueOnce('Employee already exists')
    fireEvent.click(screen.getByRole('button', { name: 'Uložiť' }))

    await waitFor(() =>
      expect(toastSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          severity: 'error',
          detail: 'Tento zamestnanec už existuje'
        })
      )
    )
  })
})
