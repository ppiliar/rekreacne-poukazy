import { useEffect, useMemo, useRef, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { ArrowLeft as ArrowLeftIcon, Printer as PrinterIcon } from 'lucide-react'
import { ThemeToggle } from './ThemeToggle'
import { UiButton } from './ui/UiButton'
import { UiDataTable, type TableColumn } from './ui/UiDataTable'
import { UiSelect } from './ui/UiSelect'
import { fromCents, toCents } from '../utils/money'
import { formatDecimal } from '../utils/numberFormat'
import { pluralizeSk } from '../utils/text'
import { toastService } from '../utils/toast'
import type { ReportRow, Rok, ViewName } from '../types/models'

export interface ReportsProps {
  onSwitch: (componentName: ViewName, data?: unknown) => void
}

type ReportDocType = 'doklady' | 'sport'
type ReportPeriodType = 'yearly' | 'monthly'

const docTypeOptions: Array<{ label: string; value: ReportDocType }> = [
  { label: 'Rekreačné doklady', value: 'doklady' },
  { label: 'Športové doklady', value: 'sport' }
]

const periodTypeOptions: Array<{ label: string; value: ReportPeriodType }> = [
  { label: 'Ročný', value: 'yearly' },
  { label: 'Mesačný', value: 'monthly' }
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

export function Reports({ onSwitch }: ReportsProps) {
  const [initialized, setInitialized] = useState(false)
  const [loading, setLoading] = useState(true)
  const [docType, setDocType] = useState<ReportDocType>('doklady')
  const [periodType, setPeriodType] = useState<ReportPeriodType>('yearly')
  const [rok, setRok] = useState<number>(() => new Date().getFullYear())
  const [roky, setRoky] = useState<Rok[]>([])
  const [mesiac, setMesiac] = useState<number>(() => new Date().getMonth() + 1)
  const [reportData, setReportData] = useState<ReportRow[]>([])
  const [reportGenerated, setReportGenerated] = useState(false)
  const [printCreatedAt, setPrintCreatedAt] = useState('')

  const reportRequestIdRef = useRef(0)
  const pendingPrintRef = useRef(false)

  useEffect(() => {
    if (pendingPrintRef.current) {
      pendingPrintRef.current = false
      window.print()
    }
  }, [printCreatedAt])

  useEffect(() => {
    let cancelled = false
    const loadRoky = async () => {
      try {
        const [dokladyRoky, sportRoky] = await Promise.all([
          invoke<Rok[]>('get_roky'),
          invoke<Rok[]>('get_sport_roky')
        ])
        if (cancelled) return

        const dataYears = new Set<number>([...dokladyRoky.map(r => r.Rok), ...sportRoky.map(r => r.Rok)])
        const currentYr = new Date().getFullYear()
        const allYears = new Set<number>([...dataYears, currentYr])

        setRoky(
          Array.from(allYears)
            .sort((a, b) => b - a)
            .map(yr => ({ Rok: yr }))
        )

        setRok(prevRok => (!dataYears.has(prevRok) && dataYears.size > 0 ? Math.max(...Array.from(dataYears)) : prevRok))
      } catch (error) {
        if (!cancelled) {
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
  }, [])

  useEffect(() => {
    if (!initialized) return
    const requestId = ++reportRequestIdRef.current
    const command =
      periodType === 'yearly'
        ? docType === 'doklady'
          ? 'get_yearly_doklady_report'
          : 'get_yearly_sport_report'
        : docType === 'doklady'
          ? 'get_monthly_doklady_report'
          : 'get_monthly_sport_report'
    const params = periodType === 'yearly' ? { rok } : { rok, mesiac }

    invoke<ReportRow[]>(command, params)
      .then(rows => {
        if (requestId !== reportRequestIdRef.current) return
        setReportData(rows)
        setReportGenerated(true)
      })
      .catch(error => {
        if (requestId !== reportRequestIdRef.current) return
        toastService.add({
          severity: 'error',
          summary: 'Chyba',
          detail: 'Chyba pri generovaní reportu: ' + error,
          life: 4000
        })
      })
      .finally(() => {
        if (requestId === reportRequestIdRef.current) {
          setLoading(false)
        }
      })
  }, [initialized, docType, periodType, rok, mesiac])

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
    const periodLabel = periodType === 'yearly' ? 'Ročný report' : 'Mesačný report'
    return `${periodLabel} – ${docLabel}`
  }, [docType, periodType])

  const printPeriod = useMemo(() => {
    if (periodType === 'yearly') {
      return `Rok ${rok}`
    }
    const mesiacLabel = mesiace.find(m => m.value === mesiac)?.label || ''
    return `${mesiacLabel} ${rok}`
  }, [periodType, rok, mesiac])

  const printPdf = () => {
    pendingPrintRef.current = true
    setPrintCreatedAt(
      new Intl.DateTimeFormat('sk-SK', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit'
      }).format(new Date())
    )
  }

  return (
    <div className="page view-reports">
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
            label="Tlačiť"
            disabled={!reportData.length}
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
                onValueChange={val => {
                  setLoading(true)
                  setDocType(val as ReportDocType)
                }}
                options={docTypeOptions}
                optionLabel="label"
                optionValue="value"
              />
            </div>
          </div>

          <div className="filter-divider" />

          <div className="filter-section">
            <div className={`period-grid${periodType === 'monthly' ? ' period-grid--monthly' : ''}`}>
              <div className="filter-row">
                <label className="filter-label" htmlFor="report-period-type">
                  Obdobie
                </label>
                <UiSelect
                  inputId="report-period-type"
                  value={periodType}
                  onValueChange={val => {
                    setLoading(true)
                    setPeriodType(val as ReportPeriodType)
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

              {periodType === 'monthly' && (
                <div className="filter-row">
                  <label className="filter-label" htmlFor="report-mesiac">
                    Mesiac
                  </label>
                  <UiSelect
                    inputId="report-mesiac"
                    value={mesiac}
                    onValueChange={val => {
                      setLoading(true)
                      setMesiac(Number(val))
                    }}
                    options={mesiace}
                    optionLabel="label"
                    optionValue="value"
                  />
                </div>
              )}
            </div>
          </div>
        </div>

        {reportData.length > 0 || loading ? (
          <div className="table">
            <UiDataTable value={reportData} columns={tableColumns} dataKey="ID" loading={loading} />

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

      <section className="print-only" aria-hidden="true">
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
            {reportData.map(row => (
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
      </section>
    </div>
  )
}
