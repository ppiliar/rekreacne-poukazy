import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { ArrowLeft as ArrowLeftIcon } from 'lucide-react'
import { useAppContext } from '../context/AppContext'
import { ThemeToggle } from './ThemeToggle'
import { UiButton } from './ui/UiButton'
import { UiDatePicker } from './ui/UiDatePicker'
import { UiNumberInput } from './ui/UiNumberInput'
import { UiSelect } from './ui/UiSelect'
import { UiTextarea } from './ui/UiTextarea'
import { confirmService } from '../utils/confirm'
import { formatDate, parseDate } from '../utils/dateFormat'
import { MAX_PREPLATENIE, MAX_PREPLATENIE_CENTS, computePreplatene, fromCents, toCents } from '../utils/money'
import { formatDecimal, parseDecimal } from '../utils/numberFormat'
import { toastService } from '../utils/toast'
import type { ApprovalStatus, Doklad, ViewName } from '../types/models'

export interface DokladyAddProps {
  compData?: number | string
  onSwitch: (componentName: ViewName, data?: unknown) => void
}

const schvaleneOptions: ApprovalStatus[] = ['Schválené', 'Čakajúce', 'Zamietnuté']

function makeSnapshot(
  suma: number | null,
  datum: Date | string | null,
  schvalene: ApprovalStatus,
  poznamka: string,
  rok: number | null
): string {
  return JSON.stringify({
    suma,
    datum: formatDate(datum) ?? String(datum ?? ''),
    schvalene,
    poznamka,
    rok
  })
}

export function DokladyAdd({ compData, onSwitch }: DokladyAddProps) {
  const { getUiState } = useAppContext()

  const [suma, setSuma] = useState<number | null>(null)
  const [datum, setDatum] = useState<Date | string | null>(null)
  const [schvalene, setSchvalene] = useState<ApprovalStatus>('Čakajúce')
  const [poznamka, setPoznamka] = useState('')
  const [rok, setRok] = useState<number | null>(
    () => getUiState().selectedRokByScope[`doklady:${compData}`] ?? new Date().getFullYear()
  )
  const [existingPreplateneSum, setExistingPreplateneSum] = useState(0)
  const [submitting, setSubmitting] = useState(false)
  const [errors, setErrors] = useState({ suma: '', datum: '', rok: '' })

  const [initialSnapshot] = useState(() => makeSnapshot(null, null, 'Čakajúce', '', rok))
  const existingLoadRequestIdRef = useRef(0)

  useEffect(() => {
    const rokNum = Number(rok)
    if (!Number.isInteger(rokNum) || rokNum < 1900 || rokNum > 2100) {
      return
    }

    const requestId = ++existingLoadRequestIdRef.current
    invoke<Doklad[]>('get_doklady', { zamId: compData, rok: rokNum })
      .then(doklady => {
        if (requestId !== existingLoadRequestIdRef.current) return
        const approvedCents = doklady
          .filter(d => d.Schvalene === 'Schválené')
          .reduce((sum, doc) => sum + toCents(doc.Preplatene), 0)
        setExistingPreplateneSum(fromCents(approvedCents))
      })
      .catch(error => {
        if (requestId !== existingLoadRequestIdRef.current) return
        setExistingPreplateneSum(0)
        toastService.add({
          severity: 'error',
          summary: 'Chyba',
          detail: 'Chyba pri načítaní existujúcich dokladov: ' + error,
          life: 4000
        })
      })
  }, [compData, rok])

  const [employeeName] = useState(() => {
    const emp = getUiState().currentEmployee
    if (!emp || emp.ID !== Number(compData)) return ''
    return `${emp.Meno} ${emp.Priezvisko}`.trim()
  })

  const isRokValid = useMemo(() => {
    const rokNum = Number(rok)
    return Number.isInteger(rokNum) && rokNum >= 1900 && rokNum <= 2100
  }, [rok])

  const effectiveExistingSum = isRokValid ? existingPreplateneSum : 0

  const preplatene = useMemo(
    () => computePreplatene(suma, effectiveExistingSum, schvalene),
    [suma, effectiveExistingSum, schvalene]
  )

  const remainingLimitFormatted = useMemo(() => {
    const remainingCents = Math.max(0, MAX_PREPLATENIE_CENTS - toCents(effectiveExistingSum))
    return formatDecimal(fromCents(remainingCents))
  }, [effectiveExistingSum])

  const maxPreplatenieFormatted = useMemo(() => formatDecimal(MAX_PREPLATENIE), [])

  const datumYear = useMemo(() => {
    const parsed = parseDate(datum)
    return parsed ? parsed.getFullYear() : null
  }, [datum])

  const dateYearMismatch = useMemo(() => {
    const rokNum = Number(rok)
    return Boolean(datumYear && Number.isInteger(rokNum) && rokNum >= 1900 && rokNum <= 2100 && datumYear !== rokNum)
  }, [datumYear, rok])

  const isDirty = makeSnapshot(suma, datum, schvalene, poznamka, rok) !== initialSnapshot

  const back = (force = false) => {
    if (!force && isDirty) {
      confirmService.require({
        header: 'Neuložené zmeny',
        message: 'Máte neuložené zmeny. Naozaj chcete odísť?',
        acceptLabel: 'Odísť',
        rejectLabel: 'Zostať',
        acceptClass: 'p-button-danger',
        rejectClass: 'p-button-secondary',
        accept: () => {
          onSwitch('Doklady', compData)
        }
      })
      return
    }
    onSwitch('Doklady', compData)
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (submitting) return

    setErrors({ suma: '', datum: '', rok: '' })

    const parsedSuma = parseDecimal(suma)
    if (!parsedSuma || parsedSuma <= 0) {
      setErrors(prev => ({ ...prev, suma: 'Zadajte platnú sumu väčšiu ako 0' }))
      toastService.add({ severity: 'warn', summary: 'Upozornenie', detail: 'Zadajte platnú sumu', life: 3000 })
      document.getElementById('suma-input')?.focus()
      return
    }

    const rawDatum = datum as unknown
    if (rawDatum !== null && rawDatum !== undefined && rawDatum !== '' && rawDatum !== '-' && !formatDate(datum)) {
      setErrors(prev => ({ ...prev, datum: 'Zadajte platný dátum (dd.mm.rrrr)' }))
      toastService.add({ severity: 'warn', summary: 'Upozornenie', detail: 'Zadajte platný dátum', life: 3000 })
      document.getElementById('datum-input')?.focus()
      return
    }

    const rokNum = Number(rok)
    if (!Number.isInteger(rokNum) || rokNum < 1900 || rokNum > 2100) {
      setErrors(prev => ({ ...prev, rok: 'Zadajte platný rok (1900 – 2100)' }))
      toastService.add({ severity: 'warn', summary: 'Upozornenie', detail: 'Zadajte platný rok (1900 – 2100)', life: 3000 })
      document.getElementById('rok-input')?.focus()
      return
    }

    setSubmitting(true)
    try {
      await invoke('add_doklad', {
        suma: parsedSuma,
        datum: formatDate(datum) || '-',
        schvalene,
        poznamka,
        rok: rokNum,
        zamId: compData
      })
      toastService.add({ severity: 'success', summary: 'OK', detail: 'Doklad bol pridaný', life: 2500 })
      back(true)
    } catch (error) {
      toastService.add({ severity: 'error', summary: 'Chyba', detail: 'Chyba pri pridávaní: ' + error, life: 4000 })
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="page">
      <header className="page-header">
        <div className="controls">
          <UiButton severity="secondary" outlined label="Späť" onClick={() => back()} icon={<ArrowLeftIcon className="icon" />} />
        </div>
        <div className="controls-right">
          <ThemeToggle />
        </div>
      </header>

      <main className="page-main">
        <div className="form-container">
          <h1 className="form-title">Pridať doklad</h1>
          {employeeName && (
            <p className="form-subtitle">
              Zamestnanec: <strong>{employeeName}</strong>
            </p>
          )}

          <form onSubmit={e => void submit(e)} className="form" noValidate>
            <div className="form-row">
              <label className="form-label" htmlFor="suma-input">
                Suma<span className="required-mark" aria-hidden="true">*</span>
              </label>
              <div className="field-group">
                <UiNumberInput
                  id="suma"
                  inputId="suma-input"
                  value={suma}
                  minFractionDigits={2}
                  maxFractionDigits={2}
                  min={0}
                  suffix="€"
                  invalid={Boolean(errors.suma)}
                  onValueChange={val => {
                    setSuma(val)
                    setErrors(prev => ({ ...prev, suma: '' }))
                  }}
                />
                {errors.suma && <small className="field-error">{errors.suma}</small>}
              </div>
            </div>

            <div className="form-row">
              <label className="form-label" htmlFor="preplatene-input">
                Preplatené (55 %)
              </label>
              <div className="field-group">
                <UiNumberInput
                  id="preplatene"
                  inputId="preplatene-input"
                  value={preplatene}
                  minFractionDigits={2}
                  maxFractionDigits={2}
                  min={0}
                  suffix="€"
                  readOnly
                />
                <small className="field-hint">
                  Zostávajúci ročný limit za rok {rok || '-'}: {remainingLimitFormatted} € z {maxPreplatenieFormatted} €
                </small>
              </div>
            </div>

            <div className="form-row">
              <label className="form-label" htmlFor="datum-input">
                Dátum
              </label>
              <div className="field-group">
                <UiDatePicker
                  id="datum"
                  inputId="datum-input"
                  value={datum}
                  invalid={Boolean(errors.datum)}
                  onValueChange={val => {
                    setDatum(val)
                    setErrors(prev => ({ ...prev, datum: '' }))
                  }}
                />
                {errors.datum ? (
                  <small className="field-error">{errors.datum}</small>
                ) : dateYearMismatch ? (
                  <small className="field-hint field-hint--warn">
                    Rok v dátume ({datumYear}) sa líši od vybraného roka dokladu ({rok}).
                  </small>
                ) : null}
              </div>
            </div>

            <div className="form-row">
              <label className="form-label" htmlFor="schvalene">
                Stav
              </label>
              <UiSelect
                id="schvalene"
                value={schvalene}
                options={schvaleneOptions}
                onValueChange={val => setSchvalene(val as ApprovalStatus)}
              />
            </div>

            <div className="form-row">
              <label className="form-label" htmlFor="poznamka">
                Poznámka
              </label>
              <UiTextarea id="poznamka" value={poznamka} rows={3} className="form-field" autoResize onValueChange={setPoznamka} />
            </div>

            <div className="form-row">
              <label className="form-label" htmlFor="rok-input">
                Rok<span className="required-mark" aria-hidden="true">*</span>
              </label>
              <div className="field-group">
                <UiNumberInput
                  id="rok"
                  inputId="rok-input"
                  value={rok}
                  minFractionDigits={0}
                  maxFractionDigits={0}
                  min={1900}
                  max={2100}
                  invalid={Boolean(errors.rok)}
                  onValueChange={val => {
                    setRok(val)
                    setErrors(prev => ({ ...prev, rok: '' }))
                  }}
                />
                {errors.rok && <small className="field-error">{errors.rok}</small>}
              </div>
            </div>

            <div className="form-actions">
              <UiButton type="button" severity="secondary" outlined onClick={() => back()}>
                Zrušiť
              </UiButton>
              <UiButton type="submit" severity="primary" disabled={submitting} loading={submitting}>
                Pridať
              </UiButton>
            </div>
          </form>
        </div>
      </main>
    </div>
  )
}
