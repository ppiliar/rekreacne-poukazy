import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { ArrowLeft as ArrowLeftIcon, FileSpreadsheet as FileSpreadsheetIcon, Printer as PrinterIcon } from 'lucide-react'
import { useAppContext } from '../context/AppContext'
import { ThemeToggle } from './ThemeToggle'
import { UiButton } from './ui/UiButton'
import { UiDataTable, type TableColumn } from './ui/UiDataTable'
import { UiSelect } from './ui/UiSelect'
import { PrintPageFrame } from './ui/PrintPageFrame'
import { fromCents, toCents } from '../utils/money'
import { formatDecimal } from '../utils/numberFormat'
import { pluralizeSk } from '../utils/text'
import { toastService } from '../utils/toast'
import type { ReportRow, ReportsFilterState, Rok, ViewName } from '../types/models'

export interface ReportsProps {
  onSwitch: (componentName: ViewName, data?: unknown) => void
}

type ReportDocType = ReportsFilterState['docType']
type ReportPeriodType = ReportsFilterState['periodType']

const docTypeOptions: Array<{ label: string; value: ReportDocType }> = [
  { label: 'Rekreačné doklady', value: 'doklady' },
  { label: 'Športové doklady', value: 'sport' }
]

const periodTypeOptions: Array<{ label: string; value: ReportPeriodType }> = [
  { label: 'Ročný', value: 'year' },
  { label: 'Mesačný', value: 'month' }
]

const mesiace: Array<{ label: string; value: number }> = [
  { label: 'Január', value: 1 },
  { label: 'Február', value: 2 },
  { label: 'Marec', value: 3 },
  { label: 'Apríl', value: 4 },
  { label: 'Máj', value: 5 },
  { label: 'Jún', value: 6 },
  { label: 'Júl', value: 7 },
  { label: 'August', value: 8 },
  { label: 'September', value: 9 },
  { label: 'Október', value: 10 },
  { label: 'November', value: 11 },
  { label: 'December', value: 12 }
]

const tableColumns: TableColumn<ReportRow>[] = [
  { key: 'Priezvisko', label: 'Priezvisko', sortable: true, minWidth: '180px' },
  { key: 'Meno', label: 'Meno', sortable: true, minWidth: '180px' },
  {
    key: 'TotalPreplatene',
    label: 'Preplatené',
    sortable: true,
    align: 'right',
    minWidth: '140px',
    render: data => <span className="table-num">{formatDecimal(data.TotalPreplatene)} €</span>
  },
  {
    key: 'DokladyCount',
    label: 'Počet dokladov',
    sortable: true,
    align: 'right',
    minWidth: '150px',
    render: data => <span className="table-num">{data.DokladyCount}</span>
  }
]

function sortReportRows(rows: ReportRow[], sortField: string, sortOrder: 1 | -1): ReportRow[] {
  if (!sortField) return rows
  return [...rows].sort((a, b) => {
    const va = (a as unknown as Record<string, string | number | null | undefined>)[sortField]
    const vb = (b as unknown as Record<string, string | number | null | undefined>)[sortField]

    const aEmpty = va === null || va === undefined || va === ''
    const bEmpty = vb === null || vb === undefined || vb === ''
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

export function Reports({ onSwitch }: ReportsProps) {
  const { reportsFilter, setReportsFilter, setSelectedRok } = useAppContext()

  const [defaultYear] = useState(() => new Date().getFullYear())
  const [initialized, setInitialized] = useState(false)
  const [loading, setLoading] = useState(true)
  const [roky, setRoky] = useState<Rok[]>(() => [{ Rok: defaultYear }])
  const [reportData, setReportData] = useState<ReportRow[]>([])
  const [reportGenerated, setReportGenerated] = useState(false)
  const [excludedCount, setExcludedCount] = useState(0)
  const [sortField, setSortField] = useState<string>('')
  const [sortOrder, setSortOrder] = useState<1 | -1>(1)
  const [exportingExcel, setExportingExcel] = useState(false)
  const [printCreatedAt, setPrintCreatedAt] = useState('')
  const [printNonce, setPrintNonce] = useState(0)

  const reportRequestIdRef = useRef(0)
  const initialFilterRef = useRef(reportsFilter)
  const mountedRef = useRef(true)

  const docType = reportsFilter.docType
  const periodType = reportsFilter.periodType
  const mesiac = reportsFilter.mesiac
  const activeRok = reportsFilter.rok ?? defaultYear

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
    let cancelled = false
    const loadRoky = async () => {
      const currentYr = new Date().getFullYear()
      try {
        const [dokladyRoky, sportRoky] = await Promise.all([
          invoke<Rok[]>('get_roky'),
          invoke<Rok[]>('get_sport_roky')
        ])
        if (cancelled) return

        const dokladyYears = new Set<number>(dokladyRoky.map(r => r.Rok))
        const sportYears = new Set<number>(sportRoky.map(r => r.Rok))
        const allYears = new Set<number>([...dokladyYears, ...sportYears, currentYr])

        const savedFilter = initialFilterRef.current
        if (savedFilter.rok !== null) {
          allYears.add(savedFilter.rok)
        }

        const sortedYears = Array.from(allYears)
          .sort((a, b) => b - a)
          .map(yr => ({ Rok: yr }))
        setRoky(sortedYears)

        if (savedFilter.rok === null) {
          const activeDocYears = savedFilter.docType === 'doklady' ? dokladyYears : sportYears
          const fallbackYears = activeDocYears.size > 0 ? activeDocYears : new Set<number>([...dokladyYears, ...sportYears])
          const initialRok =
            !fallbackYears.has(currentYr) && fallbackYears.size > 0 ? Math.max(...Array.from(fallbackYears)) : currentYr
          setReportsFilter({ rok: initialRok })
        }
      } catch (error) {
        if (!cancelled) {
          setRoky([{ Rok: initialFilterRef.current.rok ?? currentYr }])
          if (initialFilterRef.current.rok === null) {
            setReportsFilter({ rok: currentYr })
          }
          toastService.add({
            severity: 'error',
            summary: 'Chyba',
            detail: 'Chyba pri načítaní rokov: ' + error,
            life: 4000
          })
        }
      } finally {
        if (!cancelled) {
          setInitialized(true)
        }
      }
    }

    void loadRoky()
    return () => {
      cancelled = true
    }
  }, [setReportsFilter])

  useEffect(() => {
    if (!initialized) return

    let cancelled = false
    const requestId = ++reportRequestIdRef.current
    const command =
      periodType === 'year'
        ? docType === 'doklady'
          ? 'get_yearly_doklady_report'
          : 'get_yearly_sport_report'
        : docType === 'doklady'
          ? 'get_monthly_doklady_report'
          : 'get_monthly_sport_report'
    const params = periodType === 'year' ? { rok: activeRok } : { rok: activeRok, mesiac }

    const reportPromise = invoke<ReportRow[]>(command, params)
    const excludedPromise =
      periodType === 'month'
        ? invoke<number>('get_monthly_report_excluded_count', { kind: docType, rok: activeRok }).catch(() => 0)
        : Promise.resolve(0)

    Promise.all([reportPromise, excludedPromise])
      .then(([rows, excluded]) => {
        if (cancelled || requestId !== reportRequestIdRef.current) return
        setReportData(rows)
        setExcludedCount(Number(excluded) || 0)
        setReportGenerated(true)
      })
      .catch(error => {
        if (cancelled || requestId !== reportRequestIdRef.current) return
        setReportData([])
        setExcludedCount(0)
        setReportGenerated(false)
        toastService.add({
          severity: 'error',
          summary: 'Chyba',
          detail: 'Chyba pri generovaní reportu: ' + error,
          life: 4000
        })
      })
      .finally(() => {
        if (!cancelled && requestId === reportRequestIdRef.current) {
          setLoading(false)
        }
      })

    return () => {
      cancelled = true
    }
  }, [initialized, docType, periodType, activeRok, mesiac])

  const sortedReportData = useMemo(
    () => sortReportRows(reportData, sortField, sortOrder),
    [reportData, sortField, sortOrder]
  )

  const totalPreplatene = useMemo(() => {
    const totalCents = reportData.reduce((sum, row) => sum + toCents(row.TotalPreplatene), 0)
    return fromCents(totalCents)
  }, [reportData])

  const totalDokladyCount = useMemo(
    () => reportData.reduce((sum, row) => sum + (Number(row.DokladyCount) || 0), 0),
    [reportData]
  )

  const totalsSummary = useMemo(() => {
    const empCount = reportData.length
    const empWord = pluralizeSk(empCount, 'zamestnanec', 'zamestnanci', 'zamestnancov')
    const docWord = pluralizeSk(totalDokladyCount, 'doklad', 'doklady', 'dokladov')
    return `${empCount} ${empWord}, ${totalDokladyCount} ${docWord}`
  }, [reportData.length, totalDokladyCount])

  const printTitle = useMemo(() => {
    const docLabel = docType === 'doklady' ? 'Rekreačné doklady' : 'Športové doklady'
    const periodLabel = periodType === 'year' ? 'Ročný report' : 'Mesačný report'
    return `${periodLabel} – ${docLabel}`
  }, [docType, periodType])

  const printPeriod = useMemo(() => {
    if (periodType === 'year') {
      return `Rok ${activeRok}`
    }
    const mesiacLabel = mesiace.find(m => m.value === mesiac)?.label || ''
    return `${mesiacLabel} ${activeRok}`
  }, [periodType, activeRok, mesiac])

  const printPdf = () => {
    if (loading || !sortedReportData.length) return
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

  const exportExcel = async () => {
    if (exportingExcel || loading || !sortedReportData.length) return
    setExportingExcel(true)
    try {
      const kindSlug = docType === 'doklady' ? 'rekreacne' : 'sport'
      const periodSlug =
        periodType === 'year' ? `${activeRok}` : `${activeRok}-${String(mesiac).padStart(2, '0')}`
      const filename = `report_${kindSlug}_${periodSlug}.xlsx`

      const savedPath = await invoke<string | null>('export_report_xlsx', {
        filename,
        title: printTitle,
        period: printPeriod,
        rows: sortedReportData.map(row => ({
          meno: row.Meno,
          priezvisko: row.Priezvisko,
          preplatene: row.TotalPreplatene
        }))
      })
      if (!savedPath) return
      toastService.add({
        severity: 'success',
        summary: 'OK',
        detail: 'Report bol exportovaný do Excelu.',
        life: 3000
      })
    } catch (error) {
      toastService.add({
        severity: 'error',
        summary: 'Chyba',
        detail: 'Chyba pri exporte do Excelu: ' + error,
        life: 4000
      })
    } finally {
      if (mountedRef.current) {
        setExportingExcel(false)
      }
    }
  }

  const onSort = useCallback((event: { sortField: string; sortOrder: 1 | -1 }) => {
    setSortField(event.sortField)
    setSortOrder(event.sortOrder)
  }, [])

  const handleRowClick = useCallback(
    (row: ReportRow) => {
      setSelectedRok(`employee:${row.ID}`, activeRok)
      onSwitch(docType === 'doklady' ? 'Doklady' : 'SportDoklady', row.ID)
    },
    [activeRok, docType, onSwitch, setSelectedRok]
  )

  return (
    <div className="page view-reports has-print-view">
      <header className="page-header">
        <div className="controls">
          <UiButton
            severity="secondary"
            outlined
            label="Späť"
            onClick={() => onSwitch('Zamestnanci')}
            icon={<ArrowLeftIcon className="icon" />}
          />
        </div>
        <div className="controls-right">
          <UiButton
            severity="secondary"
            outlined
            label="Export Excel"
            disabled={loading || !sortedReportData.length || exportingExcel}
            loading={exportingExcel}
            onClick={() => void exportExcel()}
            icon={<FileSpreadsheetIcon className="icon" />}
          />
          <UiButton
            severity="secondary"
            outlined
            label="Tlačiť"
            disabled={loading || !sortedReportData.length}
            onClick={printPdf}
            icon={<PrinterIcon className="icon" />}
          />
          <ThemeToggle />
        </div>
      </header>

      <main className="page-main">
        <div className="filters-container">
          <h1 className="form-title">Reporty</h1>

          <div className="filter-section">
            <div className="filter-row">
              <label className="filter-label" htmlFor="report-doc-type">
                Typ dokumentu
              </label>
              <UiSelect
                inputId="report-doc-type"
                value={docType}
                disabled={!initialized}
                onValueChange={val => {
                  setLoading(true)
                  setReportsFilter({ docType: val as ReportDocType })
                }}
                options={docTypeOptions}
                optionLabel="label"
                optionValue="value"
              />
            </div>
          </div>

          <div className="filter-divider" />

          <div className="filter-section">
            <div className={`period-grid${periodType === 'month' ? ' period-grid--monthly' : ''}`}>
              <div className="filter-row">
                <label className="filter-label" htmlFor="report-period-type">
                  Obdobie
                </label>
                <UiSelect
                  inputId="report-period-type"
                  value={periodType}
                  disabled={!initialized}
                  onValueChange={val => {
                    setLoading(true)
                    setReportsFilter({ periodType: val as ReportPeriodType })
                  }}
                  options={periodTypeOptions}
                  optionLabel="label"
                  optionValue="value"
                />
              </div>

              <div className="filter-row">
                <label className="filter-label" htmlFor="report-rok">
                  Rok
                </label>
                <UiSelect
                  inputId="report-rok"
                  value={activeRok}
                  disabled={!initialized}
                  onValueChange={val => {
                    setLoading(true)
                    setReportsFilter({ rok: Number(val) })
                  }}
                  options={roky}
                  optionLabel="Rok"
                  optionValue="Rok"
                />
              </div>

              {periodType === 'month' && (
                <div className="filter-row">
                  <label className="filter-label" htmlFor="report-mesiac">
                    Mesiac
                  </label>
                  <UiSelect
                    inputId="report-mesiac"
                    value={mesiac}
                    disabled={!initialized}
                    onValueChange={val => {
                      setLoading(true)
                      setReportsFilter({ mesiac: Number(val) })
                    }}
                    options={mesiace}
                    optionLabel="label"
                    optionValue="value"
                  />
                </div>
              )}
            </div>
          </div>

          <p className="field-hint" style={{ margin: '14px 0 0 0' }}>
            Report zahŕňa schválené doklady s preplatenou sumou vyššou ako 0 € (vrátane archivovaných zamestnancov). Kliknutím na riadok otvoríte doklady zamestnanca.
          </p>
        </div>

        {periodType === 'month' && excludedCount > 0 && !loading && (
          <div className="archived-banner" role="status" style={{ maxWidth: '600px', margin: '0 auto 16px' }}>
            <span>
              {`Upozornenie: ${excludedCount} ${pluralizeSk(excludedCount, 'schválený doklad', 'schválené doklady', 'schválených dokladov')} za rok ${activeRok} nemá platný dátum v tomto roku a nie je zahrnutých v mesačných reportoch.`}
            </span>
          </div>
        )}

        {reportData.length > 0 || loading ? (
          <div className="table">
            <UiDataTable
              value={reportData}
              columns={tableColumns}
              dataKey="ID"
              loading={loading}
              sortField={sortField}
              sortOrder={sortOrder}
              onSort={onSort}
              onRowClick={handleRowClick}
            />

            {reportData.length > 0 && (
              <div className="totals-row">
                <strong>Celkom: {formatDecimal(totalPreplatene)} €</strong>
                <span className="total-count">({totalsSummary})</span>
              </div>
            )}
          </div>
        ) : reportGenerated ? (
          <div className="empty-message">Žiadne dáta pre vybrané obdobie.</div>
        ) : null}
      </main>

      <PrintPageFrame>
        <div className="print-header">
          <div className="print-title">{printTitle}</div>
          <div className="print-meta">
            <div>
              <strong>Obdobie:</strong> {printPeriod}
            </div>
            <div>
              <strong>Vytvorené:</strong> {printCreatedAt}
            </div>
          </div>
        </div>

        <table className="print-table">
          <thead>
            <tr>
              <th style={{ width: '30%' }}>Priezvisko</th>
              <th style={{ width: '30%' }}>Meno</th>
              <th style={{ width: '20%' }}>Preplatené</th>
              <th style={{ width: '20%' }}>Počet dokladov</th>
            </tr>
          </thead>
          <tbody>
            {sortedReportData.map(row => (
              <tr key={row.ID}>
                <td>{row.Priezvisko}</td>
                <td>{row.Meno}</td>
                <td className="num">{formatDecimal(row.TotalPreplatene)} €</td>
                <td className="num">{row.DokladyCount}</td>
              </tr>
            ))}
            <tr className="print-total-row">
              <td colSpan={2}>
                <strong>Celkom</strong>
              </td>
              <td className="num">
                <strong>{formatDecimal(totalPreplatene)} €</strong>
              </td>
              <td className="num">
                <strong>{totalDokladyCount}</strong>
              </td>
            </tr>
          </tbody>
        </table>
      </PrintPageFrame>
    </div>
  )
}
