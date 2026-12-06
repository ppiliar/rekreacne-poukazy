import { useCallback, useEffect, useMemo, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { open, save } from '@tauri-apps/plugin-dialog'
import {
  Archive as ArchiveIcon,
  ArchiveRestore as ArchiveRestoreIcon,
  ChartBar as ChartBarIcon,
  DatabaseBackup as DatabaseBackupIcon,
  Dumbbell as DumbbellIcon,
  FileText as FileTextIcon,
  Pencil as PencilIcon,
  Plus as PlusIcon,
  Search as SearchIcon,
  Trash2 as Trash2Icon,
  X as XIcon
} from 'lucide-react'
import { useAppContext } from '../context/AppContext'
import { ThemeToggle } from './ThemeToggle'
import { UiButton } from './ui/UiButton'
import { UiDataTable, type TableColumn } from './ui/UiDataTable'
import { UiDropdownMenu, type DropdownMenuOption } from './ui/UiDropdownMenu'
import { UiInput } from './ui/UiInput'
import { UiTag } from './ui/UiTag'
import { UiTooltip } from './ui/UiTooltip'
import type { EmployeeFilter, ViewName, Zamestnanec } from '../types/models'
import { confirmService } from '../utils/confirm'
import { formatDate } from '../utils/dateFormat'
import { normalizeForSearch, pluralizeSk } from '../utils/text'
import { toastService } from '../utils/toast'

export interface ViewProps {
  onSwitch: (componentName: ViewName, data?: unknown) => void
}

export function Zamestnanci({ onSwitch }: ViewProps) {
  const { getUiState, updateUiState, setCurrentEmployee: setCtxEmployee } = useAppContext()

  const [zamestnanci, setZamestnanci] = useState<Zamestnanec[]>([])
  const [search, setSearch] = useState<string>(() => getUiState().zamestnanciSearch)
  const [employeeFilter, setEmployeeFilter] = useState<EmployeeFilter>(() => getUiState().zamestnanciFilter)
  const [sortField, setSortField] = useState<string>(() => getUiState().zamestnanciSortField || 'Priezvisko')
  const [sortOrder, setSortOrder] = useState<number>(() => getUiState().zamestnanciSortOrder || 1)
  const [loading, setLoading] = useState(true)
  const [backupMenuOpen, setBackupMenuOpen] = useState(false)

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
    setLoading(true)
    try {
      const list = await invoke<Zamestnanec[]>('get_zamestnanci')
      setZamestnanci(list)
    } catch (error) {
      toastService.add({
        severity: 'error',
        summary: 'Chyba',
        detail: 'Chyba pri načítaní zamestnancov: ' + error,
        life: 4000
      })
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    invoke<Zamestnanec[]>('get_zamestnanci')
      .then(list => {
        if (!cancelled) {
          setZamestnanci(list)
        }
      })
      .catch(error => {
        if (!cancelled) {
          toastService.add({
            severity: 'error',
            summary: 'Chyba',
            detail: 'Chyba pri načítaní zamestnancov: ' + error,
            life: 4000
          })
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false)
        }
      })

    return () => {
      cancelled = true
    }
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

  const countLabel = useMemo(() => {
    const total = statusFilteredZamestnanci.length
    const filtered = filteredZamestnanci.length
    if (search.trim()) {
      return `${filtered} z ${total}`
    }
    return `${total} ${pluralizeSk(total, 'zamestnanec', 'zamestnanci', 'zamestnancov')}`
  }, [statusFilteredZamestnanci.length, filteredZamestnanci.length, search])

  const onSort = useCallback(
    (event: { sortField: string; sortOrder: number }) => {
      const nextField = event.sortField || 'Priezvisko'
      const nextOrder = event.sortOrder || 1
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
        message: `Naozaj archivovať ${name}? Doklady a reporty zostanú zachované, ale nebude možné pridávať nové doklady.`,
        acceptLabel: 'Archivovať',
        rejectLabel: 'Zrušiť',
        acceptClass: 'p-button-danger',
        rejectClass: 'p-button-secondary',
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

      try {
        await invoke('restore_zamestnanec', { id: zamId })
        await loadZamestnanci()
        toastService.add({ severity: 'success', summary: 'OK', detail: 'Zamestnanec bol obnovený', life: 2500 })
      } catch (error) {
        toastService.add({ severity: 'error', summary: 'Chyba', detail: 'Chyba pri obnove: ' + error, life: 4000 })
      }
    },
    [loadZamestnanci]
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
        header: 'Potvrdenie',
        message: `Naozaj natrvalo odstrániť ${name}?`,
        acceptLabel: 'Áno',
        rejectLabel: 'Nie',
        acceptClass: 'p-button-danger',
        rejectClass: 'p-button-secondary',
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
    try {
      const today = formatDate(new Date()) || 'zaloha'
      const destPath = await save({
        title: 'Exportovať zálohu databázy',
        defaultPath: `rekredb-zaloha-${today}.db`,
        filters: [{ name: 'SQLite databáza', extensions: ['db'] }]
      })
      if (!destPath) return

      await invoke('export_backup', { destPath })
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
    }
  }, [])

  const restoreBackup = useCallback(async () => {
    try {
      const selected = await open({
        title: 'Vybrať zálohu databázy na obnovu',
        multiple: false,
        directory: false,
        filters: [{ name: 'SQLite databáza', extensions: ['db'] }]
      })
      if (!selected || Array.isArray(selected)) return

      const sourcePath = selected
      confirmService.require({
        header: 'Potvrdenie obnovy databázy',
        message:
          'Obnovením zálohy sa prepíšu aktuálne dáta (pred obnovou sa vytvorí bezpečnostná záloha). Naozaj pokračovať?',
        acceptLabel: 'Obnoviť',
        rejectLabel: 'Zrušiť',
        acceptClass: 'p-button-danger',
        rejectClass: 'p-button-secondary',
        accept: async () => {
          try {
            await invoke('restore_backup', { sourcePath })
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
    }
  }, [loadZamestnanci])

  const backupMenuItems = useMemo<DropdownMenuOption[]>(
    () => [
      {
        label: 'Exportovať zálohu',
        command: () => {
          void exportBackup()
        }
      },
      {
        label: 'Obnoviť zo zálohy',
        command: () => {
          void restoreBackup()
        }
      }
    ],
    [exportBackup, restoreBackup]
  )

  const tableColumns = useMemo<TableColumn<Zamestnanec>[]>(
    () => [
      { key: 'Meno', label: 'Meno', sortable: true, width: '220px' },
      {
        key: 'Priezvisko',
        label: 'Priezvisko',
        sortable: true,
        width: '240px',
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
        key: 'actions',
        label: 'Akcie',
        align: 'right',
        width: '220px',
        render: data => (
          <div className="row-actions">
            <UiTooltip text="Rekreačné doklady">
              <UiButton
                severity="primary"
                rounded
                text
                aria-label="Rekreačné doklady"
                onClick={() => {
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
                onClick={() => {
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
                onClick={() => {
                  setCurrentEmployee(data.ID)
                  onSwitch('ZamestnanciEdit', data.ID)
                }}
                icon={<PencilIcon className="icon" />}
              />
            </UiTooltip>
            {Number(data.Archivovany ?? 0) !== 0 ? (
              <UiTooltip text="Obnoviť zamestnanca">
                <UiButton
                  severity="primary"
                  rounded
                  text
                  aria-label="Obnoviť zamestnanca"
                  onClick={() => void restore(data.ID)}
                  icon={<ArchiveRestoreIcon className="icon" />}
                />
              </UiTooltip>
            ) : Number(data.DokladyCount ?? 0) > 0 ? (
              <UiTooltip text="Archivovať zamestnanca">
                <UiButton
                  severity="danger"
                  rounded
                  text
                  aria-label="Archivovať zamestnanca"
                  onClick={() => archive(data.ID)}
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
                  onClick={() => remove(data.ID)}
                  icon={<Trash2Icon className="icon" />}
                />
              </UiTooltip>
            )}
          </div>
        )
      }
    ],
    [employeeFilter, setCurrentEmployee, onSwitch, restore, archive, remove]
  )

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
            {search.trim() && <span className="count-badge">{countLabel}</span>}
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
            empty={
              <div className="empty-state">
                {search.trim()
                  ? `Pre výraz „${search.trim()}“ sa nenašli žiadni zamestnanci.`
                  : employeeFilter === 'archived'
                    ? 'V archíve nie sú žiadni zamestnanci.'
                    : 'Zatiaľ nie sú evidovaní žiadni zamestnanci. Kliknite na „Pridať zamestnanca“.'}
              </div>
            }
          />
        </div>
      </main>
    </div>
  )
}
