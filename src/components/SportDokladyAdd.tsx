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
import {
  getSportEligibilityWarnings,
  validateSportStructureWithField,
  type SportValidationField
} from '../utils/sportValidation'
import { toastService } from '../utils/toast'
import type { ApprovalStatus, SportChildProfile, SportDoklad, ViewName, Zamestnanec } from '../types/models'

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

const fieldInputIdMap: Record<SportValidationField, string> = {
  suma: 'suma-input',
  rok: 'rok-input',
  dietaDatumNarodenia: 'dieta_datum-input',
  obdobieOd: 'obdobie_od-input',
  obdobieDo: 'obdobie_do-input',
  datum: 'datum-input'
}

const fieldDateErrorLabel: Partial<Record<SportValidationField, string>> = {
  dietaDatumNarodenia: 'Zadajte platný dátum narodenia dieťaťa (dd.mm.rrrr)',
  obdobieOd: 'Zadajte platný dátum začiatku obdobia (dd.mm.rrrr)',
  obdobieDo: 'Zadajte platný dátum konca obdobia (dd.mm.rrrr)',
  datum: 'Zadajte platný dátum dokladu (dd.mm.rrrr)'
}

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

function formatProfileLabel(profile: SportChildProfile): string {
  const childName = `${profile.DietaMeno ?? ''} ${profile.DietaPriezvisko ?? ''}`.trim()
  const org = (profile.OrganizaciaNazov ?? '').trim()
  if (childName && org) return `${childName} – ${org}`
  return childName || org || 'Predchádzajúci profil'
}

export function SportDokladyAdd({ compData, onSwitch }: SportDokladyAddProps) {
  const { getUiState, setSelectedRok, setBeforeNavigate } = useAppContext()

  const zamId = Number(compData)
  const isValidZamId = Number.isInteger(zamId)
  const scopeKey = `employee:${zamId}`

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
    rok: getUiState().selectedRokByScope[scopeKey] ?? new Date().getFullYear()
  }))

  const [errors, setErrors] = useState({
    dietaDatumNarodenia: '',
    obdobieOd: '',
    obdobieDo: '',
    suma: '',
    datum: '',
    rok: ''
  })

  const [childProfiles, setChildProfiles] = useState<SportChildProfile[]>([])
  const [eligibilityTouched, setEligibilityTouched] = useState(false)
  const [existingPreplateneSchvaleneSum, setExistingPreplateneSchvaleneSum] = useState(0)
  const [existingLoadError, setExistingLoadError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [initialSnapshot] = useState(() => makeSnapshot(form))
  const existingLoadRequestIdRef = useRef(0)
  const mountedRef = useRef(true)

  const isDirty = makeSnapshot(form) !== initialSnapshot
  const isDirtyRef = useRef(isDirty)

  useEffect(() => {
    isDirtyRef.current = isDirty
  }, [isDirty])

  useEffect(() => {
    mountedRef.current = true
    document.getElementById('rok-input')?.focus()
    return () => {
      mountedRef.current = false
    }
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

  useEffect(() => {
    if (!isValidZamId) return
    let cancelled = false
    invoke<SportChildProfile[]>('get_sport_child_profiles', { zamId })
      .then(profiles => {
        if (!cancelled && Array.isArray(profiles)) {
          setChildProfiles(profiles)
        }
      })
      .catch(() => {
        // Autofill profiles are optional; ignore errors.
      })
    return () => {
      cancelled = true
    }
  }, [isValidZamId, zamId])

  const isRokValid = useMemo(() => {
    const rokNum = Number(form.rok)
    return Number.isInteger(rokNum) && rokNum >= 1900 && rokNum <= 2100
  }, [form.rok])

  useEffect(() => {
    const rokNum = Number(form.rok)
    if (!isValidZamId || !Number.isInteger(rokNum) || rokNum < 1900 || rokNum > 2100) {
      return
    }

    let cancelled = false
    const requestId = ++existingLoadRequestIdRef.current

    invoke<SportDoklad[]>('get_sport_doklady', { zamId, rok: rokNum })
      .then(doklady => {
        if (cancelled || requestId !== existingLoadRequestIdRef.current) return
        const approvedCents = doklady
          .filter(d => d.Schvalene === 'Schválené')
          .reduce((sum, doc) => sum + toCents(doc.Preplatene), 0)
        setExistingPreplateneSchvaleneSum(fromCents(approvedCents))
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
  }, [isValidZamId, zamId, form.rok])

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

  const effectiveExistingSum = isRokValid && !existingLoadError ? existingPreplateneSchvaleneSum : 0
  const annualLimitCents = useMemo(() => computeAnnualLimitCents(employeeUvazok), [employeeUvazok])
  const annualLimit = useMemo(() => computeAnnualLimit(employeeUvazok), [employeeUvazok])

  const preplatene = useMemo(
    () => computePreplatene(form.suma, effectiveExistingSum, form.schvalene, employeeUvazok),
    [form.suma, effectiveExistingSum, form.schvalene, employeeUvazok]
  )

  const eligibilityWarnings = useMemo(() => getSportEligibilityWarnings(form), [form])
  const showEligibilityBanner =
    eligibilityWarnings.length > 0 && (eligibilityTouched || form.schvalene === 'Schválené')

  const remainingCents = useMemo(
    () => Math.max(0, annualLimitCents - toCents(effectiveExistingSum)),
    [annualLimitCents, effectiveExistingSum]
  )

  const requestedCents = useMemo(() => {
    const sumaCents = toCents(form.suma)
    if (sumaCents <= 0) return 0
    return Math.floor((sumaCents * PREPLATENIE_RATE_PERCENT + 50) / 100)
  }, [form.suma])

  const remainingLimitFormatted = useMemo(() => formatDecimal(fromCents(remainingCents)), [remainingCents])
  const maxPreplatenieFormatted = useMemo(() => formatDecimal(annualLimit), [annualLimit])

  const preplateneHint: { text: string; warn: boolean } | null = (() => {
    if (existingLoadError || !isRokValid) return null
    if (remainingCents <= 0) {
      return {
        text: `Ročný limit za rok ${form.rok} (${maxPreplatenieFormatted} €) je vyčerpaný – preplatí sa 0,00 €`,
        warn: true
      }
    }
    if (form.schvalene !== 'Zamietnuté' && toCents(form.suma) > 0 && requestedCents > remainingCents) {
      return {
        text: `Krátené na zostávajúci limit ${remainingLimitFormatted} € (55 % by bolo ${formatDecimal(fromCents(requestedCents))} €)`,
        warn: true
      }
    }
    return {
      text: `Zostáva z limitu ${form.rok}: ${remainingLimitFormatted} € (spoločný limit pre všetky deti)`,
      warn: false
    }
  })()

  const datumYear = useMemo(() => {
    const parsed = parseDate(form.datum)
    return parsed ? parsed.getFullYear() : null
  }, [form.datum])

  const dateYearMismatch = useMemo(() => {
    const rokNum = Number(form.rok)
    return Boolean(datumYear && Number.isInteger(rokNum) && rokNum >= 1900 && rokNum <= 2100 && datumYear !== rokNum)
  }, [datumYear, form.rok])

  const applyChildProfile = (profile: SportChildProfile) => {
    setForm(prev => ({
      ...prev,
      dietaMeno: profile.DietaMeno ?? '',
      dietaPriezvisko: profile.DietaPriezvisko ?? '',
      dietaDatumNarodenia: parseDate(profile.DietaDatumNarodenia),
      organizaciaNazov: profile.OrganizaciaNazov ?? '',
      clenstvo6m: Number(profile.Clenstvo6M) === 1,
      trvalyPobytSR: Number(profile.TrvalyPobytSR) === 1
    }))
    setErrors(prev => ({ ...prev, dietaDatumNarodenia: '' }))
    setEligibilityTouched(true)
  }

  const back = (force = false) => {
    if (!force && isDirty) {
      confirmService.require({
        header: 'Neuložené zmeny',
        message: 'Máte neuložené zmeny. Naozaj chcete odísť?',
        acceptLabel: 'Odísť',
        rejectLabel: 'Zostať',
        severity: 'danger',
        accept: () => {
          onSwitch('SportDoklady', zamId)
        }
      })
      return
    }
    onSwitch('SportDoklady', zamId)
  }

  const performSave = async (parsedSuma: number, rokNum: number, formattedDatum: string | null, hasWarnings: boolean) => {
    setSubmitting(true)
    try {
      await invoke('add_sport_doklad', {
        suma: parsedSuma,
        datum: formattedDatum || '-',
        schvalene: form.schvalene,
        poznamka: form.poznamka.trim(),
        rok: rokNum,
        zamId,
        dietaMeno: form.dietaMeno,
        dietaPriezvisko: form.dietaPriezvisko,
        dietaDatumNarodenia: formatDate(form.dietaDatumNarodenia) || '',
        organizaciaNazov: form.organizaciaNazov,
        obdobieOd: formatDate(form.obdobieOd) || '',
        obdobieDo: formatDate(form.obdobieDo) || '',
        clenstvo6m: form.clenstvo6m ? 1 : 0,
        trvalyPobytSr: form.trvalyPobytSR ? 1 : 0
      })

      setSelectedRok(scopeKey, rokNum)
      if (hasWarnings) {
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
      if (mountedRef.current) {
        setSubmitting(false)
      }
    }
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (submitting) return
    if (!isValidZamId) {
      toastService.add({ severity: 'error', summary: 'Chyba', detail: 'Neplatné ID zamestnanca', life: 4000 })
      return
    }

    setEligibilityTouched(true)
    setErrors({
      dietaDatumNarodenia: '',
      obdobieOd: '',
      obdobieDo: '',
      suma: '',
      datum: '',
      rok: ''
    })

    const structureError = validateSportStructureWithField(form)
    if (structureError) {
      const specificMessage =
        structureError.message === 'Zadajte platný dátum' && fieldDateErrorLabel[structureError.field]
          ? fieldDateErrorLabel[structureError.field]!
          : structureError.message

      if (structureError.field === 'obdobieDo' && structureError.message.includes('Obdobie')) {
        setErrors(prev => ({ ...prev, obdobieOd: specificMessage, obdobieDo: specificMessage }))
      } else {
        setErrors(prev => ({ ...prev, [structureError.field]: specificMessage }))
      }
      document.getElementById(fieldInputIdMap[structureError.field])?.focus()
      toastService.add({ severity: 'warn', summary: 'Upozornenie', detail: specificMessage, life: 3000 })
      return
    }

    const parsedSuma = parseDecimal(form.suma)
    if (toCents(parsedSuma) <= 0 || parsedSuma > 1_000_000_000) {
      const msg = 'Zadajte platnú sumu väčšiu ako 0,00 €'
      setErrors(prev => ({ ...prev, suma: msg }))
      document.getElementById('suma-input')?.focus()
      toastService.add({ severity: 'warn', summary: 'Upozornenie', detail: msg, life: 3000 })
      return
    }

    const rokNum = Number(form.rok)
    const formattedDatum = formatDate(form.datum)

    if (form.schvalene === 'Schválené') {
      if (!formattedDatum) {
        const msg = 'Pri schválenom doklade je povinné vyplniť dátum.'
        setErrors(prev => ({ ...prev, datum: msg }))
        document.getElementById('datum-input')?.focus()
        toastService.add({ severity: 'warn', summary: 'Upozornenie', detail: msg, life: 3500 })
        return
      }
      const parsedDatum = parseDate(formattedDatum)
      if (!parsedDatum || parsedDatum.getFullYear() !== rokNum) {
        const msg = `Rok dátumu (${parsedDatum?.getFullYear() ?? '-'}) sa musí zhodovať s rokom dokladu (${rokNum}).`
        setErrors(prev => ({ ...prev, datum: msg }))
        document.getElementById('datum-input')?.focus()
        toastService.add({
          severity: 'warn',
          summary: 'Upozornenie',
          detail: 'Rok dátumu sa musí zhodovať s vybraným rokom dokladu.',
          life: 3500
        })
        return
      }
    }

    const hasEligibilityWarnings = form.schvalene === 'Schválené' && eligibilityWarnings.length > 0
    if (hasEligibilityWarnings) {
      confirmService.require({
        header: 'Nesplnené zákonné podmienky (§ 152b)',
        message: `Doklad nespĺňa niektoré zákonné podmienky: ${eligibilityWarnings.join(' ')} Naozaj ho chcete uložiť ako schválený?`,
        acceptLabel: 'Napriek tomu uložiť',
        rejectLabel: 'Zrušiť',
        severity: 'warn',
        accept: async () => {
          await performSave(parsedSuma, rokNum, formattedDatum, true)
        }
      })
      return
    }

    await performSave(parsedSuma, rokNum, formattedDatum, false)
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

          {childProfiles.length > 0 && (
            <div
              style={{
                marginBottom: '18px',
                padding: '10px 12px',
                borderRadius: 'var(--app-radius)',
                border: '1px solid var(--app-border-color)',
                background: 'var(--ui-surface-muted)'
              }}
            >
              <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--ui-text-muted)', marginBottom: '8px' }}>
                Predvyplniť dieťa a organizáciu z predchádzajúcich dokladov:
              </div>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                {childProfiles.map((profile, idx) => (
                  <UiButton
                    key={`${profile.DietaMeno ?? ''}-${profile.DietaPriezvisko ?? ''}-${profile.OrganizaciaNazov ?? ''}-${idx}`}
                    type="button"
                    size="small"
                    severity="secondary"
                    outlined
                    onClick={() => applyChildProfile(profile)}
                  >
                    {formatProfileLabel(profile)}
                  </UiButton>
                ))}
              </div>
            </div>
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
                  value={form.rok}
                  minFractionDigits={0}
                  maxFractionDigits={0}
                  min={1900}
                  max={2100}
                  invalid={Boolean(errors.rok)}
                  onValueChange={val => {
                    setForm(prev => ({ ...prev, rok: val }))
                    setExistingLoadError(null)
                    setErrors(prev => ({ ...prev, rok: '' }))
                  }}
                />
                {errors.rok && <small className="field-error">{errors.rok}</small>}
              </div>
            </div>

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
                    setEligibilityTouched(true)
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
                  onCheckedChange={checked => {
                    setForm(prev => ({ ...prev, clenstvo6m: checked }))
                    setEligibilityTouched(true)
                  }}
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
                  onCheckedChange={checked => {
                    setForm(prev => ({ ...prev, trvalyPobytSR: checked }))
                    setEligibilityTouched(true)
                  }}
                />
              </div>
            </div>

            {showEligibilityBanner && (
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
                Suma dokladu<span className="required-mark" aria-hidden="true">*</span>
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
                {form.schvalene === 'Schválené' && <span className="required-mark" aria-hidden="true">*</span>}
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
                ) : dateYearMismatch && datumYear ? (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <small className="field-hint field-hint--warn">
                      Rok v dátume ({datumYear}) sa líši od vybraného roka dokladu ({form.rok}).
                    </small>
                    <UiButton
                      type="button"
                      size="small"
                      severity="secondary"
                      outlined
                      onClick={() => {
                        setForm(prev => ({ ...prev, rok: datumYear }))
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
                value={form.schvalene}
                options={schvaleneOptions}
                onValueChange={val => {
                  const nextStatus = val as ApprovalStatus
                  setForm(prev => ({ ...prev, schvalene: nextStatus }))
                  setErrors(prev => ({ ...prev, datum: '' }))
                  if (nextStatus === 'Schválené') {
                    setEligibilityTouched(true)
                  }
                }}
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
