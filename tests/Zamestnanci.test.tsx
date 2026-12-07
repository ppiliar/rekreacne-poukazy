import { beforeEach, describe, expect, test, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { Tooltip } from 'radix-ui'

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn()
}))

import { invoke } from '@tauri-apps/api/core'
import { AppProvider, useAppContext } from '../src/context/AppContext'
import { Zamestnanci } from '../src/components/Zamestnanci'
import { confirmService, resetConfirm } from '../src/utils/confirm'
import { resetToasts, toastService } from '../src/utils/toast'
import type { Rok, ViewName, Zamestnanec } from '../src/types/models'

const mockedInvoke = vi.mocked(invoke)

interface MockBackendOptions {
  zamestnanci?: Zamestnanec[] | ((rok?: number) => Zamestnanec[])
  roky?: Rok[]
  sportRoky?: Rok[]
  handlers?: Record<string, (args?: Record<string, unknown>) => unknown>
}

function setupBackendMock(options: MockBackendOptions = {}) {
  mockedInvoke.mockImplementation(async (cmd, args) => {
    const recordArgs = (args ?? {}) as Record<string, unknown>
    if (options.handlers && cmd in options.handlers) {
      return options.handlers[cmd](recordArgs)
    }
    if (cmd === 'get_zamestnanci') {
      if (typeof options.zamestnanci === 'function') {
        return options.zamestnanci(typeof recordArgs.rok === 'number' ? recordArgs.rok : undefined)
      }
      return options.zamestnanci ?? []
    }
    if (cmd === 'get_roky') {
      return options.roky ?? []
    }
    if (cmd === 'get_sport_roky') {
      return options.sportRoky ?? []
    }
    throw new Error(`unexpected invoke ${cmd}`)
  })
}

function renderZamestnanci(onSwitch = vi.fn<(view: ViewName, data?: unknown) => void>()) {
  return render(
    <AppProvider>
      <Tooltip.Provider>
        <Zamestnanci onSwitch={onSwitch} />
      </Tooltip.Provider>
    </AppProvider>
  )
}

function renderZamestnanciWithContextSpy(onSwitch = vi.fn<(view: ViewName, data?: unknown) => void>()) {
  let ctxRef: ReturnType<typeof useAppContext> | null = null
  function Capture() {
    ctxRef = useAppContext()
    return null
  }
  const result = render(
    <AppProvider>
      <Tooltip.Provider>
        <Capture />
        <Zamestnanci onSwitch={onSwitch} />
      </Tooltip.Provider>
    </AppProvider>
  )
  return {
    ...result,
    getContext: () => ctxRef!
  }
}

async function selectStatusFilter(optionLabel: string) {
  const statusTrigger = screen.getByRole('combobox', { name: 'Filter zamestnancov' })
  fireEvent.click(statusTrigger)
  const option = await screen.findByRole('option', { name: optionLabel })
  await act(async () => {
    fireEvent.click(option)
    await Promise.resolve()
  })
}

describe('Zamestnanci', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    resetToasts()
    resetConfirm()
  })

  test('loads employees on mount for selected year, renders year-scoped counts, keeps archive safety, and filters safely', async () => {
    const currentYear = new Date().getFullYear()
    setupBackendMock({
      zamestnanci: [
        {
          ID: 1,
          Meno: 'Ján',
          Priezvisko: 'Novák',
          Archivovany: 0,
          DokladyCount: 5,
          DokladyCountRok: 3,
          RekrePreplateneRok: 110,
          SportPreplateneRok: 55,
          CakajuceCount: 2
        },
        {
          ID: 2,
          Meno: 'Peter',
          Priezvisko: 'Hronec',
          Archivovany: 0,
          DokladyCount: 2,
          DokladyCountRok: 0,
          RekrePreplateneRok: 0,
          SportPreplateneRok: 0,
          CakajuceCount: 0
        },
        {
          ID: 3,
          Meno: 'Eva',
          Priezvisko: 'Rovná',
          Archivovany: 0,
          DokladyCount: 4,
          DokladyCountRok: 4,
          RekrePreplateneRok: 0,
          SportPreplateneRok: 0,
          CakajuceCount: 0
        },
        {
          ID: 4,
          Meno: null,
          Priezvisko: null,
          Archivovany: 0,
          DokladyCount: 0,
          DokladyCountRok: 0
        } as unknown as Zamestnanec
      ]
    })

    renderZamestnanci()

    await waitFor(() =>
      expect(mockedInvoke).toHaveBeenCalledWith('get_zamestnanci', { rok: currentYear })
    )
    expect(await screen.findByText('Novák')).toBeTruthy()
    expect(screen.getByText('Hronec')).toBeTruthy()
    expect(screen.getByRole('button', { name: `Čerpanie (${currentYear})` })).toBeTruthy()
    expect(screen.getByRole('button', { name: `Doklady (${currentYear})` })).toBeTruthy()
    expect(screen.getByText('110,00 €')).toBeTruthy()
    expect(screen.getByText('55,00 €')).toBeTruthy()
    expect(screen.getByText('2 čak.')).toBeTruthy()

    // Novák shows year count 3 (not all-time 5) without muted sub-label, full-time has no úväzok badge
    const novakRow = screen.getByText('Novák').closest('tr')!
    expect(novakRow.querySelector('.uvazok-badge')).toBeNull()
    expect(within(novakRow).getAllByText(/275,00 €/).length).toBeGreaterThanOrEqual(2)
    expect(within(novakRow).getByText('3')).toBeTruthy()
    expect(within(novakRow).queryByText('5')).toBeNull()
    expect(within(novakRow).queryByText(/celkom/)).toBeNull()

    // Hronec has 0 current-year vouchers but 2 historical vouchers -> shows 0 and Archive (not Delete)
    const hronecRow = screen.getByText('Hronec').closest('tr')!
    expect(within(hronecRow).getByText('0')).toBeTruthy()
    expect(within(hronecRow).queryByText(/celkom/)).toBeNull()
    expect(within(hronecRow).getByRole('button', { name: 'Archivovať zamestnanca' })).toBeTruthy()
    expect(within(hronecRow).queryByRole('button', { name: 'Odstrániť zamestnanca' })).toBeNull()

    // Rovná has DokladyCount === DokladyCountRok === 4
    const rovnaRow = screen.getByText('Rovná').closest('tr')!
    expect(within(rovnaRow).getByText('4')).toBeTruthy()

    const searchInput = screen.getByLabelText('Vyhľadať zamestnanca')
    fireEvent.change(searchInput, { target: { value: 'nov' } })
    expect(screen.getByText('Novák')).toBeTruthy()
    expect(screen.queryByText('Hronec')).toBeNull()

    fireEvent.change(searchInput, { target: { value: 'jan novak' } })
    expect(screen.getByText('Novák')).toBeTruthy()

    fireEvent.change(searchInput, { target: { value: 'novak jan' } })
    expect(screen.getByText('Novák')).toBeTruthy()
  })

  test('year selector switches rok, updates headers, and propagates selected year when opening vouchers', async () => {
    const currentYear = new Date().getFullYear()
    const prevYear = currentYear - 1

    setupBackendMock({
      roky: [{ Rok: currentYear }, { Rok: prevYear }],
      sportRoky: [{ Rok: prevYear }],
      zamestnanci: rok => {
        if (rok === prevYear) {
          return [
            {
              ID: 10,
              Meno: 'Ján',
              Priezvisko: 'Novák',
              Archivovany: 0,
              DokladyCount: 2,
              DokladyCountRok: 2,
              RekrePreplateneRok: 165,
              SportPreplateneRok: 0,
              CakajuceCount: 1
            }
          ]
        }
        return [
          {
            ID: 10,
            Meno: 'Ján',
            Priezvisko: 'Novák',
            Archivovany: 0,
            DokladyCount: 2,
            DokladyCountRok: 0,
            RekrePreplateneRok: 0,
            SportPreplateneRok: 0,
            CakajuceCount: 0
          }
        ]
      }
    })

    const onSwitch = vi.fn<(view: ViewName, data?: unknown) => void>()
    const { getContext } = renderZamestnanciWithContextSpy(onSwitch)
    expect(await screen.findByText('Novák')).toBeTruthy()

    // Switch toolbar year selector to prevYear
    const yearTrigger = document.getElementById('zamestnanci-rok-filter')!
    fireEvent.click(yearTrigger)
    const prevOption = await screen.findByRole('option', { name: String(prevYear) })
    await act(async () => {
      fireEvent.click(prevOption)
      await Promise.resolve()
    })

    await waitFor(() =>
      expect(mockedInvoke).toHaveBeenCalledWith('get_zamestnanci', { rok: prevYear })
    )
    expect(screen.getByRole('button', { name: `Čerpanie (${prevYear})` })).toBeTruthy()
    expect(screen.getByRole('button', { name: `Doklady (${prevYear})` })).toBeTruthy()
    expect(await screen.findByText('165,00 €')).toBeTruthy()
    expect(screen.getByText('1 čak.')).toBeTruthy()

    // Open employee's Rekreačné vouchers -> selectedRok for employee:10 is propagated as prevYear
    fireEvent.click(screen.getByRole('button', { name: 'Rekreačné doklady' }))
    expect(getContext().getUiState().selectedRokByScope['employee:10']).toBe(prevYear)
    expect(onSwitch).toHaveBeenCalledWith('Doklady', 10)
  })

  test('Čakajúce filter toggle filters rows to pending employees and empty state offers Zobraziť všetkých reset', async () => {
    const currentYear = new Date().getFullYear()
    setupBackendMock({
      zamestnanci: [
        {
          ID: 1,
          Meno: 'Ján',
          Priezvisko: 'Novák',
          Archivovany: 0,
          DokladyCount: 1,
          DokladyCountRok: 1,
          CakajuceCount: 0
        },
        {
          ID: 2,
          Meno: 'Mária',
          Priezvisko: 'Čakajúca',
          Archivovany: 0,
          DokladyCount: 2,
          DokladyCountRok: 2,
          CakajuceCount: 1
        },
        {
          ID: 3,
          Meno: 'Eva',
          Priezvisko: 'Archivovaná',
          Archivovany: 1,
          DokladyCount: 1,
          DokladyCountRok: 1,
          CakajuceCount: 0
        }
      ]
    })

    renderZamestnanci()
    expect(await screen.findByText('Novák')).toBeTruthy()
    expect(screen.getByText('Čakajúca')).toBeTruthy()

    const pendingToggle = screen.getByRole('button', { name: 'Len čakajúce 1' })
    expect(pendingToggle.getAttribute('aria-pressed')).toBe('false')
    expect(pendingToggle.className).toContain('pending-filter-chip--has-pending')

    fireEvent.click(pendingToggle)
    expect(pendingToggle.getAttribute('aria-pressed')).toBe('true')
    expect(pendingToggle.className).toContain('pending-filter-chip--active')
    expect(screen.getByText('Čakajúca')).toBeTruthy()
    expect(screen.queryByText('Novák')).toBeNull()

    // Switching to Archivovaní where 0 have pending shows calm "Len čakajúce" (no count pill) and empty state with reset button
    await selectStatusFilter('Archivovaní (1)')
    expect(
      screen.getByText(`V roku ${currentYear} nie sú žiadni zamestnanci s čakajúcimi dokladmi.`)
    ).toBeTruthy()
    const calmToggle = screen.getByRole('button', { name: 'Len čakajúce' })
    expect(calmToggle.getAttribute('aria-pressed')).toBe('true')
    expect(calmToggle.className).not.toContain('pending-filter-chip--has-pending')

    fireEvent.click(screen.getByRole('button', { name: 'Zobraziť všetkých' }))
    expect(screen.getByRole('button', { name: 'Len čakajúce' }).getAttribute('aria-pressed')).toBe('false')
    expect(screen.getByText('Archivovaná')).toBeTruthy()
  })

  test('navigation calls onSwitch from buttons and clicking employee row', async () => {
    setupBackendMock({
      zamestnanci: [{ ID: 10, Meno: 'Ján', Priezvisko: 'Novák', Archivovany: 0, DokladyCount: 0 }]
    })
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
    let employees: Zamestnanec[] = [
      { ID: 1, Meno: 'Ján', Priezvisko: 'Novák', Archivovany: 0, DokladyCount: 0 }
    ]
    setupBackendMock({
      zamestnanci: () => employees,
      handlers: {
        remove_zamestnanec: () => {
          employees = []
          return null
        }
      }
    })

    renderZamestnanci()
    expect(await screen.findByText('Novák')).toBeTruthy()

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
    let employees: Zamestnanec[] = [
      { ID: 1, Meno: 'Ján', Priezvisko: 'Novák', Archivovany: 0, DokladyCount: 1 },
      { ID: 2, Meno: 'Eva', Priezvisko: 'Kováčová', Archivovany: 1, DokladyCount: 0 }
    ]
    setupBackendMock({
      zamestnanci: () => employees,
      handlers: {
        archive_zamestnanec: () => {
          employees = employees.map(e => (e.ID === 1 ? { ...e, Archivovany: 1 } : e))
          return null
        },
        restore_zamestnanec: () => {
          employees = employees.map(e => (e.ID === 1 ? { ...e, Archivovany: 0 } : e))
          return null
        }
      }
    })

    renderZamestnanci()

    expect(await screen.findByText('Novák')).toBeTruthy()
    expect(screen.queryByText('Kováčová')).toBeNull()
    expect(screen.getByRole('combobox', { name: 'Filter zamestnancov' }).textContent).toContain('Aktívni (1)')

    await selectStatusFilter('Archivovaní (1)')
    expect(screen.queryByText('Novák')).toBeNull()
    const evaRow = screen.getByText('Kováčová').closest('tr')!
    expect(within(evaRow).getByRole('button', { name: 'Obnoviť zamestnanca' })).toBeTruthy()
    expect(within(evaRow).getByRole('button', { name: 'Odstrániť zamestnanca' })).toBeTruthy()

    await selectStatusFilter('Všetci (2)')
    expect(screen.getByText('Novák')).toBeTruthy()
    expect(screen.getByText('Kováčová')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Archivovať zamestnanca' }))
    expect(confirmSpy).toHaveBeenCalled()
    const archiveOpts = confirmSpy.mock.calls[0][0]
    expect(archiveOpts.severity).toBe('danger')
    await act(async () => {
      await archiveOpts.accept?.()
    })
    expect(mockedInvoke).toHaveBeenCalledWith('archive_zamestnanec', { id: 1 })

    // Switch to active filter when all are archived -> shows archived count hint
    await selectStatusFilter('Aktívni (0)')
    expect(screen.getByText(/v archíve/i)).toBeTruthy()

    // Restore employee 1
    await selectStatusFilter('Archivovaní (2)')
    const novakRow = (await screen.findByText('Novák')).closest('tr')!
    fireEvent.click(within(novakRow).getByRole('button', { name: 'Obnoviť zamestnanca' }))
    await waitFor(() => expect(mockedInvoke).toHaveBeenCalledWith('restore_zamestnanec', { id: 1 }))
  })

  test('exportBackup invokes Rust command and handles cancellation', async () => {
    const currentYear = new Date().getFullYear()
    const toastSpy = vi.spyOn(toastService, 'add')
    let exportResult: string | null = null
    setupBackendMock({
      zamestnanci: [],
      handlers: {
        export_backup: () => exportResult
      }
    })

    renderZamestnanci()
    await waitFor(() =>
      expect(mockedInvoke).toHaveBeenCalledWith('get_zamestnanci', { rok: currentYear })
    )

    const backupTrigger = screen.getByRole('button', { name: 'Záloha' })
    fireEvent.keyDown(backupTrigger, { key: 'Enter' })
    exportResult = null
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Exportovať zálohu' }))
    await waitFor(() => expect(mockedInvoke).toHaveBeenCalledWith('export_backup'))
    expect(toastSpy).not.toHaveBeenCalledWith(expect.objectContaining({ severity: 'success' }))

    fireEvent.keyDown(backupTrigger, { key: 'Enter' })
    exportResult = 'C:\\backups\\rekredb_backup_2025-01-01.db'
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Exportovať zálohu' }))

    await waitFor(() =>
      expect(toastSpy).toHaveBeenCalledWith(expect.objectContaining({ severity: 'success' }))
    )
  })

  test('restoreBackup picks file via Rust command, confirms, restores, and reloads employees', async () => {
    const confirmSpy = vi.spyOn(confirmService, 'require')
    const toastSpy = vi.spyOn(toastService, 'add')
    let pickedFile: string | null = null
    setupBackendMock({
      zamestnanci: [{ ID: 1, Meno: 'Ján', Priezvisko: 'Novák', Archivovany: 0, DokladyCount: 0 }],
      handlers: {
        pick_restore_backup_file: () => pickedFile,
        restore_backup: () => null
      }
    })

    renderZamestnanci()
    expect(await screen.findByText('Novák')).toBeTruthy()

    const backupTrigger = screen.getByRole('button', { name: 'Záloha' })
    fireEvent.keyDown(backupTrigger, { key: 'Enter' })
    pickedFile = null
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Obnoviť zo zálohy' }))
    await waitFor(() => expect(mockedInvoke).toHaveBeenCalledWith('pick_restore_backup_file'))
    expect(confirmSpy).not.toHaveBeenCalled()

    fireEvent.keyDown(backupTrigger, { key: 'Enter' })
    pickedFile = 'rekredb_backup_2025-01-01.db'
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

  test('renders subtle úväzok badge and prorated annual cap only for part-time employees', async () => {
    setupBackendMock({
      zamestnanci: [
        {
          ID: 1,
          Meno: 'Ján',
          Priezvisko: 'Plný',
          Archivovany: 0,
          UvazokPercent: 100,
          DokladyCount: 0,
          DokladyCountRok: 0,
          RekrePreplateneRok: 0,
          SportPreplateneRok: 0
        },
        {
          ID: 2,
          Meno: 'Anna',
          Priezvisko: 'Polovičná',
          Archivovany: 0,
          UvazokPercent: 50,
          DokladyCount: 1,
          DokladyCountRok: 1,
          RekrePreplateneRok: 100,
          SportPreplateneRok: 0
        }
      ]
    })

    renderZamestnanci()
    expect(await screen.findByText('Polovičná')).toBeTruthy()

    const fullRow = screen.getByText('Plný').closest('tr')!
    expect(fullRow.querySelector('.uvazok-badge')).toBeNull()
    expect(within(fullRow).getAllByText(/275,00 €/).length).toBeGreaterThanOrEqual(2)

    const partRow = screen.getByText('Polovičná').closest('tr')!
    expect(partRow.querySelector('.uvazok-badge')?.textContent).toBe('50 %')
    expect(within(partRow).getAllByText(/137,50 €/).length).toBeGreaterThanOrEqual(2)
  })

  test('Importovať button opens EmployeeImportDialog and reloads employees after commit', async () => {
    setupBackendMock({
      zamestnanci: [{ ID: 1, Meno: 'Ján', Priezvisko: 'Novák', Archivovany: 0, DokladyCount: 0 }],
      handlers: {
        pick_import_employees_file: () => ({
          fileName: 'import.xlsx',
          sheetNames: ['Zamestnanci'],
          selectedSheet: 'Zamestnanci',
          headers: ['Meno', 'Priezvisko'],
          detectedMenoCol: 0,
          detectedPriezviskoCol: 1,
          detectedUvazokCol: null,
          hasHeaderRow: true,
          totalRows: 1,
          rows: [{ rowNumber: 2, meno: 'Mária', priezvisko: 'Kováčová', uvazokPercent: 100, status: 'valid', reason: null }],
          summary: {
            validCount: 1,
            duplicateActiveCount: 0,
            duplicateArchivedCount: 0,
            duplicateInFileCount: 0,
            invalidCount: 0
          }
        }),
        commit_import_employees: () => ({
          importedCount: 1,
          skippedDuplicateActive: 0,
          skippedDuplicateArchived: 0,
          skippedDuplicateInFile: 0,
          skippedInvalid: 0
        })
      }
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
