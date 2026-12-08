import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import {
  ArchiveRestore as ArchiveRestoreIcon,
  ArrowLeft as ArrowLeftIcon,
  CheckCircle2 as CheckCircle2Icon,
  Dumbbell as DumbbellIcon,
  FileText as FileTextIcon,
  Pencil as PencilIcon,
  Plus as PlusIcon,
  Printer as PrinterIcon,
  Trash2 as Trash2Icon
} from 'lucide-react'
import { useAppContext } from '../context/AppContext'
import { ThemeToggle } from './ThemeToggle'
import { UiButton } from './ui/UiButton'
import { UiDataTable, type TableColumn } from './ui/UiDataTable'
import { UiProgressRing } from './ui/UiProgressRing'
import { UiSelect } from './ui/UiSelect'
import { UiTag } from './ui/UiTag'
import { UiTooltip } from './ui/UiTooltip'
import { PrintPageFrame } from './ui/PrintPageFrame'
import { confirmService } from '../utils/confirm'
import { formatDate, formatDateDisplay, parseDate } from '../utils/dateFormat'
import {
  computeAnnualLimit,
  computeAnnualLimitCents,
  formatUvazokPercent,
  fromCents,
  normalizeUvazokPercent,
  toCents
} from '../utils/money'
import { formatDecimal } from '../utils/numberFormat'
import { pluralizeSk } from '../utils/text'
import { toastService } from '../utils/toast'
import type { ApprovalStatus, Doklad, RecalcPreview, Rok, ViewName, Zamestnanec } from '../types/models'

export interface DokladyProps {
  compData?: number | string
  onSwitch: (componentName: ViewName, data?: unknown) => void
}

type StatusFilter = 'all' | ApprovalStatus

function statusSeverity(status: ApprovalStatus | string): 'success' | 'warn' | 'danger' | 'secondary' {
  if (status === 'Schválené') return 'success'
  if (status === 'Čakajúce') return 'warn'
  if (status === 'Zamietnuté') return 'danger'
  return 'secondary'
}

function buildSortedYears(years: Rok[], requiredYears: number[]): Rok[] {
  const yearSet = new Set<number>(years.map(r => r.Rok))
  for (const yr of requiredYears) {
    if (Number.isInteger(yr) && yr >= 1900 && yr <= 2100) {
      yearSet.add(yr)
    }
  }
  return Array.from(yearSet)
    .sort((a, b) => b - a)
    .map(Rok => ({ Rok }))
}

function sortDokladyRows(rows: Doklad[], sortField: string, sortOrder: 1 | -1): Doklad[] {
  if (!sortField) return rows
  return [...rows].sort((a, b) => {
    let va: string | number | null | undefined
    let vb: string | number | null | undefined

    if (sortField === 'Datum') {
      va = parseDate(a.Datum)?.getTime() ?? null
      vb = parseDate(b.Datum)?.getTime() ?? null
    } else {
      va = (a as unknown as Record<string, string | number | null | undefined>)[sortField]
      vb = (b as unknown as Record<string, string | number | null | undefined>)[sortField]
    }

    const aEmpty = va === null || va === undefined || va === '' || va === '-'
    const bEmpty = vb === null || vb === undefined || vb === '' || vb === '-'
    if (aEmpty && bEmpty) return 0
    if (aEmpty) return 1
    if (bEmpty) return -1
    if (va === vb) return 0
    if (typeof va === 'number' && typeof vb === 'number') {
      return (va - vb) * sortOrder
    }
    return String(va).localeCompare(String(vb), 'sk', { numeric: true, sensitivity: 'base' }) * sortOrder
  })
}

export function Doklady({ compData, onSwitch }: DokladyProps) {
  const { getUiState, setSelectedRok, setCurrentEmployee } = useAppContext()

  const zamId = Number(compData)
  const isValidZamId = Number.isInteger(zamId)
  const scopeKey = `employee:${zamId}`

  const [zamestnanec, setZamestnanec] = useState<Partial<Zamestnanec>>({})
  const [tableData, setTableData] = useState<Doklad[]>([])
  const [rok, setRok] = useState<number>(
    () => getUiState().selectedRokByScope[scopeKey] ?? new Date().getFullYear()
  )
  const [roky, setRoky] = useState<Rok[]>(() => [{ Rok: new Date().getFullYear() }])
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [sortField, setSortField] = useState<string>('')
  const [sortOrder, setSortOrder] = useState<1 | -1>(1)
  const [loading, setLoading] = useState(true)
  const [restoring, setRestoring] = useState(false)
  const [approvingId, setApprovingId] = useState<number | null>(null)
  const [printCreatedAt, setPrintCreatedAt] = useState('')
  const [printNonce, setPrintNonce] = useState(0)

  const docsRequestIdRef = useRef(0)
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  useEffect(() => {
    if (printNonce > 0) {
      window.print()
    }
  }, [printNonce])

  useEffect(() => {
    if (isValidZamId) {
      setSelectedRok(scopeKey, rok)
    }
  }, [isValidZamId, scopeKey, rok, setSelectedRok])

  const loadYears = useCallback(async (keepCurrentRok?: number) => {
    let years: Rok[] = []
    try {
      years = await invoke<Rok[]>('get_roky')
    } catch {
      years = []
    }
    const yrNow = new Date().getFullYear()
    const required = keepCurrentRok !== undefined ? [yrNow, keepCurrentRok] : [yrNow]
    const sorted = buildSortedYears(years, required)
    if (mountedRef.current) {
      setRoky(sorted)
    }
    return sorted
  }, [])

  const loadDoklady = useCallback(
    async (targetRok: number) => {
      if (!isValidZamId) {
        setTableData([])
        setLoading(false)
        return
      }
      const requestId = ++docsRequestIdRef.current
      setLoading(true)
      try {
        const docs = await invoke<Doklad[]>('get_doklady', { zamId, rok: targetRok })
        if (!mountedRef.current || requestId !== docsRequestIdRef.current) return
        setTableData(docs)
      } catch (error) {
        if (!mountedRef.current || requestId !== docsRequestIdRef.current) return
        setTableData([])
        toastService.add({
          severity: 'error',
          summary: 'Chyba',
          detail: 'Chyba pri načítaní dokladov: ' + error,
          life: 4000
        })
      } finally {
        if (mountedRef.current && requestId === docsRequestIdRef.current) {
          setLoading(false)
        }
      }
    },
    [isValidZamId, zamId]
  )

  useEffect(() => {
    let cancelled = false
    const loadInitial = async () => {
      if (!isValidZamId) {
        toastService.add({ severity: 'error', summary: 'Chyba', detail: 'Neplatné ID zamestnanca', life: 4000 })
        setLoading(false)
        return
      }

      try {
        const emp = await invoke<Zamestnanec>('get_zamestnanec', { id: zamId })
        if (cancelled) return
        setZamestnanec(emp)
        if (emp && typeof emp.ID === 'number') {
          setCurrentEmployee({ ...emp })
        }

        let years: Rok[] = []
        try {
          years = await invoke<Rok[]>('get_roky')
        } catch {
          years = []
        }
        if (cancelled) return
        const yrNow = new Date().getFullYear()
        const savedRok = getUiState().selectedRokByScope[scopeKey]
        const sorted = buildSortedYears(years, savedRok ? [yrNow, savedRok] : [yrNow])
        setRoky(sorted)
      } catch (error) {
        if (!cancelled) {
          toastService.add({
            severity: 'error',
            summary: 'Chyba',
            detail: 'Chyba pri načítaní: ' + error,
            life: 4000
          })
          setLoading(false)
        }
      }
    }

    void loadInitial()
    return () => {
      cancelled = true
    }
  }, [isValidZamId, zamId, scopeKey, getUiState, setCurrentEmployee])

  useEffect(() => {
    if (!isValidZamId) return
    const requestId = ++docsRequestIdRef.current
    invoke<Doklad[]>('get_doklady', { zamId, rok })
      .then(docs => {
        if (!mountedRef.current || requestId !== docsRequestIdRef.current) return
        setTableData(docs)
      })
      .catch(error => {
        if (!mountedRef.current || requestId !== docsRequestIdRef.current) return
        setTableData([])
        toastService.add({
          severity: 'error',
          summary: 'Chyba',
          detail: 'Chyba pri načítaní dokladov: ' + error,
          life: 4000
        })
      })
      .finally(() => {
        if (mountedRef.current && requestId === docsRequestIdRef.current) {
          setLoading(false)
        }
      })
  }, [isValidZamId, zamId, rok])

  const statusCounts = useMemo(() => {
    let approved = 0
    let pending = 0
    let rejected = 0
    for (const doc of tableData) {
      if (doc.Schvalene === 'Schválené') approved++
      else if (doc.Schvalene === 'Čakajúce') pending++
      else if (doc.Schvalene === 'Zamietnuté') rejected++
    }
    return { all: tableData.length, approved, pending, rejected }
  }, [tableData])

  const filteredTableData = useMemo(() => {
    if (statusFilter === 'all') return tableData
    return tableData.filter(doc => doc.Schvalene === statusFilter)
  }, [tableData, statusFilter])

  const sortedPrintData = useMemo(
    () => sortDokladyRows(filteredTableData, sortField, sortOrder),
    [filteredTableData, sortField, sortOrder]
  )

  const { celkSumaSchvalene, celkPrep } = useMemo(() => {
    const approvedDocs = tableData.filter(doc => doc.Schvalene === 'Schválené')
    const approvedSumaCents = approvedDocs.reduce((sum, doc) => sum + toCents(doc.Suma), 0)
    const approvedPrepCents = approvedDocs.reduce((sum, doc) => sum + toCents(doc.Preplatene), 0)
    return {
      celkSumaSchvalene: formatDecimal(fromCents(approvedSumaCents)),
      celkPrep: formatDecimal(fromCents(approvedPrepCents))
    }
  }, [tableData])

  const employeeUvazok = normalizeUvazokPercent(zamestnanec.UvazokPercent)
  const annualLimitCents = computeAnnualLimitCents(employeeUvazok)
  const annualLimit = computeAnnualLimit(employeeUvazok)
  const moznePrep = formatDecimal(fromCents(Math.max(0, annualLimitCents - toCents(celkPrep))))
  const percent = Math.min(100, Math.max(0, Math.floor((toCents(celkPrep) / annualLimitCents) * 100)))
  const maxPreplatenieFormatted = formatDecimal(annualLimit)
  const isArchived = Number(zamestnanec?.Archivovany ?? 0) === 1

  const restoreEmployee = async () => {
    if (restoring || !isValidZamId) return
    setRestoring(true)
    try {
      await invoke('restore_zamestnanec', { id: zamId })
      const refreshed = await invoke<Zamestnanec>('get_zamestnanec', { id: zamId })
      if (!mountedRef.current) return
      setZamestnanec(refreshed)
      if (refreshed && typeof refreshed.ID === 'number') {
        setCurrentEmployee({ ...refreshed })
      }
      toastService.add({ severity: 'success', summary: 'OK', detail: 'Zamestnanec bol obnovený', life: 2500 })
    } catch (error) {
      toastService.add({
        severity: 'error',
        summary: 'Chyba',
        detail: 'Chyba pri obnove zamestnanca: ' + error,
        life: 4000
      })
    } finally {
      if (mountedRef.current) {
        setRestoring(false)
      }
    }
  }

  const promptRecalculateIfNeeded = useCallback(
    async (targetRok: number) => {
      if (!isValidZamId) return
      try {
        const preview = await invoke<RecalcPreview>('preview_recalculate_year', {
          kind: 'doklady',
          zamId,
          rok: targetRok
        })
        if (!mountedRef.current || !preview || preview.affectedCount <= 0) return

        const docWord = pluralizeSk(preview.affectedCount, 'doklad', 'doklady', 'dokladov')
        confirmService.require({
          header: 'Prepočítať zostávajúce doklady?',
          message: `Po tejto zmene je možné prepočítať ${preview.affectedCount} ${docWord} za rok ${targetRok} (${formatDecimal(preview.currentTotal)} € → ${formatDecimal(preview.recalculatedTotal)} €). Chcete ich prepočítať?`,
          acceptLabel: 'Prepočítať',
          rejectLabel: 'Ponechať pôvodné',
          severity: 'primary',
          accept: async () => {
            try {
              await invoke('recalculate_year_vouchers', {
                kind: 'doklady',
                zamId,
                rok: targetRok
              })
              await loadDoklady(targetRok)
              toastService.add({
                severity: 'success',
                summary: 'OK',
                detail: 'Zostávajúce doklady boli prepočítané',
                life: 3000
              })
            } catch (error) {
              toastService.add({
                severity: 'error',
                summary: 'Chyba',
                detail: 'Chyba pri prepočte dokladov: ' + error,
                life: 4000
              })
            }
          }
        })
      } catch {
        // Preview is best-effort; ignore if unavailable.
      }
    },
    [isValidZamId, zamId, loadDoklady]
  )

  const quickApprove = useCallback(
    async (doc: Doklad) => {
      if (isArchived || approvingId !== null) return

      const parsedDatum = parseDate(doc.Datum)
      const isoDatum = formatDate(doc.Datum)
      if (!parsedDatum || !isoDatum) {
        toastService.add({
          severity: 'warn',
          summary: 'Chýba dátum',
          detail: 'Pri schválenom doklade je povinné vyplniť dátum. Otvorte úpravu dokladu a doplňte dátum.',
          life: 4000
        })
        return
      }
      if (parsedDatum.getFullYear() !== doc.Rok) {
        toastService.add({
          severity: 'warn',
          summary: 'Nesúlad roka',
          detail: `Rok dátumu (${parsedDatum.getFullYear()}) sa musí zhodovať s rokom dokladu (${doc.Rok}). Upravte doklad.`,
          life: 4000
        })
        return
      }

      setApprovingId(doc.ID)
      try {
        await invoke('update_doklad', {
          id: doc.ID,
          suma: doc.Suma,
          datum: isoDatum,
          schvalene: 'Schválené',
          poznamka: doc.Poznamka ?? '',
          rok: doc.Rok
        })
        await loadDoklady(rok)
        toastService.add({ severity: 'success', summary: 'OK', detail: 'Doklad bol schválený', life: 2500 })
      } catch (error) {
        toastService.add({
          severity: 'error',
          summary: 'Chyba',
          detail: 'Chyba pri schvaľovaní dokladu: ' + error,
          life: 4000
        })
      } finally {
        if (mountedRef.current) {
          setApprovingId(null)
        }
      }
    },
    [isArchived, approvingId, rok, loadDoklady]
  )

  const remove = useCallback(
    (doc: Doklad) => {
      if (isArchived) return
      const dokladId = Number(doc.ID)
      if (!Number.isInteger(dokladId)) {
        toastService.add({ severity: 'error', summary: 'Chyba', detail: 'Neplatné ID dokladu', life: 4000 })
        return
      }

      confirmService.require({
        header: 'Potvrdenie odstránenia',
        message: 'Naozaj odstrániť tento doklad?',
        acceptLabel: 'Odstrániť',
        rejectLabel: 'Zrušiť',
        severity: 'danger',
        accept: async () => {
          try {
            await invoke('remove_doklad', { id: dokladId })
            await loadDoklady(rok)
            await loadYears(rok)
            toastService.add({ severity: 'success', summary: 'OK', detail: 'Doklad bol odstránený', life: 2500 })
            if (doc.Schvalene === 'Schválené') {
              await promptRecalculateIfNeeded(rok)
            }
          } catch (error) {
            toastService.add({ severity: 'error', summary: 'Chyba', detail: 'Chyba pri odstraňovaní: ' + error, life: 4000 })
          }
        }
      })
    },
    [isArchived, rok, loadDoklady, loadYears, promptRecalculateIfNeeded]
  )

  const printPdf = () => {
    if (loading || !sortedPrintData.length) return
    setPrintCreatedAt(
      new Intl.DateTimeFormat('sk-SK', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit'
      }).format(new Date())
    )
    setPrintNonce(n => n + 1)
  }

  const onSort = useCallback((event: { sortField: string; sortOrder: 1 | -1 }) => {
    setSortField(event.sortField)
    setSortOrder(event.sortOrder)
  }, [])

  const tableColumns = useMemo<TableColumn<Doklad>[]>(
    () => [
      {
        key: 'Suma',
        label: 'Suma dokladu',
        sortable: true,
        align: 'right',
        minWidth: '130px',
        render: data => <span className="table-num">{formatDecimal(data.Suma)} €</span>
      },
      {
        key: 'Datum',
        label: 'Dátum',
        sortable: true,
        sortValue: row => parseDate(row.Datum)?.getTime() ?? null,
        minWidth: '120px',
        render: data => <span className="table-num">{formatDateDisplay(data.Datum)}</span>
      },
      {
        key: 'Preplatene',
        label: 'Preplatené',
        sortable: true,
        align: 'right',
        minWidth: '120px',
        render: data => <span className="table-num">{formatDecimal(data.Preplatene)} €</span>
      },
      {
        key: 'Schvalene',
        label: 'Stav',
        sortable: true,
        minWidth: '120px',
        render: data => <UiTag value={data.Schvalene} severity={statusSeverity(data.Schvalene)} />
      },
      { key: 'Poznamka', label: 'Poznámka', minWidth: '180px' },
      {
        key: 'actions',
        label: 'Akcie',
        align: 'right',
        minWidth: '140px',
        render: data => (
          <div className="row-actions">
            {data.Schvalene === 'Čakajúce' && (
              <UiTooltip text={isArchived ? 'Archivovaný zamestnanec (iba na čítanie)' : 'Schváliť doklad'}>
                <UiButton
                  severity="primary"
                  rounded
                  text
                  disabled={isArchived || approvingId !== null}
                  loading={approvingId === data.ID}
                  aria-label="Schváliť doklad"
                  onClick={e => {
                    e.stopPropagation()
                    void quickApprove(data)
                  }}
                  icon={<CheckCircle2Icon className="icon" />}
                />
              </UiTooltip>
            )}
            <UiTooltip text={isArchived ? 'Archivovaný zamestnanec (iba na čítanie)' : 'Upraviť doklad'}>
              <UiButton
                severity="warn"
                rounded
                text
                disabled={isArchived}
                aria-label="Upraviť doklad"
                onClick={e => {
                  e.stopPropagation()
                  onSwitch('DokladyEdit', { zamId, dokladId: data.ID })
                }}
                icon={<PencilIcon className="icon" />}
              />
            </UiTooltip>
            <UiTooltip text={isArchived ? 'Archivovaný zamestnanec (iba na čítanie)' : 'Odstrániť doklad'}>
              <UiButton
                severity="danger"
                rounded
                text
                disabled={isArchived}
                aria-label="Odstrániť doklad"
                onClick={e => {
                  e.stopPropagation()
                  remove(data)
                }}
                icon={<Trash2Icon className="icon" />}
              />
            </UiTooltip>
          </div>
        )
      }
    ],
    [isArchived, approvingId, zamId, onSwitch, quickApprove, remove]
  )

  return (
    <div className="page view-vouchers has-print-view">
      <header className="page-header">
        <div className="controls">
          <UiButton
            severity="secondary"
            outlined
            label="Späť"
            onClick={() => onSwitch('Zamestnanci')}
            icon={<ArrowLeftIcon className="icon" />}
          />
          <UiButton
            label="Pridať doklad"
            disabled={isArchived || !isValidZamId}
            onClick={() => onSwitch('DokladyAdd', zamId)}
            icon={<PlusIcon className="icon" />}
          />
        </div>
        <div className="controls-right">
          <UiButton
            severity="secondary"
            outlined
            label="Tlačiť"
            disabled={loading || !sortedPrintData.length}
            onClick={printPdf}
            icon={<PrinterIcon className="icon" />}
          />
          <ThemeToggle />
        </div>
      </header>

      <main className="page-main">
        {isArchived && (
          <div className="archived-banner" role="status">
            <span>
              Tento zamestnanec je archivovaný. Doklady sú iba na čítanie – pridávanie, úprava a odstraňovanie sú zablokované, kým zamestnanca neobnovíte.
            </span>
            <UiButton
              size="small"
              severity="secondary"
              outlined
              disabled={restoring}
              loading={restoring}
              label="Obnoviť zamestnanca"
              onClick={() => void restoreEmployee()}
              icon={<ArchiveRestoreIcon className="icon" />}
            />
          </div>
        )}

        <div className="summary-grid">
          <div className="dashboard">
            <div className="employee-header">
              <h1 className="employee-name">
                {zamestnanec.Meno} {zamestnanec.Priezvisko}
              </h1>
              {employeeUvazok < 100 && (
                <span className="uvazok-badge" title={`Úväzok: ${formatUvazokPercent(employeeUvazok)}`}>
                  {formatUvazokPercent(employeeUvazok)}
                </span>
              )}
              <span className="page-badge badge-rekreacia">
                <FileTextIcon className="badge-icon" /> Rekreačné
              </span>
            </div>
            <div className="stat-row">
              <div className="label">Suma schválených dokladov:</div>
              <div className="value">{celkSumaSchvalene} €</div>
            </div>
            <div className="stat-row">
              <div className="label">Celkovo preplatené (schválené):</div>
              <div className="value">{celkPrep} €</div>
            </div>
            <div className="stat-row">
              <div className="label">Možné preplatiť:</div>
              <div className="value">{moznePrep} €</div>
            </div>
          </div>

          <div className="dashboard dashboard-right">
            <div className="progress-wrap">
              <UiProgressRing value={percent} size={110} ariaLabel={`Vyčerpanie ročného limitu rekreačných poukazov: ${percent} %`} />
              <div className="progress">
                {celkPrep} / {maxPreplatenieFormatted} €
              </div>
            </div>
          </div>
        </div>

        <div className="filter-bar">
          <div className="filter-bar-left" style={{ flexWrap: 'wrap' }}>
            <label className="filter-label" htmlFor="rok-filter">
              Rok:
            </label>
            <div className="year-select">
              <UiSelect
                inputId="rok-filter"
                value={rok}
                onValueChange={val => {
                  setLoading(true)
                  setRok(Number(val))
                }}
                options={roky}
                optionLabel="Rok"
                optionValue="Rok"
              />
            </div>

            <div className="filter-tabs" role="group" aria-label="Filter podľa stavu">
              <UiButton
                size="small"
                severity={statusFilter === 'all' ? 'primary' : 'secondary'}
                outlined={statusFilter !== 'all'}
                onClick={() => setStatusFilter('all')}
              >
                {`Všetky (${statusCounts.all})`}
              </UiButton>
              <UiButton
                size="small"
                severity={statusFilter === 'Schválené' ? 'primary' : 'secondary'}
                outlined={statusFilter !== 'Schválené'}
                onClick={() => setStatusFilter('Schválené')}
              >
                {`Schválené (${statusCounts.approved})`}
              </UiButton>
              <UiButton
                size="small"
                severity={statusFilter === 'Čakajúce' ? 'primary' : 'secondary'}
                outlined={statusFilter !== 'Čakajúce'}
                onClick={() => setStatusFilter('Čakajúce')}
              >
                {`Čakajúce (${statusCounts.pending})`}
              </UiButton>
              <UiButton
                size="small"
                severity={statusFilter === 'Zamietnuté' ? 'primary' : 'secondary'}
                outlined={statusFilter !== 'Zamietnuté'}
                onClick={() => setStatusFilter('Zamietnuté')}
              >
                {`Zamietnuté (${statusCounts.rejected})`}
              </UiButton>
            </div>
          </div>

          <div className="filter-bar-right" role="group" aria-label="Typ dokladov">
            <UiButton size="small" label="Rekreačné" aria-current="page" icon={<FileTextIcon className="icon" />} />
            <UiButton
              size="small"
              severity="secondary"
              outlined
              label="Športové"
              onClick={() => onSwitch('SportDoklady', zamId)}
              icon={<DumbbellIcon className="icon" />}
            />
          </div>
        </div>

        <div className="table">
          <UiDataTable
            value={filteredTableData}
            columns={tableColumns}
            dataKey="ID"
            loading={loading}
            sortField={sortField}
            sortOrder={sortOrder}
            onSort={onSort}
            empty={
              <div className="empty-state">
                {statusFilter === 'all'
                  ? `Žiadne doklady za rok ${rok}.`
                  : `Žiadne doklady v stave „${statusFilter}“ za rok ${rok}.`}
              </div>
            }
          />
        </div>
      </main>

      <PrintPageFrame>
        <div className="print-header">
          <div className="print-title">Rekreačné poukazy – doklady</div>
          <div className="print-meta">
            <div>
              <strong>Zamestnanec:</strong> {zamestnanec.Meno} {zamestnanec.Priezvisko}
              {employeeUvazok < 100 ? ` (úväzok ${formatUvazokPercent(employeeUvazok)})` : ''}
            </div>
            <div>
              <strong>Rok:</strong> {rok}
            </div>
            <div>
              <strong>Vytvorené:</strong> {printCreatedAt}
            </div>
          </div>
        </div>

        <div className="print-summary">
          <div>
            <strong>Suma schválených dokladov:</strong> {celkSumaSchvalene} €
          </div>
          <div>
            <strong>Celkovo preplatené (schválené):</strong> {celkPrep} €
          </div>
          <div>
            <strong>Možné preplatiť:</strong> {moznePrep} €
          </div>
        </div>

        <table className="print-table">
          <thead>
            <tr>
              <th style={{ width: '16%' }}>Suma dokladu</th>
              <th style={{ width: '16%' }}>Dátum</th>
              <th style={{ width: '16%' }}>Preplatené</th>
              <th style={{ width: '16%' }}>Stav</th>
              <th>Poznámka</th>
            </tr>
          </thead>
          <tbody>
            {sortedPrintData.map(doc => (
              <tr key={doc.ID}>
                <td className="num">{formatDecimal(doc.Suma)} €</td>
                <td>{formatDateDisplay(doc.Datum)}</td>
                <td className="num">{formatDecimal(doc.Preplatene)} €</td>
                <td>{doc.Schvalene}</td>
                <td className="note">{doc.Poznamka}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </PrintPageFrame>
    </div>
  )
}
