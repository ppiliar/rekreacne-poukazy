import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { ArrowLeft as ArrowLeftIcon } from 'lucide-react'
import { useAppContext } from '../context/AppContext'
import { ThemeToggle } from './ThemeToggle'
import { UiButton } from './ui/UiButton'
import { UiCheckbox } from './ui/UiCheckbox'
import { UiDatePicker } from './ui/UiDatePicker'
import { UiInput } from './ui/UiInput'
import { UiNumberInput } from './ui/UiNumberInput'
import { UiSelect } from './ui/UiSelect'
import { UiTextarea } from './ui/UiTextarea'
import { confirmService } from '../utils/confirm'
import { formatDate, parseDate } from '../utils/dateFormat'
import { MAX_PREPLATENIE, MAX_PREPLATENIE_CENTS, computePreplatene, fromCents, toCents } from '../utils/money'
import { formatDecimal, parseDecimal } from '../utils/numberFormat'
import { getSportEligibilityWarnings, validateSportStructure } from '../utils/sportValidation'
import { toastService } from '../utils/toast'
import type { ApprovalStatus, SportDoklad, ViewName } from '../types/models'

export interface SportDokladyAddProps {
  compData?: number | string
  onSwitch: (componentName: ViewName, data?: unknown) => void
}

interface SportFormState {
  dietaMeno: string
  dietaPriezvisko: string
  dietaDatumNarodenia: Date | string | null
  organizaciaNazov: string
  obdobieOd: Date | string | null
  obdobieDo: Date | string | null
  clenstvo6m: boolean
  trvalyPobytSR: boolean
  suma: number | null
  datum: Date | string | null
  schvalene: ApprovalStatus
  poznamka: string
  rok: number | null
}

const schvaleneOptions: ApprovalStatus[] = ['Schválené', 'Čakajúce', 'Zamietnuté']

function makeSnapshot(form: SportFormState): string {
  return JSON.stringify({
    dietaMeno: form.dietaMeno,
    dietaPriezvisko: form.dietaPriezvisko,
    dietaDatumNarodenia: formatDate(form.dietaDatumNarodenia) ?? String(form.dietaDatumNarodenia ?? ''),
    organizaciaNazov: form.organizaciaNazov,
    obdobieOd: formatDate(form.obdobieOd) ?? String(form.obdobieOd ?? ''),
    obdobieDo: formatDate(form.obdobieDo) ?? String(form.obdobieDo ?? ''),
    clenstvo6m: form.clenstvo6m,
    trvalyPobytSR: form.trvalyPobytSR,
    suma: form.suma,
    datum: formatDate(form.datum) ?? String(form.datum ?? ''),
    schvalene: form.schvalene,
    poznamka: form.poznamka,
    rok: form.rok
  })
}

export function SportDokladyAdd({ compData, onSwitch }: SportDokladyAddProps) {
  const { getUiState } = useAppContext()

  const [form, setForm] = useState<SportFormState>(() => ({
    dietaMeno: '',
    dietaPriezvisko: '',
    dietaDatumNarodenia: null,
    organizaciaNazov: '',
    obdobieOd: null,
    obdobieDo: null,
    clenstvo6m: false,
    trvalyPobytSR: true,
    suma: null,
    datum: null,
    schvalene: 'Čakajúce',
    poznamka: '',
    rok: getUiState().selectedRokByScope[`sport:${compData}`] ?? new Date().getFullYear()
  }))

  const [errors, setErrors] = useState({
    dietaDatumNarodenia: '',
    obdobieOd: '',
    obdobieDo: '',
    suma: '',
    datum: '',
    rok: ''
  })

  const [existingPreplateneSchvaleneSum, setExistingPreplateneSchvaleneSum] = useState(0)
  const [submitting, setSubmitting] = useState(false)
  const [initialSnapshot] = useState(() => makeSnapshot(form))
  const existingLoadRequestIdRef = useRef(0)

  useEffect(() => {
    const rokNum = Number(form.rok)
    if (!Number.isInteger(rokNum) || rokNum < 1900 || rokNum > 2100) {
      return
    }

    const requestId = ++existingLoadRequestIdRef.current
    invoke<SportDoklad[]>('get_sport_doklady', { zamId: compData, rok: rokNum })
      .then(doklady => {
        if (requestId !== existingLoadRequestIdRef.current) return
        const approvedCents = doklady
          .filter(d => d.Schvalene === 'Schválené')
          .reduce((sum, doc) => sum + toCents(doc.Preplatene), 0)
        setExistingPreplateneSchvaleneSum(fromCents(approvedCents))
      })
      .catch(() => {
        if (requestId !== existingLoadRequestIdRef.current) return
        setExistingPreplateneSchvaleneSum(0)
      })
  }, [compData, form.rok])

  const [employeeName] = useState(() => {
    const emp = getUiState().currentEmployee
    if (!emp || emp.ID !== Number(compData)) return ''
    return `${emp.Meno} ${emp.Priezvisko}`.trim()
  })

  const isRokValid = useMemo(() => {
    const rokNum = Number(form.rok)
    return Number.isInteger(rokNum) && rokNum >= 1900 && rokNum <= 2100
  }, [form.rok])

  const effectiveExistingSum = isRokValid ? existingPreplateneSchvaleneSum : 0

  const preplatene = useMemo(
    () => computePreplatene(form.suma, effectiveExistingSum, form.schvalene),
    [form.suma, effectiveExistingSum, form.schvalene]
  )

  const eligibilityWarnings = useMemo(() => getSportEligibilityWarnings(form), [form])

  const remainingLimitFormatted = useMemo(() => {
    const remainingCents = Math.max(0, MAX_PREPLATENIE_CENTS - toCents(effectiveExistingSum))
    return formatDecimal(fromCents(remainingCents))
  }, [effectiveExistingSum])

  const maxPreplatenieFormatted = useMemo(() => formatDecimal(MAX_PREPLATENIE), [])

  const datumYear = useMemo(() => {
    const parsed = parseDate(form.datum)
    return parsed ? parsed.getFullYear() : null
  }, [form.datum])

  const dateYearMismatch = useMemo(() => {
    const rokNum = Number(form.rok)
    return Boolean(datumYear && Number.isInteger(rokNum) && rokNum >= 1900 && rokNum <= 2100 && datumYear !== rokNum)
  }, [datumYear, form.rok])

  const isDirty = makeSnapshot(form) !== initialSnapshot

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
          onSwitch('SportDoklady', compData)
        }
      })
      return
    }
    onSwitch('SportDoklady', compData)
  }

  const applyValidationError = (validationError: string) => {
    const sumaNum = parseDecimal(form.suma)
    if (!sumaNum || sumaNum <= 0) {
      setErrors(prev => ({ ...prev, suma: validationError }))
      document.getElementById('suma-input')?.focus()
      return
    }

    const rokNum = Number(form.rok)
    if (!Number.isInteger(rokNum) || rokNum < 1900 || rokNum > 2100) {
      setErrors(prev => ({ ...prev, rok: validationError }))
      document.getElementById('rok-input')?.focus()
      return
    }

    const dateMap: Array<{
      key: 'dietaDatumNarodenia' | 'obdobieOd' | 'obdobieDo' | 'datum'
      inputId: string
    }> = [
      { key: 'dietaDatumNarodenia', inputId: 'dieta_datum-input' },
      { key: 'obdobieOd', inputId: 'obdobie_od-input' },
      { key: 'obdobieDo', inputId: 'obdobie_do-input' },
      { key: 'datum', inputId: 'datum-input' }
    ]

    for (const item of dateMap) {
      const val = form[item.key] as unknown
      if (val !== null && val !== undefined && val !== '' && val !== '-' && !formatDate(form[item.key])) {
        setErrors(prev => ({ ...prev, [item.key]: validationError }))
        document.getElementById(item.inputId)?.focus()
        return
      }
    }

    if (validationError.includes('Obdobie')) {
      setErrors(prev => ({ ...prev, obdobieOd: validationError, obdobieDo: validationError }))
      document.getElementById('obdobie_do-input')?.focus()
    }
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (submitting) return

    setErrors({
      dietaDatumNarodenia: '',
      obdobieOd: '',
      obdobieDo: '',
      suma: '',
      datum: '',
      rok: ''
    })

    const validationError = validateSportStructure(form)
    if (validationError) {
      applyValidationError(validationError)
      toastService.add({ severity: 'warn', summary: 'Upozornenie', detail: validationError, life: 3000 })
      return
    }

    const hasEligibilityWarnings = form.schvalene === 'Schválené' && eligibilityWarnings.length > 0

    setSubmitting(true)
    try {
      await invoke('add_sport_doklad', {
        suma: parseDecimal(form.suma),
        datum: formatDate(form.datum) || '-',
        schvalene: form.schvalene,
        poznamka: form.poznamka,
        rok: Number(form.rok),
        zamId: compData,
        dietaMeno: form.dietaMeno,
        dietaPriezvisko: form.dietaPriezvisko,
        dietaDatumNarodenia: formatDate(form.dietaDatumNarodenia) || '',
        organizaciaNazov: form.organizaciaNazov,
        obdobieOd: formatDate(form.obdobieOd) || '',
        obdobieDo: formatDate(form.obdobieDo) || '',
        clenstvo6m: form.clenstvo6m ? 1 : 0,
        trvalyPobytSr: form.trvalyPobytSR ? 1 : 0
      })

      if (hasEligibilityWarnings) {
        toastService.add({
          severity: 'warn',
          summary: 'Upozornenie',
          detail: 'Doklad bol uložený, ale niektoré zákonné podmienky nie sú splnené.',
          life: 4000
        })
      } else {
        toastService.add({ severity: 'success', summary: 'OK', detail: 'Doklad bol pridaný', life: 2500 })
      }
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
        <div className="form-container form-container--wide">
          <h1 className="form-title">Pridať športový doklad</h1>
          {employeeName && (
            <p className="form-subtitle">
              Zamestnanec: <strong>{employeeName}</strong>
            </p>
          )}

          <form onSubmit={e => void submit(e)} className="form" noValidate>
            <div className="form-row">
              <label className="form-label" htmlFor="dieta_meno">
                Dieťa – meno
              </label>
              <UiInput
                id="dieta_meno"
                value={form.dietaMeno}
                className="form-field"
                onValueChange={val => setForm(prev => ({ ...prev, dietaMeno: val }))}
              />
            </div>

            <div className="form-row">
              <label className="form-label" htmlFor="dieta_priezvisko">
                Dieťa – priezvisko
              </label>
              <UiInput
                id="dieta_priezvisko"
                value={form.dietaPriezvisko}
                className="form-field"
                onValueChange={val => setForm(prev => ({ ...prev, dietaPriezvisko: val }))}
              />
            </div>

            <div className="form-row">
              <label className="form-label" htmlFor="dieta_datum-input">
                Dieťa – dátum narodenia
              </label>
              <div className="field-group">
                <UiDatePicker
                  id="dieta_datum"
                  inputId="dieta_datum-input"
                  value={form.dietaDatumNarodenia}
                  invalid={Boolean(errors.dietaDatumNarodenia)}
                  onValueChange={val => {
                    setForm(prev => ({ ...prev, dietaDatumNarodenia: val }))
                    setErrors(prev => ({ ...prev, dietaDatumNarodenia: '' }))
                  }}
                />
                {errors.dietaDatumNarodenia && <small className="field-error">{errors.dietaDatumNarodenia}</small>}
              </div>
            </div>

            <div className="form-row">
              <label className="form-label" htmlFor="organizacia">
                Organizácia
              </label>
              <UiInput
                id="organizacia"
                value={form.organizaciaNazov}
                className="form-field"
                onValueChange={val => setForm(prev => ({ ...prev, organizaciaNazov: val }))}
              />
            </div>

            <div className="form-row">
              <label className="form-label" htmlFor="obdobie_od-input">
                Obdobie od
              </label>
              <div className="field-group">
                <UiDatePicker
                  id="obdobie_od"
                  inputId="obdobie_od-input"
                  value={form.obdobieOd}
                  invalid={Boolean(errors.obdobieOd)}
                  onValueChange={val => {
                    setForm(prev => ({ ...prev, obdobieOd: val }))
                    setErrors(prev => ({ ...prev, obdobieOd: '', obdobieDo: '' }))
                  }}
                />
                {errors.obdobieOd && <small className="field-error">{errors.obdobieOd}</small>}
              </div>
            </div>

            <div className="form-row">
              <label className="form-label" htmlFor="obdobie_do-input">
                Obdobie do
              </label>
              <div className="field-group">
                <UiDatePicker
                  id="obdobie_do"
                  inputId="obdobie_do-input"
                  value={form.obdobieDo}
                  invalid={Boolean(errors.obdobieDo)}
                  onValueChange={val => {
                    setForm(prev => ({ ...prev, obdobieDo: val }))
                    setErrors(prev => ({ ...prev, obdobieOd: '', obdobieDo: '' }))
                  }}
                />
                {errors.obdobieDo && <small className="field-error">{errors.obdobieDo}</small>}
              </div>
            </div>

            <div className="form-row">
              <label className="form-label" htmlFor="clenstvo">
                Členstvo min. 6 mesiacov
              </label>
              <div className="checkbox-wrap">
                <UiCheckbox
                  id="clenstvo"
                  checked={form.clenstvo6m}
                  onCheckedChange={checked => setForm(prev => ({ ...prev, clenstvo6m: checked }))}
                />
              </div>
            </div>

            <div className="form-row">
              <label className="form-label" htmlFor="pobyt">
                Trvalý pobyt SR
              </label>
              <div className="checkbox-wrap">
                <UiCheckbox
                  id="pobyt"
                  checked={form.trvalyPobytSR}
                  onCheckedChange={checked => setForm(prev => ({ ...prev, trvalyPobytSR: checked }))}
                />
              </div>
            </div>

            {eligibilityWarnings.length > 0 && (
              <div className="eligibility-warning" role="alert">
                <strong>Upozornenie k zákonným podmienkam:</strong>
                <ul>
                  {eligibilityWarnings.map((warning, idx) => (
                    <li key={idx}>{warning}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="form-row">
              <label className="form-label" htmlFor="suma-input">
                Suma<span className="required-mark" aria-hidden="true">*</span>
              </label>
              <div className="field-group">
                <UiNumberInput
                  id="suma"
                  inputId="suma-input"
                  value={form.suma}
                  minFractionDigits={2}
                  maxFractionDigits={2}
                  min={0}
                  suffix="€"
                  invalid={Boolean(errors.suma)}
                  onValueChange={val => {
                    setForm(prev => ({ ...prev, suma: val }))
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
                  Zostávajúci ročný limit za rok {form.rok || '-'}: {remainingLimitFormatted} € z {maxPreplatenieFormatted} €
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
                  value={form.datum}
                  invalid={Boolean(errors.datum)}
                  onValueChange={val => {
                    setForm(prev => ({ ...prev, datum: val }))
                    setErrors(prev => ({ ...prev, datum: '' }))
                  }}
                />
                {errors.datum ? (
                  <small className="field-error">{errors.datum}</small>
                ) : dateYearMismatch ? (
                  <small className="field-hint field-hint--warn">
                    Rok v dátume ({datumYear}) sa líši od vybraného roka dokladu ({form.rok}).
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
                value={form.schvalene}
                options={schvaleneOptions}
                onValueChange={val => setForm(prev => ({ ...prev, schvalene: val as ApprovalStatus }))}
              />
            </div>

            <div className="form-row">
              <label className="form-label" htmlFor="poznamka">
                Poznámka
              </label>
              <UiTextarea
                id="poznamka"
                value={form.poznamka}
                rows={3}
                className="form-field"
                autoResize
                onValueChange={val => setForm(prev => ({ ...prev, poznamka: val }))}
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
                  value={form.rok}
                  minFractionDigits={0}
                  maxFractionDigits={0}
                  min={1900}
                  max={2100}
                  invalid={Boolean(errors.rok)}
                  onValueChange={val => {
                    setForm(prev => ({ ...prev, rok: val }))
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
