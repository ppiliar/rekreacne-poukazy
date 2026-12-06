import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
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
import type { ApprovalStatus, Doklad, DokladEditPayload, ViewName } from '../types/models'

export interface DokladyEditProps {
  compData?: DokladEditPayload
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

export function DokladyEdit({ compData, onSwitch }: DokladyEditProps) {
  const { getUiState } = useAppContext()

  const [docId, setDocId] = useState<number | null>(null)
  const [zamId, setZamId] = useState<number | null>(null)
  const [suma, setSuma] = useState<number | null>(0)
  const [datum, setDatum] = useState<Date | string | null>(null)
  const [schvalene, setSchvalene] = useState<ApprovalStatus>('Čakajúce')
  const [poznamka, setPoznamka] = useState('')
  const [rok, setRok] = useState<number | null>(() => new Date().getFullYear())
  const [existingPreplateneSchvaleneSum, setExistingPreplateneSchvaleneSum] = useState(0)
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [errors, setErrors] = useState({ suma: '', datum: '', rok: '' })

  const isInitializingRef = useRef(true)
  const initialSnapshotRef = useRef('')
  const existingLoadRequestIdRef = useRef(0)

  const loadExistingDoklady = useCallback(async (targetZamId: number | null, targetRok: number | null, currentDocId: number | null) => {
    const rokNum = Number(targetRok)
    if (!targetZamId || !Number.isInteger(rokNum) || rokNum < 1900 || rokNum > 2100) {
      setExistingPreplateneSchvaleneSum(0)
      return
    }

    const requestId = ++existingLoadRequestIdRef.current
    try {
      const doklady = await invoke<Doklad[]>('get_doklady', { zamId: targetZamId, rok: rokNum })
      if (requestId !== existingLoadRequestIdRef.current) return
      const approvedCents = doklady
        .filter(d => d.Schvalene === 'Schválené' && d.ID !== currentDocId)
        .reduce((sum, doc) => sum + toCents(doc.Preplatene), 0)
      setExistingPreplateneSchvaleneSum(fromCents(approvedCents))
    } catch {
      if (requestId !== existingLoadRequestIdRef.current) return
      setExistingPreplateneSchvaleneSum(0)
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    const loadDoklad = async () => {
      isInitializingRef.current = true
      setLoading(true)
      const dokladId = compData?.dokladId
      const targetZamId = compData?.zamId

      if (!dokladId || !targetZamId) {
        isInitializingRef.current = false
        setLoading(false)
        toastService.add({ severity: 'error', summary: 'Chyba', detail: 'Chýbajú údaje dokladu', life: 4000 })
        return
      }

      setDocId(dokladId)
      setZamId(targetZamId)

      try {
        const doklad = await invoke<Doklad>('get_doklad', { id: dokladId })
        if (cancelled) return

        const parsedDatum = parseDate(doklad.Datum)
        const nextSchvalene = doklad.Schvalene || 'Čakajúce'
        const nextPoznamka = doklad.Poznamka || ''

        setSuma(doklad.Suma)
        setDatum(parsedDatum)
        setSchvalene(nextSchvalene)
        setPoznamka(nextPoznamka)
        setRok(doklad.Rok)

        await loadExistingDoklady(targetZamId, doklad.Rok, dokladId)
        if (cancelled) return
        initialSnapshotRef.current = makeSnapshot(doklad.Suma, parsedDatum, nextSchvalene, nextPoznamka, doklad.Rok)
      } catch (error) {
        if (!cancelled) {
          toastService.add({ severity: 'error', summary: 'Chyba', detail: 'Chyba pri načítaní: ' + error, life: 4000 })
        }
      } finally {
        if (!cancelled) {
          isInitializingRef.current = false
          setLoading(false)
        }
      }
    }

    void loadDoklad()
    return () => {
      cancelled = true
    }
  }, [compData, loadExistingDoklady])

  useEffect(() => {
    if (!isInitializingRef.current) {
      void loadExistingDoklady(zamId, rok, docId)
    }
  }, [rok, zamId, docId, loadExistingDoklady])

  const [employeeName] = useState(() => {
    const emp = getUiState().currentEmployee
    const targetZamId = compData?.zamId
    if (!emp || emp.ID !== Number(targetZamId)) return ''
    return `${emp.Meno} ${emp.Priezvisko}`.trim()
  })

  const preplatene = useMemo(
    () => computePreplatene(suma, existingPreplateneSchvaleneSum, schvalene),
    [suma, existingPreplateneSchvaleneSum, schvalene]
  )

  const remainingLimitFormatted = useMemo(() => {
    const remainingCents = Math.max(0, MAX_PREPLATENIE_CENTS - toCents(existingPreplateneSchvaleneSum))
    return formatDecimal(fromCents(remainingCents))
  }, [existingPreplateneSchvaleneSum])

  const maxPreplatenieFormatted = useMemo(() => formatDecimal(MAX_PREPLATENIE), [])

  const datumYear = useMemo(() => {
    const parsed = parseDate(datum)
    return parsed ? parsed.getFullYear() : null
  }, [datum])

  const dateYearMismatch = useMemo(() => {
    const rokNum = Number(rok)
    return Boolean(datumYear && Number.isInteger(rokNum) && rokNum >= 1900 && rokNum <= 2100 && datumYear !== rokNum)
  }, [datumYear, rok])

  const back = (force = false) => {
    const isDirty = Boolean(initialSnapshotRef.current) && makeSnapshot(suma, datum, schvalene, poznamka, rok) !== initialSnapshotRef.current
    if (!force && isDirty) {
      confirmService.require({
        header: 'Neuložené zmeny',
        message: 'Máte neuložené zmeny. Naozaj chcete odísť?',
        acceptLabel: 'Odísť',
        rejectLabel: 'Zostať',
        acceptClass: 'p-button-danger',
        rejectClass: 'p-button-secondary',
        accept: () => {
          onSwitch('Doklady', compData?.zamId)
        }
      })
      return
    }
    onSwitch('Doklady', compData?.zamId)
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (submitting || loading) return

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
      await invoke('update_doklad', {
        id: docId,
        suma: parsedSuma,
        datum: formatDate(datum) || '-',
        schvalene,
        poznamka,
        rok: rokNum
      })
      toastService.add({ severity: 'success', summary: 'OK', detail: 'Zmeny boli uložené', life: 2500 })
      back(true)
    } catch (error) {
      toastService.add({ severity: 'error', summary: 'Chyba', detail: 'Chyba pri ukladaní: ' + error, life: 4000 })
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
          <h1 className="form-title">Upraviť doklad</h1>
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
                  disabled={loading}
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
                  disabled={loading}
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
                disabled={loading}
                onValueChange={val => setSchvalene(val as ApprovalStatus)}
              />
            </div>

            <div className="form-row">
              <label className="form-label" htmlFor="poznamka">
                Poznámka
              </label>
              <UiTextarea
                id="poznamka"
                value={poznamka}
                rows={3}
                className="form-field"
                disabled={loading}
                autoResize
                onValueChange={setPoznamka}
              />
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
                  disabled={loading}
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
              <UiButton type="submit" severity="primary" disabled={submitting || loading} loading={submitting}>
                Uložiť
              </UiButton>
            </div>
          </form>
        </div>
      </main>
    </div>
  )
}
