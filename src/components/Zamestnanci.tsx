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
import { UiSelect } from './ui/UiSelect'
import { UiTag } from './ui/UiTag'
import { UiTooltip } from './ui/UiTooltip'
import type { EmployeeFilter, Rok, ViewName, Zamestnanec } from '../types/models'
import { confirmService } from '../utils/confirm'
import { computeAnnualLimit, formatUvazokPercent, normalizeUvazokPercent } from '../utils/money'
import { formatDecimal } from '../utils/numberFormat'
import { normalizeForSearch, pluralizeSk } from '../utils/text'
import { toastService } from '../utils/toast'

export interface ViewProps {
  onSwitch: (componentName: ViewName, data?: unknown) => void
}

function buildSortedYears(years: number[]): Rok[] {
  const yearSet = new Set<number>()
  for (const yr of years) {
    if (Number.isInteger(yr) && yr >= 1900 && yr <= 2100) {
      yearSet.add(yr)
    }
  }
  return Array.from(yearSet)
    .sort((a, b) => b - a)
    .map(Rok => ({ Rok }))
}

export function Zamestnanci({ onSwitch }: ViewProps) {
  const {
    getUiState,
    updateUiState,
    setCurrentEmployee: setCtxEmployee,
    setSelectedRok,
    resetSessionState
  } = useAppContext()

  const [currentYear] = useState(() => new Date().getFullYear())
  const [selectedRok, setSelectedRokState] = useState<number>(() => getUiState().zamestnanciRok)
  const [onlyPending, setOnlyPending] = useState<boolean>(() => getUiState().zamestnanciOnlyPending)
  const [roky, setRoky] = useState<Rok[]>(() => buildSortedYears([currentYear, getUiState().zamestnanciRok]))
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
  const metaRequestIdRef = useRef(0)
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

  const handleRokChange = useCallback(
    (nextRok: number) => {
      if (!Number.isInteger(nextRok) || nextRok === selectedRok) return
      setLoading(true)
      setSelectedRokState(nextRok)
      updateUiState({ zamestnanciRok: nextRok })
      setRoky(prev => buildSortedYears([...prev.map(r => r.Rok), currentYear, nextRok]))
    },
    [selectedRok, currentYear, updateUiState]
  )

  const handleToggleOnlyPending = useCallback(() => {
    const next = !onlyPending
    setOnlyPending(next)
    updateUiState({ zamestnanciOnlyPending: next })
  }, [onlyPending, updateUiState])

  const handleClearOnlyPending = useCallback(() => {
    setOnlyPending(false)
    updateUiState({ zamestnanciOnlyPending: false })
  }, [updateUiState])

  const loadRoky = useCallback(
    async (ensureRok?: number) => {
      const requestId = ++metaRequestIdRef.current
      const [dokladyRoky, sportRoky] = await Promise.all([
        invoke<Rok[]>('get_roky').catch(() => [] as Rok[]),
        invoke<Rok[]>('get_sport_roky').catch(() => [] as Rok[])
      ])
      if (!mountedRef.current || requestId !== metaRequestIdRef.current) return

      const allYears = [
        currentYear,
        ensureRok ?? getUiState().zamestnanciRok,
        ...(Array.isArray(dokladyRoky) ? dokladyRoky.map(r => r.Rok) : []),
        ...(Array.isArray(sportRoky) ? sportRoky.map(r => r.Rok) : [])
      ]
      setRoky(buildSortedYears(allYears))
    },
    [currentYear, getUiState]
  )

  const loadZamestnanci = useCallback(
    async (targetRok?: number) => {
      const rokToLoad = targetRok ?? selectedRok
      const requestId = ++loadRequestIdRef.current
      setLoading(true)
      try {
        const list = await invoke<Zamestnanec[]>('get_zamestnanci', { rok: rokToLoad })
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
    },
    [selectedRok]
  )

  const refreshAll = useCallback(
    async (targetRok?: number) => {
      await Promise.all([loadZamestnanci(targetRok), loadRoky(targetRok)])
    },
    [loadZamestnanci, loadRoky]
  )

  useEffect(() => {
    const requestId = ++metaRequestIdRef.current
    Promise.all([
      invoke<Rok[]>('get_roky').catch(() => [] as Rok[]),
      invoke<Rok[]>('get_sport_roky').catch(() => [] as Rok[])
    ])
      .then(([dokladyRoky, sportRoky]) => {
        if (!mountedRef.current || requestId !== metaRequestIdRef.current) return
        const allYears = [
          currentYear,
          getUiState().zamestnanciRok,
          ...(Array.isArray(dokladyRoky) ? dokladyRoky.map(r => r.Rok) : []),
          ...(Array.isArray(sportRoky) ? sportRoky.map(r => r.Rok) : [])
        ]
        setRoky(buildSortedYears(allYears))
      })
      .catch(() => {})
  }, [currentYear, getUiState])

  useEffect(() => {
    const requestId = ++loadRequestIdRef.current
    invoke<Zamestnanec[]>('get_zamestnanci', { rok: selectedRok })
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
  }, [selectedRok])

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

  const pendingEmployeesCount = useMemo(
    () => statusFilteredZamestnanci.filter(z => Number(z.CakajuceCount ?? 0) > 0).length,
    [statusFilteredZamestnanci]
  )

  const pendingFilteredZamestnanci = useMemo(() => {
    if (!onlyPending) return statusFilteredZamestnanci
    return statusFilteredZamestnanci.filter(z => Number(z.CakajuceCount ?? 0) > 0)
  }, [statusFilteredZamestnanci, onlyPending])

  const filteredZamestnanci = useMemo(() => {
    const normalizedQuery = normalizeForSearch(search)
    if (!normalizedQuery) return pendingFilteredZamestnanci

    const tokens = normalizedQuery.split(' ').filter(Boolean)
    return pendingFilteredZamestnanci.filter(data => {
      const fullName = normalizeForSearch(`${data.Meno ?? ''} ${data.Priezvisko ?? ''}`)
      return tokens.every(token => fullName.includes(token))
    })
  }, [pendingFilteredZamestnanci, search])

  const searchCountLabel = useMemo(() => {
    if (!search.trim()) return ''
    return `${filteredZamestnanci.length} z ${pendingFilteredZamestnanci.length}`
  }, [pendingFilteredZamestnanci.length, filteredZamestnanci.length, search])

  const statusFilterOptions = useMemo(
    () => [
      { label: `Aktívni (${activeCount})`, value: 'active' as EmployeeFilter },
      { label: `Archivovaní (${archivedCount})`, value: 'archived' as EmployeeFilter },
      { label: `Všetci (${zamestnanci.length})`, value: 'all' as EmployeeFilter }
    ],
    [activeCount, archivedCount, zamestnanci.length]
  )

  const pendingChipClassName = [
    'pending-filter-chip',
    pendingEmployeesCount > 0 ? 'pending-filter-chip--has-pending' : '',
    onlyPending ? 'pending-filter-chip--active' : ''
  ]
    .filter(Boolean)
    .join(' ')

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

  const openEmployeeVouchers = useCallback(
    (id: number | string, view: 'Doklady' | 'SportDoklady') => {
      const zamId = Number(id)
      setCurrentEmployee(zamId)
      if (Number.isInteger(zamId)) {
        setSelectedRok(`employee:${zamId}`, selectedRok)
      }
      onSwitch(view, zamId)
    },
    [setCurrentEmployee, setSelectedRok, selectedRok, onSwitch]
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
            await refreshAll()
            toastService.add({ severity: 'success', summary: 'OK', detail: 'Zamestnanec bol archivovaný', life: 2500 })
          } catch (error) {
            toastService.add({ severity: 'error', summary: 'Chyba', detail: 'Chyba pri archivácii: ' + error, life: 4000 })
          }
        }
      })
    },
    [zamestnanci, refreshAll]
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
        await refreshAll()
        toastService.add({ severity: 'success', summary: 'OK', detail: 'Zamestnanec bol obnovený', life: 2500 })
      } catch (error) {
        toastService.add({ severity: 'error', summary: 'Chyba', detail: 'Chyba pri obnove: ' + error, life: 4000 })
      } finally {
        if (mountedRef.current) {
          setRestoringId(null)
        }
      }
    },
    [refreshAll, restoringId]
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
            await refreshAll()
            toastService.add({ severity: 'success', summary: 'OK', detail: 'Zamestnanec bol odstránený', life: 2500 })
          } catch (error) {
            toastService.add({ severity: 'error', summary: 'Chyba', detail: 'Chyba pri odstraňovaní: ' + error, life: 4000 })
          }
        }
      })
    },
    [zamestnanci, refreshAll]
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
            setSelectedRokState(currentYear)
            setOnlyPending(false)
            setSearch('')
            setEmployeeFilter('active')
            await refreshAll(currentYear)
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
  }, [backupBusy, currentYear, refreshAll, resetSessionState])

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
      openEmployeeVouchers(row.ID, 'Doklady')
    },
    [openEmployeeVouchers]
  )

  const tableColumns = useMemo<TableColumn<Zamestnanec>[]>(
    () => [
      { key: 'Meno', label: 'Meno', sortable: true, minWidth: '140px' },
      {
        key: 'Priezvisko',
        label: 'Priezvisko',
        sortable: true,
        minWidth: '170px',
        render: data => {
          const normalizedUvazok = normalizeUvazokPercent(data.UvazokPercent)
          return (
            <div className="surname-cell">
              <span>{data.Priezvisko}</span>
              {normalizedUvazok < 100 && (
                <span className="uvazok-badge" title={`Úväzok: ${formatUvazokPercent(normalizedUvazok)}`}>
                  {formatUvazokPercent(normalizedUvazok)}
                </span>
              )}
              {employeeFilter === 'all' && Number(data.Archivovany ?? 0) !== 0 && (
                <UiTag value="Archivovaný" severity="warn" />
              )}
            </div>
          )
        }
      },
      {
        key: 'cerpanie',
        label: `Čerpanie (${selectedRok})`,
        sortable: true,
        sortValue: row => (row.RekrePreplateneRok ?? 0) + (row.SportPreplateneRok ?? 0),
        minWidth: '210px',
        render: data => {
          const annualLimit = computeAnnualLimit(data.UvazokPercent)
          const rekreUsed = Number(data.RekrePreplateneRok ?? 0)
          const sportUsed = Number(data.SportPreplateneRok ?? 0)
          const rekreRem = Math.max(0, annualLimit - rekreUsed)
          const sportRem = Math.max(0, annualLimit - sportUsed)
          return (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', fontSize: '12px' }}>
              <span
                className="table-num"
                title={`Rekreačné ${selectedRok}: vyčerpané ${formatDecimal(rekreUsed)} € (zostáva ${formatDecimal(rekreRem)} €)`}
              >
                <span style={{ color: 'var(--ui-text-muted)' }}>Rekr.: </span>
                <strong>{formatDecimal(rekreUsed)} €</strong>
                <span style={{ color: 'var(--ui-text-muted)' }}> / {formatDecimal(annualLimit)} €</span>
              </span>
              <span
                className="table-num"
                title={`Športové ${selectedRok}: vyčerpané ${formatDecimal(sportUsed)} € (zostáva ${formatDecimal(sportRem)} €)`}
              >
                <span style={{ color: 'var(--ui-text-muted)' }}>Šport: </span>
                <strong>{formatDecimal(sportUsed)} €</strong>
                <span style={{ color: 'var(--ui-text-muted)' }}> / {formatDecimal(annualLimit)} €</span>
              </span>
            </div>
          )
        }
      },
      {
        key: 'DokladyCountRok',
        label: `Doklady (${selectedRok})`,
        sortable: true,
        sortValue: row => Number(row.DokladyCountRok ?? 0),
        align: 'right',
        minWidth: '140px',
        render: data => {
          const yearDocCount = Number(data.DokladyCountRok ?? 0)
          const pendingCount = Number(data.CakajuceCount ?? 0)
          return (
            <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'flex-end', gap: '6px' }}>
              <span className="table-num">{yearDocCount}</span>
              {pendingCount > 0 && <UiTag value={`${pendingCount} čak.`} severity="warn" />}
            </span>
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
                    openEmployeeVouchers(data.ID, 'Doklady')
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
                    openEmployeeVouchers(data.ID, 'SportDoklady')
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
    [selectedRok, employeeFilter, restoringId, openEmployeeVouchers, setCurrentEmployee, onSwitch, restore, archive, remove]
  )

  const emptyStateNode = useMemo(() => {
    if (search.trim()) {
      return <div className="empty-state">{`Pre výraz „${search.trim()}“ sa nenašli žiadni zamestnanci.`}</div>
    }
    if (onlyPending) {
      return (
        <div className="empty-state" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '10px' }}>
          <span>{`V roku ${selectedRok} nie sú žiadni zamestnanci s čakajúcimi dokladmi.`}</span>
          <UiButton size="small" severity="secondary" outlined onClick={handleClearOnlyPending}>
            Zobraziť všetkých
          </UiButton>
        </div>
      )
    }
    if (employeeFilter === 'archived') {
      return <div className="empty-state">V archíve nie sú žiadni zamestnanci.</div>
    }
    if (employeeFilter === 'active' && activeCount === 0 && archivedCount > 0) {
      const archivedWord = pluralizeSk(archivedCount, 'archivovaný zamestnanec', 'archivovaní zamestnanci', 'archivovaných zamestnancov')
      return (
        <div className="empty-state">
          {`V zozname aktívnych zamestnancov nie sú žiadne záznamy (${archivedCount} ${archivedWord} v archíve).`}
        </div>
      )
    }
    return <div className="empty-state">Zatiaľ nie sú evidovaní žiadni zamestnanci. Kliknite na „Pridať zamestnanca“.</div>
  }, [search, onlyPending, selectedRok, handleClearOnlyPending, employeeFilter, activeCount, archivedCount])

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
        <div className="zamestnanci-heading-row">
          <div className="title-group">
            <h1 className="page-title">Zamestnanci</h1>
            {searchCountLabel && <span className="count-badge">{searchCountLabel}</span>}
          </div>

          <div className="zamestnanci-year-filter">
            <label className="filter-label" htmlFor="zamestnanci-rok-filter">
              Rok:
            </label>
            <div className="zamestnanci-year-select">
              <UiSelect
                inputId="zamestnanci-rok-filter"
                value={selectedRok}
                onValueChange={val => handleRokChange(Number(val))}
                options={roky}
                optionLabel="Rok"
                optionValue="Rok"
              />
            </div>
          </div>
        </div>

        <div className="zamestnanci-filter-bar">
          <div className="search-wrap">
            <div className="search-field">
              <SearchIcon className="search-icon" aria-hidden="true" />
              <UiInput
                value={search}
                onValueChange={handleSearchChange}
                placeholder="Hľadať zamestnanca..."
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

          <div className="zamestnanci-status-select">
            <UiSelect
              inputId="zamestnanci-status-filter"
              aria-label="Filter zamestnancov"
              value={employeeFilter}
              onValueChange={val => handleFilterChange(val as EmployeeFilter)}
              options={statusFilterOptions}
              optionLabel="label"
              optionValue="value"
            />
          </div>

          <UiButton
            severity="secondary"
            outlined={!onlyPending}
            aria-pressed={onlyPending}
            className={pendingChipClassName}
            onClick={handleToggleOnlyPending}
          >
            {pendingEmployeesCount > 0 ? (
              <>
                <span className="pending-filter-dot" aria-hidden="true" />
                <span>Len čakajúce</span>{' '}
                <span className="pending-filter-count">{pendingEmployeesCount}</span>
              </>
            ) : (
              'Len čakajúce'
            )}
          </UiButton>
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
            empty={emptyStateNode}
          />
        </div>
      </main>

      <EmployeeImportDialog
        open={importDialogOpen}
        onOpenChange={setImportDialogOpen}
        onImported={() => refreshAll()}
      />
    </div>
  )
}
