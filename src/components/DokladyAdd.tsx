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
import {
  PREPLATENIE_RATE_PERCENT,
  computeAnnualLimit,
  computeAnnualLimitCents,
  computePreplatene,
  formatUvazokPercent,
  fromCents,
  normalizeUvazokPercent,
  toCents
} from '../utils/money'
import { formatDecimal, parseDecimal } from '../utils/numberFormat'
import { toastService } from '../utils/toast'
import type { ApprovalStatus, Doklad, ViewName, Zamestnanec } from '../types/models'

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
  const { getUiState, setSelectedRok, setBeforeNavigate } = useAppContext()

  const zamId = Number(compData)
  const isValidZamId = Number.isInteger(zamId)
  const scopeKey = `employee:${zamId}`

  const [rok, setRok] = useState<number | null>(
    () => getUiState().selectedRokByScope[scopeKey] ?? new Date().getFullYear()
  )
  const [suma, setSuma] = useState<number | null>(null)
  const [datum, setDatum] = useState<Date | string | null>(null)
  const [schvalene, setSchvalene] = useState<ApprovalStatus>('Čakajúce')
  const [poznamka, setPoznamka] = useState('')
  const [existingPreplateneSum, setExistingPreplateneSum] = useState(0)
  const [existingLoadError, setExistingLoadError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [errors, setErrors] = useState({ suma: '', datum: '', rok: '' })

  const [initialSnapshot] = useState(() => makeSnapshot(null, null, 'Čakajúce', '', rok))
  const existingLoadRequestIdRef = useRef(0)

  const isDirty = makeSnapshot(suma, datum, schvalene, poznamka, rok) !== initialSnapshot
  const isDirtyRef = useRef(isDirty)

  useEffect(() => {
    isDirtyRef.current = isDirty
  }, [isDirty])

  useEffect(() => {
    document.getElementById('rok-input')?.focus()
  }, [])

  useEffect(() => {
    setBeforeNavigate(() => {
      if (!isDirtyRef.current) return true
      return new Promise<boolean>(resolve => {
        confirmService.require({
          header: 'Neuložené zmeny',
          message: 'Máte neuložené zmeny. Naozaj chcete odísť?',
          acceptLabel: 'Odísť',
          rejectLabel: 'Zostať',
          severity: 'danger',
          accept: () => resolve(true),
          reject: () => resolve(false)
        })
      })
    })
    return () => setBeforeNavigate(null)
  }, [setBeforeNavigate])

  const isRokValid = useMemo(() => {
    const rokNum = Number(rok)
    return Number.isInteger(rokNum) && rokNum >= 1900 && rokNum <= 2100
  }, [rok])

  useEffect(() => {
    const rokNum = Number(rok)
    if (!isValidZamId || !Number.isInteger(rokNum) || rokNum < 1900 || rokNum > 2100) {
      return
    }

    let cancelled = false
    const requestId = ++existingLoadRequestIdRef.current

    invoke<Doklad[]>('get_doklady', { zamId, rok: rokNum })
      .then(doklady => {
        if (cancelled || requestId !== existingLoadRequestIdRef.current) return
        const approvedCents = doklady
          .filter(d => d.Schvalene === 'Schválené')
          .reduce((sum, doc) => sum + toCents(doc.Preplatene), 0)
        setExistingPreplateneSum(fromCents(approvedCents))
        setExistingLoadError(null)
      })
      .catch(error => {
        if (cancelled || requestId !== existingLoadRequestIdRef.current) return
        setExistingLoadError('Nepodarilo sa načítať zostávajúci ročný limit.')
        toastService.add({
          severity: 'error',
          summary: 'Chyba',
          detail: 'Chyba pri načítaní existujúcich dokladov: ' + error,
          life: 4000
        })
      })

    return () => {
      cancelled = true
    }
  }, [isValidZamId, zamId, rok])

  const [employeeName, setEmployeeName] = useState(() => {
    const emp = getUiState().currentEmployee
    if (!emp || emp.ID !== zamId) return ''
    return `${emp.Meno} ${emp.Priezvisko}`.trim()
  })
  const [employeeUvazok, setEmployeeUvazok] = useState<number>(() => {
    const emp = getUiState().currentEmployee
    if (!emp || emp.ID !== zamId) return 100
    return normalizeUvazokPercent(emp.UvazokPercent)
  })

  useEffect(() => {
    if (!isValidZamId) return
    let cancelled = false
    invoke<Zamestnanec>('get_zamestnanec', { id: zamId })
      .then(emp => {
        if (cancelled || !emp) return
        setEmployeeName(`${emp.Meno} ${emp.Priezvisko}`.trim())
        setEmployeeUvazok(normalizeUvazokPercent(emp.UvazokPercent))
      })
      .catch(() => {
        // Fallback to AppContext currentEmployee state
      })
    return () => {
      cancelled = true
    }
  }, [isValidZamId, zamId])

  const effectiveExistingSum = isRokValid && !existingLoadError ? existingPreplateneSum : 0
  const annualLimitCents = useMemo(() => computeAnnualLimitCents(employeeUvazok), [employeeUvazok])
  const annualLimit = useMemo(() => computeAnnualLimit(employeeUvazok), [employeeUvazok])

  const preplatene = useMemo(
    () => computePreplatene(suma, effectiveExistingSum, schvalene, employeeUvazok),
    [suma, effectiveExistingSum, schvalene, employeeUvazok]
  )

  const remainingCents = useMemo(
    () => Math.max(0, annualLimitCents - toCents(effectiveExistingSum)),
    [annualLimitCents, effectiveExistingSum]
  )

  const requestedCents = useMemo(() => {
    const sumaCents = toCents(suma)
    if (sumaCents <= 0) return 0
    return Math.floor((sumaCents * PREPLATENIE_RATE_PERCENT + 50) / 100)
  }, [suma])

  const remainingLimitFormatted = useMemo(() => formatDecimal(fromCents(remainingCents)), [remainingCents])
  const maxPreplatenieFormatted = useMemo(() => formatDecimal(annualLimit), [annualLimit])

  const preplateneHint: { text: string; warn: boolean } | null = (() => {
    if (existingLoadError || !isRokValid) return null
    if (remainingCents <= 0) {
      return {
        text: `Ročný limit za rok ${rok} (${maxPreplatenieFormatted} €) je vyčerpaný – preplatí sa 0,00 €`,
        warn: true
      }
    }
    if (schvalene !== 'Zamietnuté' && toCents(suma) > 0 && requestedCents > remainingCents) {
      return {
        text: `Krátené na zostávajúci limit ${remainingLimitFormatted} € (55 % by bolo ${formatDecimal(fromCents(requestedCents))} €)`,
        warn: true
      }
    }
    return {
      text: `Zostáva z limitu ${rok}: ${remainingLimitFormatted} €`,
      warn: false
    }
  })()

  const datumYear = useMemo(() => {
    const parsed = parseDate(datum)
    return parsed ? parsed.getFullYear() : null
  }, [datum])

  const dateYearMismatch = useMemo(() => {
    const rokNum = Number(rok)
    return Boolean(datumYear && Number.isInteger(rokNum) && rokNum >= 1900 && rokNum <= 2100 && datumYear !== rokNum)
  }, [datumYear, rok])

  const back = (force = false) => {
    if (!force && isDirty) {
      confirmService.require({
        header: 'Neuložené zmeny',
        message: 'Máte neuložené zmeny. Naozaj chcete odísť?',
        acceptLabel: 'Odísť',
        rejectLabel: 'Zostať',
        severity: 'danger',
        accept: () => {
          onSwitch('Doklady', zamId)
        }
      })
      return
    }
    onSwitch('Doklady', zamId)
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (submitting) return
    if (!isValidZamId) {
      toastService.add({ severity: 'error', summary: 'Chyba', detail: 'Neplatné ID zamestnanca', life: 4000 })
      return
    }

    setErrors({ suma: '', datum: '', rok: '' })

    const rokNum = Number(rok)
    if (!Number.isInteger(rokNum) || rokNum < 1900 || rokNum > 2100) {
      setErrors(prev => ({ ...prev, rok: 'Zadajte platný rok (1900 – 2100)' }))
      toastService.add({ severity: 'warn', summary: 'Upozornenie', detail: 'Zadajte platný rok (1900 – 2100)', life: 3000 })
      document.getElementById('rok-input')?.focus()
      return
    }

    const parsedSuma = parseDecimal(suma)
    if (!parsedSuma || toCents(parsedSuma) <= 0 || parsedSuma > 1_000_000_000) {
      setErrors(prev => ({ ...prev, suma: 'Zadajte platnú sumu väčšiu ako 0,00 €' }))
      toastService.add({ severity: 'warn', summary: 'Upozornenie', detail: 'Zadajte platnú sumu', life: 3000 })
      document.getElementById('suma-input')?.focus()
      return
    }

    const rawDatum = datum as unknown
    const hasRawDatum =
      rawDatum !== null &&
      rawDatum !== undefined &&
      (typeof rawDatum !== 'string' || (rawDatum.trim() !== '' && rawDatum.trim() !== '-'))
    const formattedDatum = formatDate(datum)

    if (hasRawDatum && !formattedDatum) {
      setErrors(prev => ({ ...prev, datum: 'Zadajte platný dátum (dd.mm.rrrr)' }))
      toastService.add({ severity: 'warn', summary: 'Upozornenie', detail: 'Zadajte platný dátum', life: 3000 })
      document.getElementById('datum-input')?.focus()
      return
    }

    if (schvalene === 'Schválené') {
      if (!formattedDatum) {
        setErrors(prev => ({ ...prev, datum: 'Pri schválenom doklade je povinné vyplniť dátum.' }))
        toastService.add({
          severity: 'warn',
          summary: 'Upozornenie',
          detail: 'Pri schválenom doklade je povinné vyplniť dátum.',
          life: 3500
        })
        document.getElementById('datum-input')?.focus()
        return
      }
      const parsedDatum = parseDate(formattedDatum)
      if (!parsedDatum || parsedDatum.getFullYear() !== rokNum) {
        setErrors(prev => ({ ...prev, datum: `Rok dátumu (${parsedDatum?.getFullYear() ?? '-'}) sa musí zhodovať s rokom dokladu (${rokNum}).` }))
        toastService.add({
          severity: 'warn',
          summary: 'Upozornenie',
          detail: 'Rok dátumu sa musí zhodovať s vybraným rokom dokladu.',
          life: 3500
        })
        document.getElementById('datum-input')?.focus()
        return
      }
    }

    setSubmitting(true)
    try {
      await invoke('add_doklad', {
        suma: parsedSuma,
        datum: formattedDatum || '-',
        schvalene,
        poznamka: poznamka.trim(),
        rok: rokNum,
        zamId
      })
      setSelectedRok(scopeKey, rokNum)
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
            <p className="form-subtitle" style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <span>
                Zamestnanec: <strong>{employeeName}</strong>
              </span>
              {employeeUvazok < 100 && (
                <span className="uvazok-badge" title={`Úväzok: ${formatUvazokPercent(employeeUvazok)}`}>
                  {formatUvazokPercent(employeeUvazok)}
                </span>
              )}
            </p>
          )}

          <form onSubmit={e => void submit(e)} className="form" noValidate>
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
                    setExistingLoadError(null)
                    setErrors(prev => ({ ...prev, rok: '' }))
                  }}
                />
                {errors.rok && <small className="field-error">{errors.rok}</small>}
              </div>
            </div>

            <div className="form-row">
              <label className="form-label" htmlFor="suma-input">
                Suma dokladu<span className="required-mark" aria-hidden="true">*</span>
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
                {existingLoadError ? (
                  <small className="field-error">{existingLoadError}</small>
                ) : preplateneHint ? (
                  <small className={preplateneHint.warn ? 'field-hint field-hint--warn' : 'field-hint'}>
                    {preplateneHint.text}
                  </small>
                ) : null}
              </div>
            </div>

            <div className="form-row">
              <label className="form-label" htmlFor="datum-input">
                Dátum
                {schvalene === 'Schválené' && <span className="required-mark" aria-hidden="true">*</span>}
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
                ) : dateYearMismatch && datumYear ? (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <small className="field-hint field-hint--warn">
                      Rok v dátume ({datumYear}) sa líši od vybraného roka dokladu ({rok}).
                    </small>
                    <UiButton
                      type="button"
                      size="small"
                      severity="secondary"
                      outlined
                      onClick={() => {
                        setRok(datumYear)
                        setErrors(prev => ({ ...prev, rok: '', datum: '' }))
                      }}
                    >
                      {`Nastaviť rok na ${datumYear}`}
                    </UiButton>
                  </div>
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
                onValueChange={val => {
                  setSchvalene(val as ApprovalStatus)
                  setErrors(prev => ({ ...prev, datum: '' }))
                }}
              />
            </div>

            <div className="form-row">
              <label className="form-label" htmlFor="poznamka">
                Poznámka
              </label>
              <UiTextarea id="poznamka" value={poznamka} rows={3} className="form-field" autoResize onValueChange={setPoznamka} />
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
