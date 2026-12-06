import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import {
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
import { formatDateDisplay } from '../utils/dateFormat'
import { MAX_PREPLATENIE, MAX_PREPLATENIE_CENTS, fromCents, toCents } from '../utils/money'
import { formatDecimal } from '../utils/numberFormat'
import { toastService } from '../utils/toast'
import type { ApprovalStatus, Doklad, Rok, ViewName, Zamestnanec } from '../types/models'

export interface DokladyProps {
  compData?: number | string
  onSwitch: (componentName: ViewName, data?: unknown) => void
}

function statusSeverity(status: ApprovalStatus | string): 'success' | 'warn' | 'danger' | 'secondary' {
  if (status === 'Schválené') return 'success'
  if (status === 'Čakajúce') return 'warn'
  if (status === 'Zamietnuté') return 'danger'
  return 'secondary'
}

export function Doklady({ compData, onSwitch }: DokladyProps) {
  const { getUiState, setSelectedRok, setCurrentEmployee } = useAppContext()

  const [zamestnanec, setZamestnanec] = useState<Partial<Zamestnanec>>({})
  const [tableData, setTableData] = useState<Doklad[]>([])
  const [rok, setRok] = useState<number>(
    () => getUiState().selectedRokByScope[`doklady:${compData}`] ?? new Date().getFullYear()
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
      setSelectedRok(`doklady:${compData}`, rok)
    }
  }, [compData, rok, setSelectedRok])

  const updateTable = useCallback(
    async (targetRok: number) => {
      setLoading(true)
      try {
        const docs = await invoke<Doklad[]>('get_doklady', { zamId: compData, rok: targetRok })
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
          years = await invoke<Rok[]>('get_roky')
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
    invoke<Doklad[]>('get_doklady', { zamId: compData, rok })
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

  const { celkSuma, celkPrep } = useMemo(() => {
    const totalSumaCents = tableData.reduce((sum, doc) => sum + toCents(doc.Suma), 0)
    const totalApprovedPrepCents = tableData
      .filter(doc => doc.Schvalene === 'Schválené')
      .reduce((sum, doc) => sum + toCents(doc.Preplatene), 0)
    return {
      celkSuma: formatDecimal(fromCents(totalSumaCents)),
      celkPrep: formatDecimal(fromCents(totalApprovedPrepCents))
    }
  }, [tableData])

  const moznePrep = useMemo(() => {
    const remainingCents = Math.max(0, MAX_PREPLATENIE_CENTS - toCents(celkPrep))
    return formatDecimal(fromCents(remainingCents))
  }, [celkPrep])

  const percent = useMemo(() => {
    const prepCents = toCents(celkPrep)
    const pct = Math.floor((prepCents / MAX_PREPLATENIE_CENTS) * 100)
    return Math.min(100, Math.max(0, pct))
  }, [celkPrep])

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
            await invoke('remove_doklad', { id: dokladId })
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

  const tableColumns = useMemo<TableColumn<Doklad>[]>(
    () => [
      {
        key: 'Suma',
        label: 'Cena zájazdu',
        sortable: true,
        align: 'right',
        minWidth: '130px',
        render: data => <span className="table-num">{formatDecimal(data.Suma)} €</span>
      },
      {
        key: 'Datum',
        label: 'Dátum',
        sortable: true,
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
                  onSwitch('DokladyEdit', { zamId: compData, dokladId: data.ID })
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
    <div className="page view-vouchers">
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
            onClick={() => onSwitch('DokladyAdd', compData)}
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
              <span className="page-badge badge-rekreacia">
                <FileTextIcon className="badge-icon" /> Rekreačné
              </span>
            </div>
            <div className="stat-row">
              <div className="label">Cena zájazdov celkom:</div>
              <div className="value">{celkSuma} €</div>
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
              <UiProgressRing value={percent} size={110} />
              <div className="progress">
                {celkPrep} / {maxPreplatenieFormatted} €
              </div>
            </div>
          </div>
        </div>

        <div className="filter-bar">
          <div className="filter-bar-left">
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
          </div>
          <div className="filter-bar-right" role="group" aria-label="Typ dokladov">
            <UiButton size="small" label="Rekreačné" aria-current="page" icon={<FileTextIcon className="icon" />} />
            <UiButton
              size="small"
              severity="secondary"
              outlined
              label="Športové"
              onClick={() => onSwitch('SportDoklady', compData)}
              icon={<DumbbellIcon className="icon" />}
            />
          </div>
        </div>

        <div className="table">
          <UiDataTable
            value={tableData}
            columns={tableColumns}
            dataKey="ID"
            loading={loading}
            empty={<div className="empty-state">Žiadne doklady za rok {rok}.</div>}
          />
        </div>
      </main>

      <section className="print-only" aria-hidden="true">
        <div className="print-header">
          <div className="print-title">Rekreačné poukazy – doklady</div>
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
            <strong>Cena zájazdov celkom:</strong> {celkSuma} €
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
              <th style={{ width: '16%' }}>Cena zájazdu</th>
              <th style={{ width: '16%' }}>Dátum</th>
              <th style={{ width: '16%' }}>Preplatené</th>
              <th style={{ width: '16%' }}>Stav</th>
              <th>Poznámka</th>
            </tr>
          </thead>
          <tbody>
            {tableData.map(doc => (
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
      </section>
    </div>
  )
}
