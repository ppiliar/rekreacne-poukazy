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
import { pluralizeSk } from '../utils/text'
import { toastService } from '../utils/toast'
import type { ApprovalStatus, Doklad, DokladEditPayload, RecalcPreview, ViewName, Zamestnanec } from '../types/models'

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
  const { getUiState, setSelectedRok, setBeforeNavigate } = useAppContext()

  const [docId, setDocId] = useState<number | null>(null)
  const [zamId, setZamId] = useState<number | null>(null)
  const [employeeName, setEmployeeName] = useState(() => {
    const emp = getUiState().currentEmployee
    const targetZamId = compData?.zamId
    if (!emp || emp.ID !== Number(targetZamId)) return ''
    return `${emp.Meno} ${emp.Priezvisko}`.trim()
  })
  const [isArchived, setIsArchived] = useState(() => {
    const emp = getUiState().currentEmployee
    const targetZamId = compData?.zamId
    if (!emp || emp.ID !== Number(targetZamId)) return false
    return Number(emp.Archivovany ?? 0) !== 0
  })
  const [employeeUvazok, setEmployeeUvazok] = useState<number>(() => {
    const emp = getUiState().currentEmployee
    const targetZamId = compData?.zamId
    if (!emp || emp.ID !== Number(targetZamId)) return 100
    return normalizeUvazokPercent(emp.UvazokPercent)
  })

  const hasValidPayload = Boolean(
    Number.isInteger(Number(compData?.dokladId)) && Number.isInteger(Number(compData?.zamId))
  )

  const [suma, setSuma] = useState<number | null>(0)
  const [datum, setDatum] = useState<Date | string | null>(null)
  const [schvalene, setSchvalene] = useState<ApprovalStatus>('Čakajúce')
  const [poznamka, setPoznamka] = useState('')
  const [rok, setRok] = useState<number | null>(() => new Date().getFullYear())
  const [existingPreplateneSchvaleneSum, setExistingPreplateneSchvaleneSum] = useState(0)
  const [existingLoadError, setExistingLoadError] = useState<string | null>(null)
  const [loading, setLoading] = useState(() => hasValidPayload)
  const [loadError, setLoadError] = useState<string | null>(() => (hasValidPayload ? null : 'Chýbajú údaje dokladu.'))
  const [retryNonce, setRetryNonce] = useState(0)
  const [submitting, setSubmitting] = useState(false)
  const [errors, setErrors] = useState({ suma: '', datum: '', rok: '' })
  const [initialSnapshot, setInitialSnapshot] = useState('')

  const isInitializingRef = useRef(true)
  const originalRokRef = useRef<number | null>(null)
  const existingLoadRequestIdRef = useRef(0)
  const loadRequestIdRef = useRef(0)
  const mountedRef = useRef(true)

  const isDirty =
    Boolean(initialSnapshot) &&
    !loadError &&
    !isArchived &&
    makeSnapshot(suma, datum, schvalene, poznamka, rok) !== initialSnapshot
  const isDirtyRef = useRef(isDirty)

  useEffect(() => {
    isDirtyRef.current = isDirty
  }, [isDirty])

  useEffect(() => {
    mountedRef.current = true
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

  const loadExistingDoklady = useCallback(async (targetZamId: number | null, targetRok: number | null, currentDocId: number | null) => {
    const rokNum = Number(targetRok)
    if (!targetZamId || !Number.isInteger(rokNum) || rokNum < 1900 || rokNum > 2100) {
      return
    }

    const requestId = ++existingLoadRequestIdRef.current
    try {
      const doklady = await invoke<Doklad[]>('get_doklady', { zamId: targetZamId, rok: rokNum })
      if (!mountedRef.current || requestId !== existingLoadRequestIdRef.current) return
      const approvedCents = doklady
        .filter(d => d.Schvalene === 'Schválené' && d.ID !== currentDocId)
        .reduce((sum, doc) => sum + toCents(doc.Preplatene), 0)
      setExistingPreplateneSchvaleneSum(fromCents(approvedCents))
      setExistingLoadError(null)
    } catch (error) {
      if (!mountedRef.current || requestId !== existingLoadRequestIdRef.current) return
      setExistingLoadError('Nepodarilo sa načítať zostávajúci ročný limit.')
      toastService.add({
        severity: 'error',
        summary: 'Chyba',
        detail: 'Chyba pri načítaní existujúcich dokladov: ' + error,
        life: 4000
      })
    }
  }, [])

  const retryLoad = useCallback(() => {
    setLoading(true)
    setLoadError(null)
    setInitialSnapshot('')
    setRetryNonce(n => n + 1)
  }, [])

  useEffect(() => {
    const dokladId = Number(compData?.dokladId)
    const targetZamId = Number(compData?.zamId)

    if (!Number.isInteger(dokladId) || !Number.isInteger(targetZamId)) {
      isInitializingRef.current = false
      toastService.add({ severity: 'error', summary: 'Chyba', detail: 'Chýbajú údaje dokladu.', life: 4000 })
      return
    }

    const requestId = ++loadRequestIdRef.current
    isInitializingRef.current = true

    const run = async () => {
      try {
        const doklad = await invoke<Doklad>('get_doklad', { id: dokladId })
        if (!mountedRef.current || requestId !== loadRequestIdRef.current) return

        try {
          const emp = await invoke<Zamestnanec>('get_zamestnanec', { id: targetZamId })
          if (mountedRef.current && requestId === loadRequestIdRef.current && emp) {
            setEmployeeName(`${emp.Meno} ${emp.Priezvisko}`.trim())
            setIsArchived(Number(emp.Archivovany ?? 0) !== 0)
            setEmployeeUvazok(normalizeUvazokPercent(emp.UvazokPercent))
          }
        } catch {
          // Fallback to AppContext currentEmployee state
        }

        const parsedDatum = parseDate(doklad.Datum)
        const nextSchvalene = doklad.Schvalene || 'Čakajúce'
        const nextPoznamka = doklad.Poznamka || ''

        setDocId(dokladId)
        setZamId(targetZamId)
        setSuma(doklad.Suma)
        setDatum(parsedDatum)
        setSchvalene(nextSchvalene)
        setPoznamka(nextPoznamka)
        setRok(doklad.Rok)
        originalRokRef.current = doklad.Rok

        await loadExistingDoklady(targetZamId, doklad.Rok, dokladId)
        if (!mountedRef.current || requestId !== loadRequestIdRef.current) return
        setInitialSnapshot(makeSnapshot(doklad.Suma, parsedDatum, nextSchvalene, nextPoznamka, doklad.Rok))
        queueMicrotask(() => {
          if (mountedRef.current) {
            document.getElementById('rok-input')?.focus()
          }
        })
      } catch (error) {
        if (!mountedRef.current || requestId !== loadRequestIdRef.current) return
        const msg = 'Chyba pri načítaní dokladu: ' + error
        setLoadError(msg)
        toastService.add({ severity: 'error', summary: 'Chyba', detail: msg, life: 4000 })
      } finally {
        if (mountedRef.current && requestId === loadRequestIdRef.current) {
          isInitializingRef.current = false
          setLoading(false)
        }
      }
    }

    void run()
  }, [compData, retryNonce, loadExistingDoklady])

  useEffect(() => {
    if (!isInitializingRef.current && !loadError) {
      void loadExistingDoklady(zamId, rok, docId)
    }
  }, [rok, zamId, docId, loadError, loadExistingDoklady])

  const isRokValid = useMemo(() => {
    const rokNum = Number(rok)
    return Number.isInteger(rokNum) && rokNum >= 1900 && rokNum <= 2100
  }, [rok])

  const effectiveExistingSum = isRokValid && !existingLoadError ? existingPreplateneSchvaleneSum : 0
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
          onSwitch('Doklady', compData?.zamId)
        }
      })
      return
    }
    onSwitch('Doklady', compData?.zamId)
  }

  const checkRecalcAndNavigate = async (targetZamId: number, yearsToCheck: number[]) => {
    const uniqueYears = Array.from(new Set(yearsToCheck.filter(y => Number.isInteger(y) && y >= 1900 && y <= 2100)))
    const previews: Array<{ rok: number; preview: RecalcPreview }> = []

    for (const yr of uniqueYears) {
      try {
        const preview = await invoke<RecalcPreview>('preview_recalculate_year', {
          kind: 'doklady',
          zamId: targetZamId,
          rok: yr
        })
        if (preview && preview.affectedCount > 0) {
          previews.push({ rok: yr, preview })
        }
      } catch {
        // Best-effort
      }
    }

    if (!previews.length || !mountedRef.current) {
      back(true)
      return
    }

    const summaryLines = previews.map(({ rok: yr, preview }) => {
      const docWord = pluralizeSk(preview.affectedCount, 'doklad', 'doklady', 'dokladov')
      return `rok ${yr}: ${preview.affectedCount} ${docWord} (${formatDecimal(preview.currentTotal)} € → ${formatDecimal(preview.recalculatedTotal)} €)`
    })

    confirmService.require({
      header: 'Prepočítať zostávajúce doklady?',
      message: `Po tejto zmene je možné prepočítať ďalšie doklady: ${summaryLines.join('; ')}. Chcete ich prepočítať?`,
      acceptLabel: 'Prepočítať',
      rejectLabel: 'Ponechať pôvodné',
      severity: 'primary',
      accept: async () => {
        try {
          for (const item of previews) {
            await invoke('recalculate_year_vouchers', {
              kind: 'doklady',
              zamId: targetZamId,
              rok: item.rok
            })
          }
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
        } finally {
          back(true)
        }
      },
      reject: () => {
        back(true)
      }
    })
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (submitting || loading || loadError || isArchived) return
    if (docId === null || zamId === null) {
      toastService.add({ severity: 'error', summary: 'Chyba', detail: 'Chýbajú údaje dokladu', life: 4000 })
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
      await invoke('update_doklad', {
        id: docId,
        suma: parsedSuma,
        datum: formattedDatum || '-',
        schvalene,
        poznamka: poznamka.trim(),
        rok: rokNum
      })
      setSelectedRok(`employee:${zamId}`, rokNum)
      toastService.add({ severity: 'success', summary: 'OK', detail: 'Zmeny boli uložené', life: 2500 })
      const yearsToCheck = originalRokRef.current !== null ? [originalRokRef.current, rokNum] : [rokNum]
      await checkRecalcAndNavigate(zamId, yearsToCheck)
    } catch (error) {
      toastService.add({ severity: 'error', summary: 'Chyba', detail: 'Chyba pri ukladaní: ' + error, life: 4000 })
    } finally {
      if (mountedRef.current) {
        setSubmitting(false)
      }
    }
  }

  const isDisabled = loading || isArchived
  const canRetry = Boolean(compData?.dokladId && compData?.zamId)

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

          {isArchived && !loadError && (
            <div className="archived-banner" role="status">
              <span>Tento zamestnanec je archivovaný. Úprava dokladov je zablokovaná, kým zamestnanca neobnovíte.</span>
            </div>
          )}

          {loadError ? (
            <div className="eligibility-warning" role="alert">
              <p style={{ margin: '0 0 12px 0' }}>{loadError}</p>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                {canRetry && (
                  <UiButton type="button" severity="primary" size="small" onClick={retryLoad}>
                    Skúsiť znova
                  </UiButton>
                )}
                <UiButton type="button" severity="secondary" outlined size="small" onClick={() => back(true)}>
                  Späť
                </UiButton>
              </div>
            </div>
          ) : (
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
                    disabled={isDisabled}
                    invalid={Boolean(errors.rok)}
                    onValueChange={val => {
                      setRok(val)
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
                    disabled={isDisabled}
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
                    disabled={isDisabled}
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
                      {!isDisabled && (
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
                      )}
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
                  disabled={isDisabled}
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
                <UiTextarea
                  id="poznamka"
                  value={poznamka}
                  rows={3}
                  className="form-field"
                  disabled={isDisabled}
                  autoResize
                  onValueChange={setPoznamka}
                />
              </div>

              <div className="form-actions">
                <UiButton type="button" severity="secondary" outlined onClick={() => back()}>
                  Zrušiť
                </UiButton>
                <UiButton type="submit" severity="primary" disabled={submitting || isDisabled} loading={submitting}>
                  Uložiť
                </UiButton>
              </div>
            </form>
          )}
        </div>
      </main>
    </div>
  )
}
