import { beforeEach, describe, expect, test, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { Tooltip } from 'radix-ui'

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn()
}))

vi.mock('@tauri-apps/plugin-dialog', () => ({
  open: vi.fn(),
  save: vi.fn()
}))

import { invoke } from '@tauri-apps/api/core'
import { open, save } from '@tauri-apps/plugin-dialog'
import { AppProvider } from '../src/context/AppContext'
import { Zamestnanci } from '../src/components/Zamestnanci'
import { confirmService, resetConfirm } from '../src/utils/confirm'
import { resetToasts, toastService } from '../src/utils/toast'
import type { ViewName } from '../src/types/models'

const mockedInvoke = vi.mocked(invoke)
const mockedOpen = vi.mocked(open)
const mockedSave = vi.mocked(save)

function renderZamestnanci(onSwitch = vi.fn<(view: ViewName, data?: unknown) => void>()) {
  return render(
    <AppProvider>
      <Tooltip.Provider>
        <Zamestnanci onSwitch={onSwitch} />
      </Tooltip.Provider>
    </AppProvider>
  )
}

describe('Zamestnanci', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    resetToasts()
    resetConfirm()
  })

  test('loads employees on mount and filters safely even with nullish fields', async () => {
    mockedInvoke.mockResolvedValueOnce([
      { ID: 1, Meno: 'Ján', Priezvisko: 'Novák' },
      { ID: 2, Meno: 'Peter', Priezvisko: 'Hronec' },
      { ID: 3, Meno: null, Priezvisko: null }
    ])

    renderZamestnanci()

    await waitFor(() => expect(mockedInvoke).toHaveBeenCalledWith('get_zamestnanci'))
    expect(await screen.findByText('Novák')).toBeTruthy()
    expect(screen.getByText('Hronec')).toBeTruthy()

    const searchInput = screen.getByLabelText('Vyhľadať zamestnanca')
    fireEvent.change(searchInput, { target: { value: 'nov' } })
    expect(screen.getByText('Novák')).toBeTruthy()
    expect(screen.queryByText('Hronec')).toBeNull()

    fireEvent.change(searchInput, { target: { value: 'jan novak' } })
    expect(screen.getByText('Novák')).toBeTruthy()

    fireEvent.change(searchInput, { target: { value: 'novak jan' } })
    expect(screen.getByText('Novák')).toBeTruthy()
  })

  test('navigation calls onSwitch with expected view and payload', async () => {
    mockedInvoke.mockResolvedValueOnce([{ ID: 10, Meno: 'Ján', Priezvisko: 'Novák', Archivovany: 0, DokladyCount: 0 }])
    const onSwitch = vi.fn<(view: ViewName, data?: unknown) => void>()

    renderZamestnanci(onSwitch)
    expect(await screen.findByText('Novák')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Pridať zamestnanca' }))
    fireEvent.click(screen.getByRole('button', { name: 'Reporty' }))
    fireEvent.click(screen.getByRole('button', { name: 'Upraviť zamestnanca' }))
    fireEvent.click(screen.getByRole('button', { name: 'Rekreačné doklady' }))
    fireEvent.click(screen.getByRole('button', { name: 'Športové doklady' }))

    expect(onSwitch).toHaveBeenNthCalledWith(1, 'ZamestnanciAdd')
    expect(onSwitch).toHaveBeenNthCalledWith(2, 'Reports')
    expect(onSwitch).toHaveBeenNthCalledWith(3, 'ZamestnanciEdit', 10)
    expect(onSwitch).toHaveBeenNthCalledWith(4, 'Doklady', 10)
    expect(onSwitch).toHaveBeenNthCalledWith(5, 'SportDoklady', 10)
  })

  test('remove uses confirm and invokes backend on accept', async () => {
    const confirmSpy = vi.spyOn(confirmService, 'require')
    const toastSpy = vi.spyOn(toastService, 'add')
    mockedInvoke.mockResolvedValueOnce([{ ID: 1, Meno: 'Ján', Priezvisko: 'Novák', Archivovany: 0, DokladyCount: 0 }])

    renderZamestnanci()
    expect(await screen.findByText('Novák')).toBeTruthy()

    mockedInvoke.mockResolvedValueOnce(null)
    mockedInvoke.mockResolvedValueOnce([])

    fireEvent.click(screen.getByRole('button', { name: 'Odstrániť zamestnanca' }))
    expect(confirmSpy).toHaveBeenCalled()

    const opts = confirmSpy.mock.calls[0][0]
    expect(opts.acceptClass).toBe('p-button-danger')
    expect(opts.message).toContain('natrvalo odstrániť')
    await opts.accept?.()

    await waitFor(() => expect(mockedInvoke).toHaveBeenCalledWith('remove_zamestnanec', { id: 1 }))
    expect(toastSpy).toHaveBeenCalledWith(expect.objectContaining({ severity: 'success' }))
  })

  test('filters by active, archived, and all and supports archive/restore', async () => {
    const confirmSpy = vi.spyOn(confirmService, 'require')
    mockedInvoke.mockResolvedValueOnce([
      { ID: 1, Meno: 'Ján', Priezvisko: 'Novák', Archivovany: 0, DokladyCount: 1 },
      { ID: 2, Meno: 'Eva', Priezvisko: 'Kováčová', Archivovany: 1, DokladyCount: 2 }
    ])

    renderZamestnanci()

    expect(await screen.findByText('Novák')).toBeTruthy()
    expect(screen.queryByText('Kováčová')).toBeNull()
    expect(screen.getByRole('button', { name: 'Aktívni (1)' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Archivovaní (1)' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Všetci (2)' })).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Archivovaní (1)' }))
    expect(screen.queryByText('Novák')).toBeNull()
    expect(screen.getByText('Kováčová')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Všetci (2)' }))
    expect(screen.getByText('Novák')).toBeTruthy()
    expect(screen.getByText('Kováčová')).toBeTruthy()

    mockedInvoke.mockResolvedValueOnce(null)
    mockedInvoke.mockResolvedValueOnce([
      { ID: 1, Meno: 'Ján', Priezvisko: 'Novák', Archivovany: 1, DokladyCount: 1 },
      { ID: 2, Meno: 'Eva', Priezvisko: 'Kováčová', Archivovany: 1, DokladyCount: 2 }
    ])

    fireEvent.click(screen.getByRole('button', { name: 'Archivovať zamestnanca' }))
    expect(confirmSpy).toHaveBeenCalled()
    const archiveOpts = confirmSpy.mock.calls[0][0]
    expect(archiveOpts.acceptClass).toBe('p-button-danger')
    await archiveOpts.accept?.()
    expect(mockedInvoke).toHaveBeenCalledWith('archive_zamestnanec', { id: 1 })

    mockedInvoke.mockResolvedValueOnce(null)
    mockedInvoke.mockResolvedValueOnce([
      { ID: 1, Meno: 'Ján', Priezvisko: 'Novák', Archivovany: 1, DokladyCount: 1 },
      { ID: 2, Meno: 'Eva', Priezvisko: 'Kováčová', Archivovany: 0, DokladyCount: 2 }
    ])
    const novakRow = (await screen.findByText('Novák')).closest('tr')!
    const restoreBtn = within(novakRow).getByRole('button', { name: 'Obnoviť zamestnanca' })
    fireEvent.click(restoreBtn)
    await waitFor(() => expect(mockedInvoke).toHaveBeenCalledWith('restore_zamestnanec', { id: 1 }))
  })

  test('exportBackup saves via dialog and handles cancellation', async () => {
    const toastSpy = vi.spyOn(toastService, 'add')
    mockedInvoke.mockResolvedValueOnce([])

    renderZamestnanci()
    await waitFor(() => expect(mockedInvoke).toHaveBeenCalledWith('get_zamestnanci'))

    const backupTrigger = screen.getByRole('button', { name: 'Záloha' })
    fireEvent.keyDown(backupTrigger, { key: 'Enter' })
    mockedSave.mockResolvedValueOnce(null)
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Exportovať zálohu' }))
    await waitFor(() => expect(mockedSave).toHaveBeenCalledTimes(1))
    expect(mockedInvoke).not.toHaveBeenCalledWith('export_backup', expect.anything())

    fireEvent.keyDown(backupTrigger, { key: 'Enter' })
    mockedSave.mockResolvedValueOnce('C:\\backups\\rekredb-zaloha.db')
    mockedInvoke.mockResolvedValueOnce(null)
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Exportovať zálohu' }))

    await waitFor(() =>
      expect(mockedInvoke).toHaveBeenCalledWith('export_backup', {
        destPath: 'C:\\backups\\rekredb-zaloha.db'
      })
    )
    expect(mockedSave).toHaveBeenCalledWith(
      expect.objectContaining({
        filters: [{ name: 'SQLite databáza', extensions: ['db'] }]
      })
    )
    expect(toastSpy).toHaveBeenCalledWith(expect.objectContaining({ severity: 'success' }))
  })

  test('restoreBackup opens file, confirms, restores, and reloads employees', async () => {
    const confirmSpy = vi.spyOn(confirmService, 'require')
    const toastSpy = vi.spyOn(toastService, 'add')
    mockedInvoke.mockResolvedValueOnce([{ ID: 1, Meno: 'Ján', Priezvisko: 'Novák' }])

    renderZamestnanci()
    expect(await screen.findByText('Novák')).toBeTruthy()

    const backupTrigger = screen.getByRole('button', { name: 'Záloha' })
    fireEvent.keyDown(backupTrigger, { key: 'Enter' })
    mockedOpen.mockResolvedValueOnce(null)
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Obnoviť zo zálohy' }))
    await waitFor(() => expect(mockedOpen).toHaveBeenCalledTimes(1))
    expect(confirmSpy).not.toHaveBeenCalled()

    fireEvent.keyDown(backupTrigger, { key: 'Enter' })
    mockedOpen.mockResolvedValueOnce('C:\\backups\\rekredb-auto.db')
    mockedInvoke.mockResolvedValueOnce(null)
    mockedInvoke.mockResolvedValueOnce([{ ID: 1, Meno: 'Ján', Priezvisko: 'Novák' }])
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Obnoviť zo zálohy' }))

    await waitFor(() => expect(confirmSpy).toHaveBeenCalled())
    const opts = confirmSpy.mock.calls[0][0]
    await opts.accept?.()

    await waitFor(() =>
      expect(mockedInvoke).toHaveBeenCalledWith('restore_backup', {
        sourcePath: 'C:\\backups\\rekredb-auto.db'
      })
    )
    expect(toastSpy).toHaveBeenCalledWith(expect.objectContaining({ severity: 'success' }))
  })
})
