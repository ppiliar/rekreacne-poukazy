import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import {
  AlertTriangle as AlertTriangleIcon,
  ArchiveRestore as ArchiveRestoreIcon,
  ArrowLeft as ArrowLeftIcon,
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
import { confirmService } from '../utils/confirm'
import { formatDateDisplay, formatDateRange } from '../utils/dateFormat'
import { MAX_PREPLATENIE, MAX_PREPLATENIE_CENTS, fromCents, toCents } from '../utils/money'
import { formatDecimal } from '../utils/numberFormat'
import { getSportEligibilityWarnings } from '../utils/sportValidation'
import { toastService } from '../utils/toast'
import type { ApprovalStatus, Rok, SportDoklad, ViewName, Zamestnanec } from '../types/models'

export interface SportDokladyProps {
  compData?: number | string
  onSwitch: (componentName: ViewName, data?: unknown) => void
}

function statusSeverity(status: ApprovalStatus | string): 'success' | 'warn' | 'danger' | 'secondary' {
  if (status === 'Schválené') return 'success'
  if (status === 'Čakajúce') return 'warn'
  if (status === 'Zamietnuté') return 'danger'
  return 'secondary'
}

function dietaFormatter(row: SportDoklad): string {
  const meno = (row.DietaMeno || '').trim()
  const priezvisko = (row.DietaPriezvisko || '').trim()
  return `${meno} ${priezvisko}`.trim() || '-'
}

function rowWarnings(row: SportDoklad): string[] {
  return getSportEligibilityWarnings({
    dietaDatumNarodenia: row.DietaDatumNarodenia,
    rok: row.Rok,
    clenstvo6m: Number(row.Clenstvo6M) === 1,
    trvalyPobytSR: Number(row.TrvalyPobytSR) === 1
  })
}

export function SportDoklady({ compData, onSwitch }: SportDokladyProps) {
  const { getUiState, setSelectedRok, setCurrentEmployee } = useAppContext()

  const [zamestnanec, setZamestnanec] = useState<Partial<Zamestnanec>>({})
  const [tableData, setTableData] = useState<SportDoklad[]>([])
  const [rok, setRok] = useState<number>(
    () => getUiState().selectedRokByScope[`sport:${compData}`] ?? new Date().getFullYear()
  )
  const [roky, setRoky] = useState<Rok[]>([])
  const [loading, setLoading] = useState(true)
  const [printCreatedAt, setPrintCreatedAt] = useState('')
  const pendingPrintRef = useRef(false)

  useEffect(() => {
    if (pendingPrintRef.current) {
      pendingPrintRef.current = false
      window.print()
    }
  }, [printCreatedAt])

  useEffect(() => {
    if (compData !== undefined && compData !== null) {
      setSelectedRok(`sport:${compData}`, rok)
    }
  }, [compData, rok, setSelectedRok])

  const updateTable = useCallback(
    async (targetRok: number) => {
      setLoading(true)
      try {
        const docs = await invoke<SportDoklad[]>('get_sport_doklady', { zamId: compData, rok: targetRok })
        setTableData(docs)
      } catch (error) {
        toastService.add({
          severity: 'error',
          summary: 'Chyba',
          detail: 'Chyba pri načítaní dokladov: ' + error,
          life: 4000
        })
      } finally {
        setLoading(false)
      }
    },
    [compData]
  )

  useEffect(() => {
    let cancelled = false
    const loadInitial = async () => {
      try {
        const emp = await invoke<Zamestnanec>('get_zamestnanec', { id: compData })
        if (cancelled) return
        setZamestnanec(emp)
        if (emp && typeof emp.ID === 'number') {
          setCurrentEmployee({ ...emp })
        }

        let years: Rok[] = []
        try {
          years = await invoke<Rok[]>('get_sport_roky')
        } catch {
          years = []
        }
        const yrNow = new Date().getFullYear()
        if (!years.find(r => r.Rok === yrNow)) {
          years = [{ Rok: yrNow }, ...years]
        }
        if (!cancelled) {
          setRoky(years)
        }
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
  }, [compData, setCurrentEmployee])

  useEffect(() => {
    let cancelled = false
    invoke<SportDoklad[]>('get_sport_doklady', { zamId: compData, rok })
      .then(docs => {
        if (!cancelled) {
          setTableData(docs)
        }
      })
      .catch(error => {
        if (!cancelled) {
          toastService.add({
            severity: 'error',
            summary: 'Chyba',
            detail: 'Chyba pri načítaní dokladov: ' + error,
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
  }, [compData, rok])

  const { celkSuma, celkPrepSchvalene } = useMemo(() => {
    const totalSumaCents = tableData.reduce((sum, doc) => sum + toCents(doc.Suma), 0)
    const totalApprovedPrepCents = tableData
      .filter(doc => doc.Schvalene === 'Schválené')
      .reduce((sum, doc) => sum + toCents(doc.Preplatene), 0)
    return {
      celkSuma: formatDecimal(fromCents(totalSumaCents)),
      celkPrepSchvalene: formatDecimal(fromCents(totalApprovedPrepCents))
    }
  }, [tableData])

  const moznePrep = useMemo(() => {
    const remainingCents = Math.max(0, MAX_PREPLATENIE_CENTS - toCents(celkPrepSchvalene))
    return formatDecimal(fromCents(remainingCents))
  }, [celkPrepSchvalene])

  const percent = useMemo(() => {
    const prepCents = toCents(celkPrepSchvalene)
    const pct = Math.floor((prepCents / MAX_PREPLATENIE_CENTS) * 100)
    return Math.min(100, Math.max(0, pct))
  }, [celkPrepSchvalene])

  const maxPreplatenieFormatted = useMemo(() => formatDecimal(MAX_PREPLATENIE), [])
  const isArchived = Number(zamestnanec?.Archivovany ?? 0) === 1

  const restoreEmployee = async () => {
    try {
      await invoke('restore_zamestnanec', { id: compData })
      const refreshed = await invoke<Zamestnanec>('get_zamestnanec', { id: compData })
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
    }
  }

  const remove = useCallback(
    (id: number | string) => {
      const dokladId = Number(id)
      if (!Number.isInteger(dokladId)) {
        toastService.add({ severity: 'error', summary: 'Chyba', detail: 'Neplatné ID dokladu', life: 4000 })
        return
      }

      confirmService.require({
        header: 'Potvrdenie',
        message: 'Naozaj odstrániť tento doklad?',
        acceptLabel: 'Áno',
        rejectLabel: 'Nie',
        acceptClass: 'p-button-danger',
        rejectClass: 'p-button-secondary',
        accept: async () => {
          try {
            await invoke('remove_sport_doklad', { id: dokladId })
            await updateTable(rok)
            toastService.add({ severity: 'success', summary: 'OK', detail: 'Doklad bol odstránený', life: 2500 })
          } catch (error) {
            toastService.add({ severity: 'error', summary: 'Chyba', detail: 'Chyba pri odstraňovaní: ' + error, life: 4000 })
          }
        }
      })
    },
    [rok, updateTable]
  )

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

  const tableColumns = useMemo<TableColumn<SportDoklad>[]>(
    () => [
      {
        key: 'dieta',
        label: 'Dieťa',
        sortable: true,
        sortField: 'DietaPriezvisko',
        minWidth: '150px',
        render: data => dietaFormatter(data)
      },
      { key: 'OrganizaciaNazov', label: 'Organizácia', sortable: true, minWidth: '150px' },
      {
        key: 'obdobie',
        label: 'Obdobie',
        minWidth: '165px',
        render: data => <span className="table-num">{formatDateRange(data.ObdobieOd, data.ObdobieDo)}</span>
      },
      {
        key: 'Suma',
        label: 'Suma',
        sortable: true,
        align: 'right',
        minWidth: '105px',
        render: data => <span className="table-num">{formatDecimal(data.Suma)} €</span>
      },
      {
        key: 'Datum',
        label: 'Dátum',
        sortable: true,
        minWidth: '115px',
        render: data => <span className="table-num">{formatDateDisplay(data.Datum)}</span>
      },
      {
        key: 'Preplatene',
        label: 'Preplatené',
        sortable: true,
        align: 'right',
        minWidth: '115px',
        render: data => <span className="table-num">{formatDecimal(data.Preplatene)} €</span>
      },
      {
        key: 'Schvalene',
        label: 'Stav',
        sortable: true,
        minWidth: '145px',
        render: data => {
          const warnings = rowWarnings(data)
          return (
            <div className="status-cell">
              <UiTag value={data.Schvalene} severity={statusSeverity(data.Schvalene)} />
              {warnings.length > 0 && (
                <UiTooltip text={warnings.join('\n')}>
                  <span
                    className="eligibility-flag"
                    tabIndex={0}
                    role="img"
                    aria-label={'Nesplnené podmienky: ' + warnings.join(' ')}
                  >
                    <AlertTriangleIcon className="flag-icon" />
                  </span>
                </UiTooltip>
              )}
            </div>
          )
        }
      },
      { key: 'Poznamka', label: 'Poznámka', minWidth: '160px' },
      {
        key: 'actions',
        label: 'Akcie',
        align: 'right',
        minWidth: '110px',
        render: data => (
          <div className="row-actions">
            <UiTooltip text="Upraviť doklad">
              <UiButton
                severity="warn"
                rounded
                text
                aria-label="Upraviť doklad"
                onClick={e => {
                  e.stopPropagation()
                  onSwitch('SportDokladyEdit', { zamId: compData, dokladId: data.ID })
                }}
                icon={<PencilIcon className="icon" />}
              />
            </UiTooltip>
            <UiTooltip text="Odstrániť doklad">
              <UiButton
                severity="danger"
                rounded
                text
                aria-label="Odstrániť doklad"
                onClick={e => {
                  e.stopPropagation()
                  remove(data.ID)
                }}
                icon={<Trash2Icon className="icon" />}
              />
            </UiTooltip>
          </div>
        )
      }
    ],
    [compData, onSwitch, remove]
  )

  return (
    <div className="page view-vouchers view-sport">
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
            disabled={isArchived}
            onClick={() => onSwitch('SportDokladyAdd', compData)}
            icon={<PlusIcon className="icon" />}
          />
        </div>
        <div className="controls-right">
          <UiButton
            severity="secondary"
            outlined
            label="Tlačiť"
            onClick={printPdf}
            icon={<PrinterIcon className="icon" />}
          />
          <ThemeToggle />
        </div>
      </header>

      <main className="page-main">
        {isArchived && (
          <div className="archived-banner" role="status">
            <span>Tento zamestnanec je archivovaný. Pridávanie nových dokladov je zablokované.</span>
            <UiButton
              size="small"
              severity="secondary"
              outlined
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
              <span className="page-badge badge-sport">
                <DumbbellIcon className="badge-icon" /> Športové
              </span>
            </div>
            <div className="stat-row">
              <div className="label">Cena dokladov celkom:</div>
              <div className="value">{celkSuma} €</div>
            </div>
            <div className="stat-row">
              <div className="label">Celkovo preplatené (schválené):</div>
              <div className="value">{celkPrepSchvalene} €</div>
            </div>
            <div className="stat-row">
              <div className="label">Možné preplatiť:</div>
              <div className="value">{moznePrep} €</div>
            </div>
          </div>

          <div className="dashboard dashboard-right">
            <div className="progress-wrap">
              <UiProgressRing value={percent} size={110} />
              <div className="progress">
                {celkPrepSchvalene} / {maxPreplatenieFormatted} €
              </div>
            </div>
          </div>
        </div>

        <div className="filter-bar">
          <div className="filter-bar-left">
            <label className="filter-label" htmlFor="sport-rok-filter">
              Rok:
            </label>
            <div className="year-select">
              <UiSelect
                inputId="sport-rok-filter"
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
          </div>
          <div className="filter-bar-right" role="group" aria-label="Typ dokladov">
            <UiButton
              size="small"
              severity="secondary"
              outlined
              label="Rekreačné"
              onClick={() => onSwitch('Doklady', compData)}
              icon={<FileTextIcon className="icon" />}
            />
            <UiButton size="small" label="Športové" aria-current="page" icon={<DumbbellIcon className="icon" />} />
          </div>
        </div>

        <div className="table">
          <UiDataTable
            value={tableData}
            columns={tableColumns}
            dataKey="ID"
            loading={loading}
            empty={<div className="empty-state">Žiadne športové doklady za rok {rok}.</div>}
          />
        </div>
      </main>

      <section className="print-only" aria-hidden="true">
        <div className="print-header">
          <div className="print-title">Športová činnosť dieťaťa – doklady</div>
          <div className="print-meta">
            <div>
              <strong>Zamestnanec:</strong> {zamestnanec.Meno} {zamestnanec.Priezvisko}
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
            <strong>Cena dokladov celkom:</strong> {celkSuma} €
          </div>
          <div>
            <strong>Celkovo preplatené (schválené):</strong> {celkPrepSchvalene} €
          </div>
          <div>
            <strong>Možné preplatiť:</strong> {moznePrep} €
          </div>
        </div>

        <table className="print-table">
          <thead>
            <tr>
              <th style={{ width: '15%' }}>Dieťa</th>
              <th style={{ width: '15%' }}>Organizácia</th>
              <th style={{ width: '14%' }}>Obdobie</th>
              <th style={{ width: '10%' }}>Suma</th>
              <th style={{ width: '10%' }}>Dátum</th>
              <th style={{ width: '10%' }}>Preplatené</th>
              <th style={{ width: '10%' }}>Stav</th>
              <th style={{ width: '16%' }}>Poznámka</th>
            </tr>
          </thead>
          <tbody>
            {tableData.map(doc => (
              <tr key={doc.ID}>
                <td>{dietaFormatter(doc)}</td>
                <td>{doc.OrganizaciaNazov}</td>
                <td>{formatDateRange(doc.ObdobieOd, doc.ObdobieDo)}</td>
                <td className="num">{formatDecimal(doc.Suma)} €</td>
                <td>{formatDateDisplay(doc.Datum)}</td>
                <td className="num">{formatDecimal(doc.Preplatene)} €</td>
                <td>{doc.Schvalene}</td>
                <td className="note">{doc.Poznamka}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  )
}
