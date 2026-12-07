import { beforeEach, describe, expect, test, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Tooltip } from 'radix-ui'

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn()
}))

import { invoke } from '@tauri-apps/api/core'
import { AppProvider } from '../src/context/AppContext'
import { ZamestnanciEdit } from '../src/components/ZamestnanciEdit'
import { confirmService, resetConfirm } from '../src/utils/confirm'
import { resetToasts, toastService } from '../src/utils/toast'
import type { ViewName } from '../src/types/models'

const mockedInvoke = vi.mocked(invoke)

function renderEdit(compData: number | string = 5, onSwitch = vi.fn<(view: ViewName, data?: unknown) => void>()) {
  return render(
    <AppProvider>
      <Tooltip.Provider>
        <ZamestnanciEdit compData={compData} onSwitch={onSwitch} />
      </Tooltip.Provider>
    </AppProvider>
  )
}

describe('ZamestnanciEdit', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    resetToasts()
    resetConfirm()
  })

  test('loads employee on mount', async () => {
    mockedInvoke.mockResolvedValueOnce({ ID: 5, Meno: 'Ján', Priezvisko: 'Novák', Archivovany: 0, DokladyCount: 0 })

    renderEdit(5)

    await waitFor(() => expect(mockedInvoke).toHaveBeenCalledWith('get_zamestnanec', { id: 5 }))
    expect((screen.getByLabelText(/Meno/) as HTMLInputElement).value).toBe('Ján')
    expect((screen.getByLabelText(/Priezvisko/) as HTMLInputElement).value).toBe('Novák')
  })

  test('trims, validates, and submits edit_zamestnanec', async () => {
    mockedInvoke.mockResolvedValueOnce({ ID: 5, Meno: 'Ján', Priezvisko: 'Novák', Archivovany: 0, DokladyCount: 0 })
    const onSwitch = vi.fn<(view: ViewName, data?: unknown) => void>()

    renderEdit(5, onSwitch)

    await waitFor(() => expect((screen.getByLabelText(/Meno/) as HTMLInputElement).value).toBe('Ján'))

    mockedInvoke.mockResolvedValueOnce(null)
    fireEvent.change(screen.getByLabelText(/Meno/), { target: { value: ' Peter ' } })
    fireEvent.change(screen.getByLabelText(/Priezvisko/), { target: { value: ' Hronec ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Uložiť' }))

    await waitFor(() =>
      expect(mockedInvoke).toHaveBeenCalledWith('edit_zamestnanec', {
        id: 5,
        meno: 'Peter',
        priezvisko: 'Hronec',
        uvazokPercent: 100
      })
    )
    expect(onSwitch).toHaveBeenCalledWith('Zamestnanci')
  })

  test('warns and optionally recalculates current-year vouchers when lowering úväzok', async () => {
    const confirmSpy = vi.spyOn(confirmService, 'require')
    const currentYear = new Date().getFullYear()
    const onSwitch = vi.fn<(view: ViewName, data?: unknown) => void>()

    mockedInvoke.mockImplementation(async (cmd, rawArgs) => {
      const args = (rawArgs ?? {}) as Record<string, unknown>
      if (cmd === 'get_zamestnanec') {
        return {
          ID: 5,
          Meno: 'Ján',
          Priezvisko: 'Novák',
          Archivovany: 0,
          UvazokPercent: 100,
          DokladyCount: 2
        }
      }
      if (cmd === 'edit_zamestnanec') return null
      if (cmd === 'preview_recalculate_year') {
        if (args.kind === 'doklady') {
          return { affectedCount: 1, currentTotal: 275, recalculatedTotal: 137.5 }
        }
        return { affectedCount: 0, currentTotal: 0, recalculatedTotal: 0 }
      }
      if (cmd === 'recalculate_year_vouchers') return 1
      throw new Error(`unexpected invoke ${cmd}`)
    })

    renderEdit(5, onSwitch)
    await waitFor(() => expect((screen.getByLabelText(/Meno/) as HTMLInputElement).value).toBe('Ján'))

    fireEvent.click(screen.getByRole('button', { name: '50 %' }))
    expect(screen.getByText(/Ročný limit \(rekreácia aj šport\): 137,50 €/)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Uložiť' }))

    await waitFor(() =>
      expect(mockedInvoke).toHaveBeenCalledWith('edit_zamestnanec', {
        id: 5,
        meno: 'Ján',
        priezvisko: 'Novák',
        uvazokPercent: 50
      })
    )
    await waitFor(() => expect(confirmSpy).toHaveBeenCalledTimes(1))
    const opts = confirmSpy.mock.calls[0][0]
    expect(opts.severity).toBe('warn')
    expect(opts.message).toContain('zníži už schválené preplatené sumy')
    expect(opts.message).toContain('275,00 € → 137,50 €')
    expect(mockedInvoke).not.toHaveBeenCalledWith('recalculate_year_vouchers', expect.anything())

    await act(async () => {
      await opts.accept?.()
    })

    expect(mockedInvoke).toHaveBeenCalledWith('recalculate_year_vouchers', {
      kind: 'doklady',
      zamId: 5,
      rok: currentYear
    })
    expect(onSwitch).toHaveBeenCalledWith('Zamestnanci')
  })

  test('maps duplicate error on edit to user-friendly toast', async () => {
    const toastSpy = vi.spyOn(toastService, 'add')
    mockedInvoke.mockResolvedValueOnce({ ID: 5, Meno: 'Ján', Priezvisko: 'Novák', Archivovany: 0, DokladyCount: 0 })

    renderEdit(5)

    await waitFor(() => expect((screen.getByLabelText(/Meno/) as HTMLInputElement).value).toBe('Ján'))

    mockedInvoke.mockRejectedValueOnce('Zamestnanec s týmto menom a priezviskom už existuje.')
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

  test('locks form with error panel and retry button when initial load fails', async () => {
    mockedInvoke.mockRejectedValueOnce('Záznam nebol nájdený.')

    renderEdit(5)

    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Uložiť' })).toBeNull()

    mockedInvoke.mockResolvedValueOnce({ ID: 5, Meno: 'Eva', Priezvisko: 'Malá', Archivovany: 0, DokladyCount: 0 })
    fireEvent.click(screen.getByRole('button', { name: 'Skúsiť znova' }))

    await waitFor(() => expect((screen.getByLabelText(/Meno/) as HTMLInputElement).value).toBe('Eva'))
  })
})
