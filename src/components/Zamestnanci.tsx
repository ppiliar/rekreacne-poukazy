import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import {
  Archive as ArchiveIcon,
  ArchiveRestore as ArchiveRestoreIcon,
  ChartBar as ChartBarIcon,
  DatabaseBackup as DatabaseBackupIcon,
  Download as DownloadIcon,
  Dumbbell as DumbbellIcon,
  FileText as FileTextIcon,
  Pencil as PencilIcon,
  Plus as PlusIcon,
  Search as SearchIcon,
  Trash2 as Trash2Icon,
  Upload as UploadIcon,
  X as XIcon
} from 'lucide-react'
import { useAppContext } from '../context/AppContext'
import { EmployeeImportDialog } from './EmployeeImportDialog'
import { ThemeToggle } from './ThemeToggle'
import { UiButton } from './ui/UiButton'
import { UiDataTable, type TableColumn } from './ui/UiDataTable'
import { UiDropdownMenu, type DropdownMenuOption } from './ui/UiDropdownMenu'
import { UiInput } from './ui/UiInput'
import { UiTag } from './ui/UiTag'
import { UiTooltip } from './ui/UiTooltip'
import type { EmployeeFilter, ViewName, Zamestnanec } from '../types/models'
import { confirmService } from '../utils/confirm'
import { MAX_PREPLATENIE } from '../utils/money'
import { formatDecimal } from '../utils/numberFormat'
import { normalizeForSearch, pluralizeSk } from '../utils/text'
import { toastService } from '../utils/toast'

export interface ViewProps {
  onSwitch: (componentName: ViewName, data?: unknown) => void
}

export function Zamestnanci({ onSwitch }: ViewProps) {
  const { getUiState, updateUiState, setCurrentEmployee: setCtxEmployee, resetSessionState } = useAppContext()

  const [currentYear] = useState(() => new Date().getFullYear())
  const [zamestnanci, setZamestnanci] = useState<Zamestnanec[]>([])
  const [search, setSearch] = useState<string>(() => getUiState().zamestnanciSearch)
  const [employeeFilter, setEmployeeFilter] = useState<EmployeeFilter>(() => getUiState().zamestnanciFilter)
  const [sortField, setSortField] = useState<string>(() => getUiState().zamestnanciSortField || 'Priezvisko')
  const [sortOrder, setSortOrder] = useState<1 | -1>(() => (getUiState().zamestnanciSortOrder === -1 ? -1 : 1))
  const [loading, setLoading] = useState(true)
  const [backupMenuOpen, setBackupMenuOpen] = useState(false)
  const [backupBusy, setBackupBusy] = useState(false)
  const [importDialogOpen, setImportDialogOpen] = useState(false)
  const [restoringId, setRestoringId] = useState<number | null>(null)

  const loadRequestIdRef = useRef(0)
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  const handleSearchChange = useCallback(
    (value: string) => {
      setSearch(value)
      updateUiState({ zamestnanciSearch: value })
    },
    [updateUiState]
  )

  const handleFilterChange = useCallback(
    (filter: EmployeeFilter) => {
      setEmployeeFilter(filter)
      updateUiState({ zamestnanciFilter: filter })
    },
    [updateUiState]
  )

  const loadZamestnanci = useCallback(async () => {
    const requestId = ++loadRequestIdRef.current
    setLoading(true)
    try {
      const list = await invoke<Zamestnanec[]>('get_zamestnanci')
      if (!mountedRef.current || requestId !== loadRequestIdRef.current) return
      setZamestnanci(list)
    } catch (error) {
      if (!mountedRef.current || requestId !== loadRequestIdRef.current) return
      toastService.add({
        severity: 'error',
        summary: 'Chyba',
        detail: 'Chyba pri načítaní zamestnancov: ' + error,
        life: 4000
      })
    } finally {
      if (mountedRef.current && requestId === loadRequestIdRef.current) {
        setLoading(false)
      }
    }
  }, [])

  useEffect(() => {
    const requestId = ++loadRequestIdRef.current
    invoke<Zamestnanec[]>('get_zamestnanci')
      .then(list => {
        if (!mountedRef.current || requestId !== loadRequestIdRef.current) return
        setZamestnanci(list)
      })
      .catch(error => {
        if (!mountedRef.current || requestId !== loadRequestIdRef.current) return
        toastService.add({
          severity: 'error',
          summary: 'Chyba',
          detail: 'Chyba pri načítaní zamestnancov: ' + error,
          life: 4000
        })
      })
      .finally(() => {
        if (mountedRef.current && requestId === loadRequestIdRef.current) {
          setLoading(false)
        }
      })
  }, [])

  const activeCount = useMemo(
    () => zamestnanci.filter(z => Number(z.Archivovany ?? 0) === 0).length,
    [zamestnanci]
  )
  const archivedCount = useMemo(
    () => zamestnanci.filter(z => Number(z.Archivovany ?? 0) !== 0).length,
    [zamestnanci]
  )

  const statusFilteredZamestnanci = useMemo(() => {
    if (employeeFilter === 'active') {
      return zamestnanci.filter(z => Number(z.Archivovany ?? 0) === 0)
    }
    if (employeeFilter === 'archived') {
      return zamestnanci.filter(z => Number(z.Archivovany ?? 0) !== 0)
    }
    return zamestnanci
  }, [zamestnanci, employeeFilter])

  const filteredZamestnanci = useMemo(() => {
    const normalizedQuery = normalizeForSearch(search)
    if (!normalizedQuery) return statusFilteredZamestnanci

    const tokens = normalizedQuery.split(' ').filter(Boolean)
    return statusFilteredZamestnanci.filter(data => {
      const fullName = normalizeForSearch(`${data.Meno ?? ''} ${data.Priezvisko ?? ''}`)
      return tokens.every(token => fullName.includes(token))
    })
  }, [statusFilteredZamestnanci, search])

  const searchCountLabel = useMemo(() => {
    if (!search.trim()) return ''
    return `${filteredZamestnanci.length} z ${statusFilteredZamestnanci.length}`
  }, [statusFilteredZamestnanci.length, filteredZamestnanci.length, search])

  const onSort = useCallback(
    (event: { sortField: string; sortOrder: 1 | -1 }) => {
      const nextField = event.sortField || 'Priezvisko'
      const nextOrder: 1 | -1 = event.sortOrder === -1 ? -1 : 1
      setSortField(nextField)
      setSortOrder(nextOrder)
      updateUiState({
        zamestnanciSortField: nextField,
        zamestnanciSortOrder: nextOrder
      })
    },
    [updateUiState]
  )

  const setCurrentEmployee = useCallback(
    (id: number | string) => {
      const zamId = Number(id)
      const found = zamestnanci.find(z => z.ID === zamId)
      setCtxEmployee(found ? { ...found } : null)
    },
    [zamestnanci, setCtxEmployee]
  )

  const archive = useCallback(
    (id: number | string) => {
      const zamId = Number(id)
      if (!Number.isInteger(zamId)) {
        toastService.add({ severity: 'error', summary: 'Chyba', detail: 'Neplatné ID zamestnanca', life: 4000 })
        return
      }

      const zam = zamestnanci.find(z => z.ID === zamId)
      const name = zam ? `${zam.Meno} ${zam.Priezvisko}` : 'zamestnanca'

      confirmService.require({
        header: 'Potvrdenie archivácie',
        message: `Naozaj archivovať ${name}? Doklady a reporty zostanú zachované iba na čítanie, kým zamestnanca neobnovíte.`,
        acceptLabel: 'Archivovať',
        rejectLabel: 'Zrušiť',
        severity: 'danger',
        accept: async () => {
          try {
            await invoke('archive_zamestnanec', { id: zamId })
            await loadZamestnanci()
            toastService.add({ severity: 'success', summary: 'OK', detail: 'Zamestnanec bol archivovaný', life: 2500 })
          } catch (error) {
            toastService.add({ severity: 'error', summary: 'Chyba', detail: 'Chyba pri archivácii: ' + error, life: 4000 })
          }
        }
      })
    },
    [zamestnanci, loadZamestnanci]
  )

  const restore = useCallback(
    async (id: number | string) => {
      const zamId = Number(id)
      if (!Number.isInteger(zamId)) {
        toastService.add({ severity: 'error', summary: 'Chyba', detail: 'Neplatné ID zamestnanca', life: 4000 })
        return
      }
      if (restoringId !== null) return

      setRestoringId(zamId)
      try {
        await invoke('restore_zamestnanec', { id: zamId })
        await loadZamestnanci()
        toastService.add({ severity: 'success', summary: 'OK', detail: 'Zamestnanec bol obnovený', life: 2500 })
      } catch (error) {
        toastService.add({ severity: 'error', summary: 'Chyba', detail: 'Chyba pri obnove: ' + error, life: 4000 })
      } finally {
        if (mountedRef.current) {
          setRestoringId(null)
        }
      }
    },
    [loadZamestnanci, restoringId]
  )

  const remove = useCallback(
    (id: number | string) => {
      const zamId = Number(id)
      if (!Number.isInteger(zamId)) {
        toastService.add({ severity: 'error', summary: 'Chyba', detail: 'Neplatné ID zamestnanca', life: 4000 })
        return
      }

      const zam = zamestnanci.find(z => z.ID === zamId)
      const name = zam ? `${zam.Meno} ${zam.Priezvisko}` : 'zamestnanca'

      confirmService.require({
        header: 'Potvrdenie odstránenia',
        message: `Naozaj natrvalo odstrániť ${name}?`,
        acceptLabel: 'Odstrániť',
        rejectLabel: 'Zrušiť',
        severity: 'danger',
        accept: async () => {
          try {
            await invoke('remove_zamestnanec', { id: zamId })
            await loadZamestnanci()
            toastService.add({ severity: 'success', summary: 'OK', detail: 'Zamestnanec bol odstránený', life: 2500 })
          } catch (error) {
            toastService.add({ severity: 'error', summary: 'Chyba', detail: 'Chyba pri odstraňovaní: ' + error, life: 4000 })
          }
        }
      })
    },
    [zamestnanci, loadZamestnanci]
  )

  const exportBackup = useCallback(async () => {
    if (backupBusy) return
    setBackupBusy(true)
    try {
      const exportedPath = await invoke<string | null>('export_backup')
      if (!exportedPath) return
      toastService.add({
        severity: 'success',
        summary: 'OK',
        detail: 'Záloha databázy bola exportovaná',
        life: 3000
      })
    } catch (error) {
      toastService.add({
        severity: 'error',
        summary: 'Chyba',
        detail: 'Chyba pri exporte zálohy: ' + error,
        life: 4000
      })
    } finally {
      if (mountedRef.current) {
        setBackupBusy(false)
      }
    }
  }, [backupBusy])

  const restoreBackup = useCallback(async () => {
    if (backupBusy) return
    setBackupBusy(true)
    try {
      const selectedFileName = await invoke<string | null>('pick_restore_backup_file')
      if (!selectedFileName) return

      confirmService.require({
        header: 'Potvrdenie obnovy databázy',
        message: `Obnovením zálohy „${selectedFileName}“ sa prepíšu aktuálne dáta (pred obnovou sa vytvorí bezpečnostná záloha). Naozaj pokračovať?`,
        acceptLabel: 'Obnoviť',
        rejectLabel: 'Zrušiť',
        severity: 'danger',
        accept: async () => {
          setBackupBusy(true)
          try {
            await invoke('restore_backup')
            resetSessionState()
            await loadZamestnanci()
            toastService.add({
              severity: 'success',
              summary: 'OK',
              detail: 'Databáza bola obnovená zo zálohy',
              life: 3500
            })
          } catch (error) {
            toastService.add({
              severity: 'error',
              summary: 'Chyba',
              detail: 'Chyba pri obnove databázy: ' + error,
              life: 4000
            })
          } finally {
            if (mountedRef.current) {
              setBackupBusy(false)
            }
          }
        }
      })
    } catch (error) {
      toastService.add({
        severity: 'error',
        summary: 'Chyba',
        detail: 'Chyba pri výbere zálohy: ' + error,
        life: 4000
      })
    } finally {
      if (mountedRef.current) {
        setBackupBusy(false)
      }
    }
  }, [backupBusy, loadZamestnanci, resetSessionState])

  const backupMenuItems = useMemo<DropdownMenuOption[]>(
    () => [
      {
        label: 'Exportovať zálohu',
        icon: <DownloadIcon className="icon" />,
        disabled: backupBusy,
        command: () => {
          void exportBackup()
        }
      },
      {
        label: 'Obnoviť zo zálohy',
        icon: <UploadIcon className="icon" />,
        destructive: true,
        separatorBefore: true,
        disabled: backupBusy,
        command: () => {
          void restoreBackup()
        }
      }
    ],
    [backupBusy, exportBackup, restoreBackup]
  )

  const handleRowClick = useCallback(
    (row: Zamestnanec) => {
      setCurrentEmployee(row.ID)
      onSwitch('Doklady', row.ID)
    },
    [setCurrentEmployee, onSwitch]
  )

  const tableColumns = useMemo<TableColumn<Zamestnanec>[]>(
    () => [
      { key: 'Meno', label: 'Meno', sortable: true, minWidth: '140px' },
      {
        key: 'Priezvisko',
        label: 'Priezvisko',
        sortable: true,
        minWidth: '170px',
        render: data => (
          <div className="surname-cell">
            <span>{data.Priezvisko}</span>
            {employeeFilter === 'all' && Number(data.Archivovany ?? 0) !== 0 && (
              <UiTag value="Archivovaný" severity="warn" />
            )}
          </div>
        )
      },
      {
        key: 'cerpanie',
        label: `Čerpanie (${currentYear})`,
        sortable: true,
        sortValue: row => (row.RekrePreplateneRok ?? 0) + (row.SportPreplateneRok ?? 0),
        minWidth: '210px',
        render: data => {
          const rekreUsed = Number(data.RekrePreplateneRok ?? 0)
          const sportUsed = Number(data.SportPreplateneRok ?? 0)
          const rekreRem = Math.max(0, MAX_PREPLATENIE - rekreUsed)
          const sportRem = Math.max(0, MAX_PREPLATENIE - sportUsed)
          return (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', fontSize: '12px' }}>
              <span
                className="table-num"
                title={`Rekreačné ${currentYear}: vyčerpané ${formatDecimal(rekreUsed)} € (zostáva ${formatDecimal(rekreRem)} €)`}
              >
                <span style={{ color: 'var(--ui-text-muted)' }}>Rekr.: </span>
                <strong>{formatDecimal(rekreUsed)} €</strong>
                <span style={{ color: 'var(--ui-text-muted)' }}> / {formatDecimal(MAX_PREPLATENIE)} €</span>
              </span>
              <span
                className="table-num"
                title={`Športové ${currentYear}: vyčerpané ${formatDecimal(sportUsed)} € (zostáva ${formatDecimal(sportRem)} €)`}
              >
                <span style={{ color: 'var(--ui-text-muted)' }}>Šport: </span>
                <strong>{formatDecimal(sportUsed)} €</strong>
                <span style={{ color: 'var(--ui-text-muted)' }}> / {formatDecimal(MAX_PREPLATENIE)} €</span>
              </span>
            </div>
          )
        }
      },
      {
        key: 'DokladyCount',
        label: 'Doklady',
        sortable: true,
        align: 'right',
        minWidth: '120px',
        render: data => {
          const docCount = Number(data.DokladyCount ?? 0)
          const pendingCount = Number(data.CakajuceCount ?? 0)
          return (
            <div style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'flex-end', gap: '6px' }}>
              <span className="table-num">{docCount}</span>
              {pendingCount > 0 && (
                <UiTag value={`${pendingCount} čak.`} severity="warn" />
              )}
            </div>
          )
        }
      },
      {
        key: 'actions',
        label: 'Akcie',
        align: 'right',
        width: '230px',
        render: data => {
          const isArchived = Number(data.Archivovany ?? 0) !== 0
          const hasVouchers = Number(data.DokladyCount ?? 0) > 0
          const isRestoring = restoringId === data.ID

          return (
            <div className="row-actions" onClick={e => e.stopPropagation()}>
              <UiTooltip text="Rekreačné doklady">
                <UiButton
                  severity="primary"
                  rounded
                  text
                  aria-label="Rekreačné doklady"
                  onClick={e => {
                    e.stopPropagation()
                    setCurrentEmployee(data.ID)
                    onSwitch('Doklady', data.ID)
                  }}
                  icon={<FileTextIcon className="icon" />}
                />
              </UiTooltip>
              <UiTooltip text="Športové doklady">
                <UiButton
                  severity="info"
                  rounded
                  text
                  aria-label="Športové doklady"
                  onClick={e => {
                    e.stopPropagation()
                    setCurrentEmployee(data.ID)
                    onSwitch('SportDoklady', data.ID)
                  }}
                  icon={<DumbbellIcon className="icon" />}
                />
              </UiTooltip>
              <UiTooltip text="Upraviť zamestnanca">
                <UiButton
                  severity="warn"
                  rounded
                  text
                  aria-label="Upraviť zamestnanca"
                  onClick={e => {
                    e.stopPropagation()
                    setCurrentEmployee(data.ID)
                    onSwitch('ZamestnanciEdit', data.ID)
                  }}
                  icon={<PencilIcon className="icon" />}
                />
              </UiTooltip>
              {isArchived ? (
                <>
                  <UiTooltip text="Obnoviť zamestnanca">
                    <UiButton
                      severity="primary"
                      rounded
                      text
                      disabled={restoringId !== null}
                      loading={isRestoring}
                      aria-label="Obnoviť zamestnanca"
                      onClick={e => {
                        e.stopPropagation()
                        void restore(data.ID)
                      }}
                      icon={<ArchiveRestoreIcon className="icon" />}
                    />
                  </UiTooltip>
                  {!hasVouchers && (
                    <UiTooltip text="Odstrániť zamestnanca">
                      <UiButton
                        severity="danger"
                        rounded
                        text
                        disabled={restoringId !== null}
                        aria-label="Odstrániť zamestnanca"
                        onClick={e => {
                          e.stopPropagation()
                          remove(data.ID)
                        }}
                        icon={<Trash2Icon className="icon" />}
                      />
                    </UiTooltip>
                  )}
                </>
              ) : hasVouchers ? (
                <UiTooltip text="Archivovať zamestnanca">
                  <UiButton
                    severity="danger"
                    rounded
                    text
                    aria-label="Archivovať zamestnanca"
                    onClick={e => {
                      e.stopPropagation()
                      archive(data.ID)
                    }}
                    icon={<ArchiveIcon className="icon" />}
                  />
                </UiTooltip>
              ) : (
                <UiTooltip text="Odstrániť zamestnanca">
                  <UiButton
                    severity="danger"
                    rounded
                    text
                    aria-label="Odstrániť zamestnanca"
                    onClick={e => {
                      e.stopPropagation()
                      remove(data.ID)
                    }}
                    icon={<Trash2Icon className="icon" />}
                  />
                </UiTooltip>
              )}
            </div>
          )
        }
      }
    ],
    [currentYear, employeeFilter, restoringId, setCurrentEmployee, onSwitch, restore, archive, remove]
  )

  const emptyStateMessage = useMemo(() => {
    if (search.trim()) {
      return `Pre výraz „${search.trim()}“ sa nenašli žiadni zamestnanci.`
    }
    if (employeeFilter === 'archived') {
      return 'V archíve nie sú žiadni zamestnanci.'
    }
    if (employeeFilter === 'active' && activeCount === 0 && archivedCount > 0) {
      const archivedWord = pluralizeSk(archivedCount, 'archivovaný zamestnanec', 'archivovaní zamestnanci', 'archivovaných zamestnancov')
      return `V zozname aktívnych zamestnancov nie sú žiadne záznamy (${archivedCount} ${archivedWord} v archíve).`
    }
    return 'Zatiaľ nie sú evidovaní žiadni zamestnanci. Kliknite na „Pridať zamestnanca“.'
  }, [search, employeeFilter, activeCount, archivedCount])

  return (
    <div className="page">
      <header className="page-header">
        <div className="controls">
          <UiButton
            className="control-button"
            label="Pridať zamestnanca"
            onClick={() => onSwitch('ZamestnanciAdd')}
            icon={<PlusIcon className="icon" />}
          />
          <UiButton
            className="control-button"
            severity="secondary"
            outlined
            label="Importovať"
            onClick={() => setImportDialogOpen(true)}
            icon={<UploadIcon className="icon" />}
          />
        </div>
        <div className="controls-right">
          <UiDropdownMenu
            open={backupMenuOpen}
            onOpenChange={setBackupMenuOpen}
            items={backupMenuItems}
            trigger={
              <UiButton
                className="control-button"
                severity="secondary"
                outlined
                disabled={backupBusy}
                loading={backupBusy}
                label="Záloha"
                icon={<DatabaseBackupIcon className="icon" />}
              />
            }
          />
          <UiButton
            className="control-button"
            severity="secondary"
            outlined
            label="Reporty"
            onClick={() => onSwitch('Reports')}
            icon={<ChartBarIcon className="icon" />}
          />
          <ThemeToggle />
        </div>
      </header>

      <main className="page-main">
        <div className="list-toolbar">
          <div className="title-group">
            <h1 className="page-title">Zamestnanci</h1>
            <div className="filter-tabs" role="group" aria-label="Filter zamestnancov">
              <UiButton
                size="small"
                severity={employeeFilter === 'active' ? 'primary' : 'secondary'}
                outlined={employeeFilter !== 'active'}
                onClick={() => handleFilterChange('active')}
              >
                {`Aktívni (${activeCount})`}
              </UiButton>
              <UiButton
                size="small"
                severity={employeeFilter === 'archived' ? 'primary' : 'secondary'}
                outlined={employeeFilter !== 'archived'}
                onClick={() => handleFilterChange('archived')}
              >
                {`Archivovaní (${archivedCount})`}
              </UiButton>
              <UiButton
                size="small"
                severity={employeeFilter === 'all' ? 'primary' : 'secondary'}
                outlined={employeeFilter !== 'all'}
                onClick={() => handleFilterChange('all')}
              >
                {`Všetci (${zamestnanci.length})`}
              </UiButton>
            </div>
            {searchCountLabel && <span className="count-badge">{searchCountLabel}</span>}
          </div>

          <div className="search-wrap">
            <div className="search-field">
              <SearchIcon className="search-icon" aria-hidden="true" />
              <UiInput
                value={search}
                onValueChange={handleSearchChange}
                placeholder="Vyhľadať podľa mena alebo priezviska"
                aria-label="Vyhľadať zamestnanca"
                className="search-input"
              />
            </div>
            {search && (
              <UiTooltip text="Vymazať vyhľadávanie">
                <UiButton
                  text
                  rounded
                  severity="secondary"
                  className="search-clear-btn"
                  aria-label="Vymazať vyhľadávanie"
                  onClick={() => handleSearchChange('')}
                  icon={<XIcon className="icon" />}
                />
              </UiTooltip>
            )}
          </div>
        </div>

        <div className="table">
          <UiDataTable
            value={filteredZamestnanci}
            columns={tableColumns}
            dataKey="ID"
            loading={loading}
            sortField={sortField}
            sortOrder={sortOrder}
            onSort={onSort}
            onRowClick={handleRowClick}
            empty={<div className="empty-state">{emptyStateMessage}</div>}
          />
        </div>
      </main>

      <EmployeeImportDialog
        open={importDialogOpen}
        onOpenChange={setImportDialogOpen}
        onImported={loadZamestnanci}
      />
    </div>
  )
}
