import { beforeEach, describe, expect, test, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { Tooltip } from 'radix-ui'

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn()
}))

import { invoke } from '@tauri-apps/api/core'
import { EmployeeImportDialog } from '../src/components/EmployeeImportDialog'
import { resetToasts, toastService } from '../src/utils/toast'
import type { ImportFilePreview } from '../src/types/models'

const mockedInvoke = vi.mocked(invoke)

const samplePreview: ImportFilePreview = {
  fileName: 'zamestnanci.xlsx',
  sheetNames: ['Zamestnanci', 'Brigádnici'],
  selectedSheet: 'Zamestnanci',
  headers: ['Meno', 'Priezvisko'],
  detectedMenoCol: 0,
  detectedPriezviskoCol: 1,
  hasHeaderRow: true,
  totalRows: 5,
  rows: [
    { rowNumber: 2, meno: 'Mária', priezvisko: 'Kováčová', status: 'valid', reason: null },
    { rowNumber: 3, meno: 'Ján', priezvisko: 'Novák', status: 'duplicate_active', reason: 'Už existuje medzi aktívnymi' },
    { rowNumber: 4, meno: 'Eva', priezvisko: 'Malá', status: 'duplicate_archived', reason: 'Existuje v archíve' },
    { rowNumber: 5, meno: 'Mária', priezvisko: 'Kováčová', status: 'duplicate_in_file', reason: 'Duplicitný riadok v súbore' },
    { rowNumber: 6, meno: 'Lenka', priezvisko: '', status: 'invalid', reason: 'Chýba priezvisko' }
  ],
  summary: {
    validCount: 1,
    duplicateActiveCount: 1,
    duplicateArchivedCount: 1,
    duplicateInFileCount: 1,
    invalidCount: 1
  }
}

function renderDialog(
  open = true,
  onOpenChange = vi.fn<(nextOpen: boolean) => void>(),
  onImported = vi.fn<() => Promise<void> | void>()
) {
  return render(
    <Tooltip.Provider>
      <EmployeeImportDialog open={open} onOpenChange={onOpenChange} onImported={onImported} />
    </Tooltip.Provider>
  )
}

async function selectOption(triggerId: string, optionText: string) {
  const trigger = document.getElementById(triggerId)!
  fireEvent.keyDown(trigger, { key: 'Enter' })
  const option = await screen.findByRole('option', { name: optionText })
  await act(async () => {
    fireEvent.click(option)
    await Promise.resolve()
  })
}

describe('EmployeeImportDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    resetToasts()
  })

  test('downloads xlsx template and handles cancellation cleanly', async () => {
    const toastSpy = vi.spyOn(toastService, 'add')
    renderDialog()

    mockedInvoke.mockResolvedValueOnce(null)
    fireEvent.click(screen.getByRole('button', { name: 'Stiahnuť šablónu (.xlsx)' }))
    await waitFor(() => expect(mockedInvoke).toHaveBeenCalledWith('export_employees_template'))
    expect(toastSpy).not.toHaveBeenCalledWith(expect.objectContaining({ severity: 'success' }))

    mockedInvoke.mockResolvedValueOnce('C:\\sablona_zamestnanci.xlsx')
    fireEvent.click(screen.getByRole('button', { name: 'Stiahnuť šablónu (.xlsx)' }))
    await waitFor(() =>
      expect(toastSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          severity: 'success',
          detail: expect.stringContaining('sablona_zamestnanci.xlsx')
        })
      )
    )
  })

  test('picks file, renders preview statuses & filter tabs, and remaps sheet/columns/header', async () => {
    mockedInvoke.mockImplementation(async (cmd, rawArgs) => {
      if (cmd === 'pick_import_employees_file') return samplePreview
      if (cmd === 'preview_import_employees') {
        const args = rawArgs as Record<string, unknown>
        if (args.sheetName === 'Brigádnici') {
          return {
            ...samplePreview,
            selectedSheet: 'Brigádnici',
            totalRows: 1,
            rows: [{ rowNumber: 2, meno: 'Filip', priezvisko: 'Lukáč', status: 'valid', reason: null }],
            summary: {
              validCount: 1,
              duplicateActiveCount: 0,
              duplicateArchivedCount: 0,
              duplicateInFileCount: 0,
              invalidCount: 0
            }
          }
        }
        return {
          ...samplePreview,
          hasHeaderRow: Boolean(args.hasHeaderRow)
        }
      }
      if (cmd === 'cancel_import_employees') return null
      throw new Error(`unexpected invoke ${cmd}`)
    })

    renderDialog()

    fireEvent.click(screen.getByRole('button', { name: 'Vybrať súbor' }))
    expect(await screen.findByText('zamestnanci.xlsx')).toBeTruthy()

    // Status pills & row badges
    expect(screen.getByText('Na import: 1')).toBeTruthy()
    expect(screen.getByText('Duplicitní: 3')).toBeTruthy()
    expect(screen.getByText('Chybné: 1')).toBeTruthy()
    expect(screen.getByText('Pripravený')).toBeTruthy()
    expect(screen.getByText('Existuje')).toBeTruthy()
    expect(screen.getByText('V archíve')).toBeTruthy()
    expect(screen.getByText('Duplicita')).toBeTruthy()
    expect(screen.getByText('Chyba')).toBeTruthy()

    // Filter tabs: Na import -> only valid row; Preskočené -> only skipped rows
    const table = screen.getByRole('table')
    fireEvent.click(screen.getByRole('button', { name: 'Na import (1)' }))
    expect(within(table).getAllByRole('row')).toHaveLength(2) // header + 1 valid row

    fireEvent.click(screen.getByRole('button', { name: 'Preskočené (4)' }))
    expect(within(table).getAllByRole('row')).toHaveLength(5) // header + 4 skipped rows

    fireEvent.click(screen.getByRole('button', { name: 'Všetky (5)' }))

    // Selecting same column for Meno and Priezvisko disables Import button
    await selectOption('import-priezvisko-col', '1. Meno')
    await waitFor(() =>
      expect(mockedInvoke).toHaveBeenCalledWith('preview_import_employees', {
        sheetName: 'Zamestnanci',
        menoCol: 0,
        priezviskoCol: 0,
        hasHeaderRow: true
      })
    )
    expect((screen.getByRole('button', { name: 'Importovať (1)' }) as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByText('Stĺpec Meno a stĺpec Priezvisko nesmú byť rovnaké.')).toBeTruthy()

    // Switch back to distinct column & toggle header row
    await selectOption('import-priezvisko-col', '2. Priezvisko')
    fireEvent.click(screen.getByLabelText('Prvý riadok je hlavička'))
    await waitFor(() =>
      expect(mockedInvoke).toHaveBeenCalledWith('preview_import_employees', {
        sheetName: 'Zamestnanci',
        menoCol: 0,
        priezviskoCol: 1,
        hasHeaderRow: false
      })
    )

    // Switch sheet -> Brigádnici
    await selectOption('import-sheet-select', 'Brigádnici')
    await waitFor(() => expect(within(table).getByText('Filip')).toBeTruthy())
  })

  test('disables commit when validCount is 0 or file has fewer than 2 columns', async () => {
    const singleColPreview: ImportFilePreview = {
      fileName: 'one_col.csv',
      sheetNames: ['CSV'],
      selectedSheet: 'CSV',
      headers: ['Meno'],
      detectedMenoCol: 0,
      detectedPriezviskoCol: null,
      hasHeaderRow: true,
      totalRows: 1,
      rows: [{ rowNumber: 2, meno: 'Ján', priezvisko: '', status: 'invalid', reason: 'Chýba priezvisko' }],
      summary: {
        validCount: 0,
        duplicateActiveCount: 0,
        duplicateArchivedCount: 0,
        duplicateInFileCount: 0,
        invalidCount: 1
      }
    }

    mockedInvoke.mockResolvedValueOnce(singleColPreview)
    renderDialog()

    fireEvent.click(screen.getByRole('button', { name: 'Vybrať súbor' }))
    expect(await screen.findByText('one_col.csv')).toBeTruthy()
    expect(screen.getByRole('alert').textContent).toContain('menej ako 2 stĺpce')
    expect((screen.getByRole('button', { name: 'Importovať (0)' }) as HTMLButtonElement).disabled).toBe(true)
  })

  test('commits valid rows, emits summary toast, calls onImported, and closes dialog', async () => {
    const toastSpy = vi.spyOn(toastService, 'add')
    const onOpenChange = vi.fn<(nextOpen: boolean) => void>()
    const onImported = vi.fn<() => Promise<void>>().mockResolvedValue(undefined)

    mockedInvoke.mockImplementation(async cmd => {
      if (cmd === 'pick_import_employees_file') return samplePreview
      if (cmd === 'commit_import_employees') {
        return {
          importedCount: 1,
          skippedDuplicateActive: 1,
          skippedDuplicateArchived: 1,
          skippedDuplicateInFile: 1,
          skippedInvalid: 1
        }
      }
      throw new Error(`unexpected invoke ${cmd}`)
    })

    renderDialog(true, onOpenChange, onImported)

    fireEvent.click(screen.getByRole('button', { name: 'Vybrať súbor' }))
    expect(await screen.findByText('zamestnanci.xlsx')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Importovať (1)' }))

    await waitFor(() =>
      expect(mockedInvoke).toHaveBeenCalledWith('commit_import_employees', {
        sheetName: 'Zamestnanci',
        menoCol: 0,
        priezviskoCol: 1,
        hasHeaderRow: true
      })
    )
    await waitFor(() => expect(onImported).toHaveBeenCalledTimes(1))
    expect(onOpenChange).toHaveBeenCalledWith(false)
    expect(toastSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: 'success',
        summary: 'Import dokončený',
        detail: expect.stringContaining('Importovaných: 1 zamestnanec')
      })
    )
  })

  test('cancels backend pending import state when closing dialog', async () => {
    const onOpenChange = vi.fn<(nextOpen: boolean) => void>()

    mockedInvoke.mockImplementation(async cmd => {
      if (cmd === 'pick_import_employees_file') return samplePreview
      if (cmd === 'cancel_import_employees') return null
      throw new Error(`unexpected invoke ${cmd}`)
    })

    renderDialog(true, onOpenChange)

    fireEvent.click(screen.getByRole('button', { name: 'Vybrať súbor' }))
    expect(await screen.findByText('zamestnanci.xlsx')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Zrušiť' }))

    await waitFor(() => expect(mockedInvoke).toHaveBeenCalledWith('cancel_import_employees'))
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  test('re-fetches preview with clamped/detected columns when switching from a 3-column sheet to a 2-column sheet', async () => {
    const threeColSheet: ImportFilePreview = {
      fileName: 'multi.xlsx',
      sheetNames: ['Široký', 'Úzky'],
      selectedSheet: 'Široký',
      headers: ['Meno', 'Oddelenie', 'Priezvisko'],
      detectedMenoCol: 0,
      detectedPriezviskoCol: 2,
      hasHeaderRow: true,
      totalRows: 1,
      rows: [{ rowNumber: 2, meno: 'Peter', priezvisko: 'Hronec', status: 'valid', reason: null }],
      summary: {
        validCount: 1,
        duplicateActiveCount: 0,
        duplicateArchivedCount: 0,
        duplicateInFileCount: 0,
        invalidCount: 0
      }
    }

    mockedInvoke.mockImplementation(async (cmd, rawArgs) => {
      if (cmd === 'pick_import_employees_file') return threeColSheet
      if (cmd === 'preview_import_employees') {
        const args = rawArgs as Record<string, unknown>
        if (args.sheetName === 'Úzky' && args.priezviskoCol === 2) {
          // Out-of-range priezviskoCol=2 on a 2-column sheet produces stale invalid rows
          return {
            fileName: 'multi.xlsx',
            sheetNames: ['Široký', 'Úzky'],
            selectedSheet: 'Úzky',
            headers: ['Meno', 'Priezvisko'],
            detectedMenoCol: 0,
            detectedPriezviskoCol: 1,
            hasHeaderRow: true,
            totalRows: 1,
            rows: [{ rowNumber: 2, meno: 'Filip', priezvisko: '', status: 'invalid', reason: 'Chýba priezvisko' }],
            summary: {
              validCount: 0,
              duplicateActiveCount: 0,
              duplicateArchivedCount: 0,
              duplicateInFileCount: 0,
              invalidCount: 1
            }
          }
        }
        if (args.sheetName === 'Úzky' && args.menoCol === 0 && args.priezviskoCol === 1) {
          return {
            fileName: 'multi.xlsx',
            sheetNames: ['Široký', 'Úzky'],
            selectedSheet: 'Úzky',
            headers: ['Meno', 'Priezvisko'],
            detectedMenoCol: 0,
            detectedPriezviskoCol: 1,
            hasHeaderRow: true,
            totalRows: 1,
            rows: [{ rowNumber: 2, meno: 'Filip', priezvisko: 'Lukáč', status: 'valid', reason: null }],
            summary: {
              validCount: 1,
              duplicateActiveCount: 0,
              duplicateArchivedCount: 0,
              duplicateInFileCount: 0,
              invalidCount: 0
            }
          }
        }
      }
      throw new Error(`unexpected invoke ${cmd}`)
    })

    renderDialog()

    fireEvent.click(screen.getByRole('button', { name: 'Vybrať súbor' }))
    expect(await screen.findByText('Hronec')).toBeTruthy()

    await selectOption('import-sheet-select', 'Úzky')

    await waitFor(() =>
      expect(mockedInvoke).toHaveBeenCalledWith('preview_import_employees', {
        sheetName: 'Úzky',
        menoCol: 0,
        priezviskoCol: 1,
        hasHeaderRow: true
      })
    )
    expect(await screen.findByText('Lukáč')).toBeTruthy()
    expect(screen.getByText('Na import: 1')).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Importovať (1)' }) as HTMLButtonElement).disabled).toBe(false)
  })
})
