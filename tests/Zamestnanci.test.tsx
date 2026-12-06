import { beforeEach, describe, expect, test, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { Tooltip } from 'radix-ui'

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn()
}))

import { invoke } from '@tauri-apps/api/core'
import { AppProvider } from '../src/context/AppContext'
import { Zamestnanci } from '../src/components/Zamestnanci'
import { confirmService, resetConfirm } from '../src/utils/confirm'
import { resetToasts, toastService } from '../src/utils/toast'
import type { ViewName } from '../src/types/models'

const mockedInvoke = vi.mocked(invoke)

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

  test('loads employees on mount, renders allowance/pending meta, and filters safely', async () => {
    mockedInvoke.mockResolvedValueOnce([
      {
        ID: 1,
        Meno: 'Ján',
        Priezvisko: 'Novák',
        Archivovany: 0,
        DokladyCount: 3,
        RekrePreplateneRok: 110,
        SportPreplateneRok: 55,
        CakajuceCount: 2
      },
      {
        ID: 2,
        Meno: 'Peter',
        Priezvisko: 'Hronec',
        Archivovany: 0,
        DokladyCount: 0,
        RekrePreplateneRok: 0,
        SportPreplateneRok: 0,
        CakajuceCount: 0
      },
      { ID: 3, Meno: null, Priezvisko: null, Archivovany: 0, DokladyCount: 0 }
    ])

    renderZamestnanci()

    await waitFor(() => expect(mockedInvoke).toHaveBeenCalledWith('get_zamestnanci'))
    expect(await screen.findByText('Novák')).toBeTruthy()
    expect(screen.getByText('Hronec')).toBeTruthy()
    expect(screen.getByText('110,00 €')).toBeTruthy()
    expect(screen.getByText('55,00 €')).toBeTruthy()
    expect(screen.getByText('2 čak.')).toBeTruthy()

    const searchInput = screen.getByLabelText('Vyhľadať zamestnanca')
    fireEvent.change(searchInput, { target: { value: 'nov' } })
    expect(screen.getByText('Novák')).toBeTruthy()
    expect(screen.queryByText('Hronec')).toBeNull()

    fireEvent.change(searchInput, { target: { value: 'jan novak' } })
    expect(screen.getByText('Novák')).toBeTruthy()

    fireEvent.change(searchInput, { target: { value: 'novak jan' } })
    expect(screen.getByText('Novák')).toBeTruthy()
  })

  test('navigation calls onSwitch from buttons and clicking employee row', async () => {
    mockedInvoke.mockResolvedValueOnce([
      { ID: 10, Meno: 'Ján', Priezvisko: 'Novák', Archivovany: 0, DokladyCount: 0 }
    ])
    const onSwitch = vi.fn<(view: ViewName, data?: unknown) => void>()

    renderZamestnanci(onSwitch)
    expect(await screen.findByText('Novák')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Pridať zamestnanca' }))
    fireEvent.click(screen.getByRole('button', { name: 'Reporty' }))
    fireEvent.click(screen.getByRole('button', { name: 'Upraviť zamestnanca' }))
    fireEvent.click(screen.getByRole('button', { name: 'Rekreačné doklady' }))
    fireEvent.click(screen.getByRole('button', { name: 'Športové doklady' }))
    fireEvent.click(screen.getByText('Novák'))

    expect(onSwitch).toHaveBeenNthCalledWith(1, 'ZamestnanciAdd')
    expect(onSwitch).toHaveBeenNthCalledWith(2, 'Reports')
    expect(onSwitch).toHaveBeenNthCalledWith(3, 'ZamestnanciEdit', 10)
    expect(onSwitch).toHaveBeenNthCalledWith(4, 'Doklady', 10)
    expect(onSwitch).toHaveBeenNthCalledWith(5, 'SportDoklady', 10)
    expect(onSwitch).toHaveBeenNthCalledWith(6, 'Doklady', 10)
  })

  test('remove uses confirm with danger severity and invokes backend on accept', async () => {
    const confirmSpy = vi.spyOn(confirmService, 'require')
    const toastSpy = vi.spyOn(toastService, 'add')
    mockedInvoke.mockResolvedValueOnce([
      { ID: 1, Meno: 'Ján', Priezvisko: 'Novák', Archivovany: 0, DokladyCount: 0 }
    ])

    renderZamestnanci()
    expect(await screen.findByText('Novák')).toBeTruthy()

    mockedInvoke.mockResolvedValueOnce(null)
    mockedInvoke.mockResolvedValueOnce([])

    fireEvent.click(screen.getByRole('button', { name: 'Odstrániť zamestnanca' }))
    expect(confirmSpy).toHaveBeenCalled()

    const opts = confirmSpy.mock.calls[0][0]
    expect(opts.severity).toBe('danger')
    expect(opts.acceptLabel).toBe('Odstrániť')
    expect(opts.rejectLabel).toBe('Zrušiť')
    expect(opts.message).toContain('natrvalo odstrániť')
    await act(async () => {
      await opts.accept?.()
    })

    await waitFor(() => expect(mockedInvoke).toHaveBeenCalledWith('remove_zamestnanec', { id: 1 }))
    expect(toastSpy).toHaveBeenCalledWith(expect.objectContaining({ severity: 'success' }))
  })

  test('filters by active/archived/all, allows deleting archived employee with 0 vouchers, and shows archive hint when active is empty', async () => {
    const confirmSpy = vi.spyOn(confirmService, 'require')
    mockedInvoke.mockResolvedValueOnce([
      { ID: 1, Meno: 'Ján', Priezvisko: 'Novák', Archivovany: 0, DokladyCount: 1 },
      { ID: 2, Meno: 'Eva', Priezvisko: 'Kováčová', Archivovany: 1, DokladyCount: 0 }
    ])

    renderZamestnanci()

    expect(await screen.findByText('Novák')).toBeTruthy()
    expect(screen.queryByText('Kováčová')).toBeNull()
    expect(screen.getByRole('button', { name: 'Aktívni (1)' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Archivovaní (1)' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Všetci (2)' })).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Archivovaní (1)' }))
    expect(screen.queryByText('Novák')).toBeNull()
    const evaRow = screen.getByText('Kováčová').closest('tr')!
    expect(within(evaRow).getByRole('button', { name: 'Obnoviť zamestnanca' })).toBeTruthy()
    expect(within(evaRow).getByRole('button', { name: 'Odstrániť zamestnanca' })).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Všetci (2)' }))
    expect(screen.getByText('Novák')).toBeTruthy()
    expect(screen.getByText('Kováčová')).toBeTruthy()

    mockedInvoke.mockResolvedValueOnce(null)
    mockedInvoke.mockResolvedValueOnce([
      { ID: 1, Meno: 'Ján', Priezvisko: 'Novák', Archivovany: 1, DokladyCount: 1 },
      { ID: 2, Meno: 'Eva', Priezvisko: 'Kováčová', Archivovany: 1, DokladyCount: 0 }
    ])

    fireEvent.click(screen.getByRole('button', { name: 'Archivovať zamestnanca' }))
    expect(confirmSpy).toHaveBeenCalled()
    const archiveOpts = confirmSpy.mock.calls[0][0]
    expect(archiveOpts.severity).toBe('danger')
    await act(async () => {
      await archiveOpts.accept?.()
    })
    expect(mockedInvoke).toHaveBeenCalledWith('archive_zamestnanec', { id: 1 })

    // Switch to active tab when all are archived -> shows archived count hint
    fireEvent.click(screen.getByRole('button', { name: 'Aktívni (0)' }))
    expect(screen.getByText(/v archíve/i)).toBeTruthy()

    // Restore employee 1
    fireEvent.click(screen.getByRole('button', { name: 'Archivovaní (2)' }))
    mockedInvoke.mockResolvedValueOnce(null)
    mockedInvoke.mockResolvedValueOnce([
      { ID: 1, Meno: 'Ján', Priezvisko: 'Novák', Archivovany: 0, DokladyCount: 1 },
      { ID: 2, Meno: 'Eva', Priezvisko: 'Kováčová', Archivovany: 1, DokladyCount: 0 }
    ])
    const novakRow = (await screen.findByText('Novák')).closest('tr')!
    fireEvent.click(within(novakRow).getByRole('button', { name: 'Obnoviť zamestnanca' }))
    await waitFor(() => expect(mockedInvoke).toHaveBeenCalledWith('restore_zamestnanec', { id: 1 }))
  })

  test('exportBackup invokes Rust command and handles cancellation', async () => {
    const toastSpy = vi.spyOn(toastService, 'add')
    mockedInvoke.mockResolvedValueOnce([])

    renderZamestnanci()
    await waitFor(() => expect(mockedInvoke).toHaveBeenCalledWith('get_zamestnanci'))

    const backupTrigger = screen.getByRole('button', { name: 'Záloha' })
    fireEvent.keyDown(backupTrigger, { key: 'Enter' })
    mockedInvoke.mockResolvedValueOnce(null)
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Exportovať zálohu' }))
    await waitFor(() => expect(mockedInvoke).toHaveBeenCalledWith('export_backup'))
    expect(toastSpy).not.toHaveBeenCalledWith(expect.objectContaining({ severity: 'success' }))

    fireEvent.keyDown(backupTrigger, { key: 'Enter' })
    mockedInvoke.mockResolvedValueOnce('C:\\backups\\rekredb_backup_2025-01-01.db')
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Exportovať zálohu' }))

    await waitFor(() =>
      expect(toastSpy).toHaveBeenCalledWith(expect.objectContaining({ severity: 'success' }))
    )
  })

  test('restoreBackup picks file via Rust command, confirms, restores, and reloads employees', async () => {
    const confirmSpy = vi.spyOn(confirmService, 'require')
    const toastSpy = vi.spyOn(toastService, 'add')
    mockedInvoke.mockResolvedValueOnce([
      { ID: 1, Meno: 'Ján', Priezvisko: 'Novák', Archivovany: 0, DokladyCount: 0 }
    ])

    renderZamestnanci()
    expect(await screen.findByText('Novák')).toBeTruthy()

    const backupTrigger = screen.getByRole('button', { name: 'Záloha' })
    fireEvent.keyDown(backupTrigger, { key: 'Enter' })
    mockedInvoke.mockResolvedValueOnce(null)
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Obnoviť zo zálohy' }))
    await waitFor(() => expect(mockedInvoke).toHaveBeenCalledWith('pick_restore_backup_file'))
    expect(confirmSpy).not.toHaveBeenCalled()

    fireEvent.keyDown(backupTrigger, { key: 'Enter' })
    mockedInvoke.mockResolvedValueOnce('rekredb_backup_2025-01-01.db')
    mockedInvoke.mockResolvedValueOnce(null)
    mockedInvoke.mockResolvedValueOnce([
      { ID: 1, Meno: 'Ján', Priezvisko: 'Novák', Archivovany: 0, DokladyCount: 0 }
    ])
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Obnoviť zo zálohy' }))

    await waitFor(() => expect(confirmSpy).toHaveBeenCalled())
    const opts = confirmSpy.mock.calls[0][0]
    expect(opts.message).toContain('rekredb_backup_2025-01-01.db')
    await act(async () => {
      await opts.accept?.()
    })

    await waitFor(() => expect(mockedInvoke).toHaveBeenCalledWith('restore_backup'))
    expect(toastSpy).toHaveBeenCalledWith(expect.objectContaining({ severity: 'success' }))
  })

  test('Importovať button opens EmployeeImportDialog and reloads employees after commit', async () => {
    mockedInvoke.mockImplementation(async cmd => {
      if (cmd === 'get_zamestnanci') {
        return [{ ID: 1, Meno: 'Ján', Priezvisko: 'Novák', Archivovany: 0, DokladyCount: 0 }]
      }
      if (cmd === 'pick_import_employees_file') {
        return {
          fileName: 'import.xlsx',
          sheetNames: ['Zamestnanci'],
          selectedSheet: 'Zamestnanci',
          headers: ['Meno', 'Priezvisko'],
          detectedMenoCol: 0,
          detectedPriezviskoCol: 1,
          hasHeaderRow: true,
          totalRows: 1,
          rows: [{ rowNumber: 2, meno: 'Mária', priezvisko: 'Kováčová', status: 'valid', reason: null }],
          summary: {
            validCount: 1,
            duplicateActiveCount: 0,
            duplicateArchivedCount: 0,
            duplicateInFileCount: 0,
            invalidCount: 0
          }
        }
      }
      if (cmd === 'commit_import_employees') {
        return {
          importedCount: 1,
          skippedDuplicateActive: 0,
          skippedDuplicateArchived: 0,
          skippedDuplicateInFile: 0,
          skippedInvalid: 0
        }
      }
      throw new Error(`unexpected invoke ${cmd}`)
    })

    renderZamestnanci()
    expect(await screen.findByText('Novák')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Importovať' }))
    expect(await screen.findByRole('heading', { name: 'Hromadný import zamestnancov' })).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Vybrať súbor' }))
    expect(await screen.findByText('import.xlsx')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Importovať (1)' }))
    await waitFor(() =>
      expect(mockedInvoke.mock.calls.filter(c => c[0] === 'get_zamestnanci').length).toBeGreaterThanOrEqual(2)
    )
  })
})
