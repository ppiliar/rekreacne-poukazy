import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { ArrowLeft as ArrowLeftIcon } from 'lucide-react'
import { useAppContext } from '../context/AppContext'
import { ThemeToggle } from './ThemeToggle'
import { UiButton } from './ui/UiButton'
import { UiInput } from './ui/UiInput'
import { UiNumberInput } from './ui/UiNumberInput'
import type { RecalcPreview, ViewName, Zamestnanec } from '../types/models'
import { confirmService } from '../utils/confirm'
import { computeAnnualLimit, normalizeUvazokPercent } from '../utils/money'
import { formatDecimal } from '../utils/numberFormat'
import { pluralizeSk } from '../utils/text'
import { toastService } from '../utils/toast'

export interface ZamestnanciEditProps {
  compData?: number | string
  onSwitch: (componentName: ViewName, data?: unknown) => void
}

const UVAZOK_PRESETS = [100, 75, 50] as const

export function ZamestnanciEdit({ compData, onSwitch }: ZamestnanciEditProps) {
  const { setBeforeNavigate } = useAppContext()

  const [meno, setMeno] = useState('')
  const [priezvisko, setPriezvisko] = useState('')
  const [uvazokPercent, setUvazokPercent] = useState<number | null>(100)
  const [isArchived, setIsArchived] = useState(false)
  const [loading, setLoading] = useState(() => Number.isInteger(Number(compData)))
  const [loadError, setLoadError] = useState<string | null>(() =>
    Number.isInteger(Number(compData)) ? null : 'Neplatné ID zamestnanca.'
  )
  const [retryNonce, setRetryNonce] = useState(0)
  const [submitting, setSubmitting] = useState(false)
  const [errors, setErrors] = useState({ meno: '', priezvisko: '', uvazok: '' })
  const [initialSnapshot, setInitialSnapshot] = useState('')
  const originalUvazokRef = useRef(100)
  const loadRequestIdRef = useRef(0)
  const mountedRef = useRef(true)

  const isDirty =
    Boolean(initialSnapshot) &&
    !loadError &&
    JSON.stringify({ meno, priezvisko, uvazokPercent }) !== initialSnapshot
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

  const retryLoad = useCallback(() => {
    setLoading(true)
    setLoadError(null)
    setInitialSnapshot('')
    setRetryNonce(n => n + 1)
  }, [])

  useEffect(() => {
    const zamId = Number(compData)
    if (!Number.isInteger(zamId)) {
      toastService.add({ severity: 'error', summary: 'Chyba', detail: 'Neplatné ID zamestnanca.', life: 4000 })
      return
    }

    const requestId = ++loadRequestIdRef.current
    invoke<Zamestnanec>('get_zamestnanec', { id: zamId })
      .then(zam => {
        if (!mountedRef.current || requestId !== loadRequestIdRef.current) return
        const loadedUvazok = normalizeUvazokPercent(zam.UvazokPercent)
        setMeno(zam.Meno)
        setPriezvisko(zam.Priezvisko)
        setUvazokPercent(loadedUvazok)
        setIsArchived(Number(zam.Archivovany ?? 0) !== 0)
        originalUvazokRef.current = loadedUvazok
        setInitialSnapshot(
          JSON.stringify({ meno: zam.Meno, priezvisko: zam.Priezvisko, uvazokPercent: loadedUvazok })
        )
        queueMicrotask(() => {
          if (mountedRef.current) {
            document.getElementById('meno')?.focus()
          }
        })
      })
      .catch(error => {
        if (!mountedRef.current || requestId !== loadRequestIdRef.current) return
        const msg = 'Chyba pri načítaní zamestnanca: ' + error
        setLoadError(msg)
        toastService.add({ severity: 'error', summary: 'Chyba', detail: msg, life: 4000 })
      })
      .finally(() => {
        if (mountedRef.current && requestId === loadRequestIdRef.current) {
          setLoading(false)
        }
      })
  }, [compData, retryNonce])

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

  const annualLimitFormatted = useMemo(
    () => formatDecimal(computeAnnualLimit(uvazokPercent)),
    [uvazokPercent]
  )

  const back = (force = false) => {
    if (!force && isDirty) {
      confirmService.require({
        header: 'Neuložené zmeny',
        message: 'Máte neuložené zmeny. Naozaj chcete odísť?',
        acceptLabel: 'Odísť',
        rejectLabel: 'Zostať',
        severity: 'danger',
        accept: () => {
          onSwitch('Zamestnanci')
        }
      })
      return
    }
    onSwitch('Zamestnanci')
  }

  const checkCurrentYearRecalcAndNavigate = async (zamId: number) => {
    const currentYear = new Date().getFullYear()
    const previews: Array<{ kind: 'doklady' | 'sport'; label: string; preview: RecalcPreview }> = []

    const kinds: Array<{ kind: 'doklady' | 'sport'; label: string }> = [
      { kind: 'doklady', label: 'Rekreačné doklady' },
      { kind: 'sport', label: 'Športové doklady' }
    ]

    for (const item of kinds) {
      try {
        const preview = await invoke<RecalcPreview>('preview_recalculate_year', {
          kind: item.kind,
          zamId,
          rok: currentYear
        })
        if (preview && preview.affectedCount > 0) {
          previews.push({ ...item, preview })
        }
      } catch {
        // Best-effort
      }
    }

    if (!previews.length || !mountedRef.current) {
      back(true)
      return
    }

    const totalCurrent = previews.reduce((sum, p) => sum + p.preview.currentTotal, 0)
    const totalRecalculated = previews.reduce((sum, p) => sum + p.preview.recalculatedTotal, 0)
    const isDecrease = totalRecalculated < totalCurrent || previews.some(p => p.preview.recalculatedTotal < p.preview.currentTotal)

    const details = previews.map(({ label, preview }) => {
      const docWord = pluralizeSk(preview.affectedCount, 'doklad', 'doklady', 'dokladov')
      return `${label}: ${preview.affectedCount} ${docWord} (${formatDecimal(preview.currentTotal)} € → ${formatDecimal(preview.recalculatedTotal)} €)`
    })

    const impactNote = isDecrease
      ? `Prepočet zníži už schválené preplatené sumy za rok ${currentYear}`
      : `Prepočet navýši schválené preplatené sumy za rok ${currentYear}`

    confirmService.require({
      header: `Prepočítať doklady za rok ${currentYear}?`,
      message: `${impactNote}: ${details.join('; ')}. Minulé roky sa nezmenia. Chcete doklady za rok ${currentYear} prepočítať?`,
      acceptLabel: 'Prepočítať',
      rejectLabel: 'Ponechať pôvodné',
      severity: isDecrease ? 'warn' : 'primary',
      accept: async () => {
        try {
          for (const item of previews) {
            await invoke('recalculate_year_vouchers', {
              kind: item.kind,
              zamId,
              rok: currentYear
            })
          }
          toastService.add({
            severity: 'success',
            summary: 'OK',
            detail: `Doklady za rok ${currentYear} boli prepočítané`,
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
    if (submitting || loading || loadError) return

    const zamId = Number(compData)
    if (!Number.isInteger(zamId)) {
      toastService.add({ severity: 'error', summary: 'Chyba', detail: 'Neplatné ID zamestnanca', life: 4000 })
      return
    }

    const trimmedMeno = meno.trim()
    const trimmedPriezvisko = priezvisko.trim()
    const isValidUvazok =
      uvazokPercent !== null &&
      Number.isFinite(uvazokPercent) &&
      uvazokPercent > 0 &&
      uvazokPercent <= 100 &&
      Math.round(uvazokPercent * 100) >= 1

    setErrors({
      meno: trimmedMeno ? '' : 'Zadajte meno',
      priezvisko: trimmedPriezvisko ? '' : 'Zadajte priezvisko',
      uvazok: isValidUvazok ? '' : 'Úväzok musí byť v rozsahu 0,01 % až 100 %'
    })

    if (!trimmedMeno || !trimmedPriezvisko || !isValidUvazok) {
      toastService.add({
        severity: 'warn',
        summary: 'Upozornenie',
        detail: !isValidUvazok ? 'Úväzok musí byť v rozsahu 0,01 % až 100 %.' : 'Vyplňte všetky polia',
        life: 3000
      })
      document.getElementById(!trimmedMeno ? 'meno' : !trimmedPriezvisko ? 'priezvisko' : 'uvazok-input')?.focus()
      return
    }

    const normalizedUvazok = normalizeUvazokPercent(uvazokPercent)
    const uvazokChanged = Math.round(normalizedUvazok * 100) !== Math.round(originalUvazokRef.current * 100)

    setSubmitting(true)
    try {
      await invoke('edit_zamestnanec', {
        id: zamId,
        meno: trimmedMeno,
        priezvisko: trimmedPriezvisko,
        uvazokPercent: normalizedUvazok
      })
      toastService.add({ severity: 'success', summary: 'OK', detail: 'Zmeny boli uložené', life: 2500 })
      if (uvazokChanged && !isArchived) {
        await checkCurrentYearRecalcAndNavigate(zamId)
      } else {
        back(true)
      }
    } catch (error) {
      const msg = String(error)
      if (msg.includes('v archíve') || msg.includes('in archive')) {
        toastService.add({
          severity: 'error',
          summary: 'Chyba',
          detail: 'Tento zamestnanec už existuje v archíve. Obnovte ho v zozname archivovaných zamestnancov.',
          life: 4500
        })
      } else if (msg.includes('už existuje') || msg.includes('already exists')) {
        toastService.add({ severity: 'error', summary: 'Chyba', detail: 'Tento zamestnanec už existuje', life: 3500 })
      } else {
        toastService.add({ severity: 'error', summary: 'Chyba', detail: 'Chyba pri ukladaní: ' + msg, life: 4000 })
      }
    } finally {
      if (mountedRef.current) {
        setSubmitting(false)
      }
    }
  }

  const isValidId = Number.isInteger(Number(compData))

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
        <div className="form-container form-container--sm">
          <h1 className="form-title">Upraviť zamestnanca</h1>

          {loadError ? (
            <div className="eligibility-warning" role="alert">
              <p style={{ margin: '0 0 12px 0' }}>{loadError}</p>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                {isValidId && (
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
                <label className="form-label" htmlFor="meno">
                  Meno<span className="required-mark" aria-hidden="true">*</span>
                </label>
                <div className="field-group">
                  <UiInput
                    id="meno"
                    value={meno}
                    placeholder="Zadajte meno"
                    className="form-field"
                    disabled={loading}
                    invalid={Boolean(errors.meno)}
                    onValueChange={val => {
                      setMeno(val)
                      setErrors(prev => ({ ...prev, meno: '' }))
                    }}
                  />
                  {errors.meno && <small className="field-error">{errors.meno}</small>}
                </div>
              </div>

              <div className="form-row">
                <label className="form-label" htmlFor="priezvisko">
                  Priezvisko<span className="required-mark" aria-hidden="true">*</span>
                </label>
                <div className="field-group">
                  <UiInput
                    id="priezvisko"
                    value={priezvisko}
                    placeholder="Zadajte priezvisko"
                    className="form-field"
                    disabled={loading}
                    invalid={Boolean(errors.priezvisko)}
                    onValueChange={val => {
                      setPriezvisko(val)
                      setErrors(prev => ({ ...prev, priezvisko: '' }))
                    }}
                  />
                  {errors.priezvisko && <small className="field-error">{errors.priezvisko}</small>}
                </div>
              </div>

              <div className="form-row">
                <label className="form-label" htmlFor="uvazok-input">
                  Úväzok (%)<span className="required-mark" aria-hidden="true">*</span>
                </label>
                <div className="field-group">
                  <UiNumberInput
                    id="uvazok"
                    inputId="uvazok-input"
                    value={uvazokPercent}
                    min={0.01}
                    max={100}
                    minFractionDigits={0}
                    maxFractionDigits={2}
                    suffix="%"
                    disabled={loading}
                    invalid={Boolean(errors.uvazok)}
                    onValueChange={val => {
                      setUvazokPercent(val)
                      setErrors(prev => ({ ...prev, uvazok: '' }))
                    }}
                  />
                  <div className="uvazok-presets" role="group" aria-label="Predvoľby úväzku">
                    {UVAZOK_PRESETS.map(preset => {
                      const isActive =
                        uvazokPercent !== null && Math.round(uvazokPercent * 100) === preset * 100
                      return (
                        <button
                          key={preset}
                          type="button"
                          disabled={loading}
                          className={`uvazok-preset${isActive ? ' uvazok-preset--active' : ''}`}
                          aria-pressed={isActive}
                          onClick={() => {
                            setUvazokPercent(preset)
                            setErrors(prev => ({ ...prev, uvazok: '' }))
                          }}
                        >
                          {`${preset} %`}
                        </button>
                      )
                    })}
                  </div>
                  {errors.uvazok ? (
                    <small className="field-error">{errors.uvazok}</small>
                  ) : (
                    <small className="uvazok-limit-hint">
                      {`Ročný limit (rekreácia aj šport): ${annualLimitFormatted} € • Zmena úväzku spätne nemení uzavreté minulé roky.`}
                    </small>
                  )}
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
          )}
        </div>
      </main>
    </div>
  )
}
