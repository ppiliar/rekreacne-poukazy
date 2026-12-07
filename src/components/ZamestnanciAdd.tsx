import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { ArrowLeft as ArrowLeftIcon } from 'lucide-react'
import { useAppContext } from '../context/AppContext'
import { ThemeToggle } from './ThemeToggle'
import { UiButton } from './ui/UiButton'
import { UiInput } from './ui/UiInput'
import { UiNumberInput } from './ui/UiNumberInput'
import type { ViewName } from '../types/models'
import { confirmService } from '../utils/confirm'
import { computeAnnualLimit, normalizeUvazokPercent } from '../utils/money'
import { formatDecimal } from '../utils/numberFormat'
import { toastService } from '../utils/toast'

export interface ZamestnanciAddProps {
  onSwitch: (componentName: ViewName, data?: unknown) => void
}

const UVAZOK_PRESETS = [100, 75, 50] as const

export function ZamestnanciAdd({ onSwitch }: ZamestnanciAddProps) {
  const { setBeforeNavigate } = useAppContext()

  const [meno, setMeno] = useState('')
  const [priezvisko, setPriezvisko] = useState('')
  const [uvazokPercent, setUvazokPercent] = useState<number | null>(100)
  const [errors, setErrors] = useState({ meno: '', priezvisko: '', uvazok: '' })
  const [submitting, setSubmitting] = useState(false)
  const [initialSnapshot] = useState(() => JSON.stringify({ meno: '', priezvisko: '', uvazokPercent: 100 }))
  const isDirty = JSON.stringify({ meno, priezvisko, uvazokPercent }) !== initialSnapshot
  const isDirtyRef = useRef(isDirty)

  useEffect(() => {
    isDirtyRef.current = isDirty
  }, [isDirty])

  useEffect(() => {
    document.getElementById('meno')?.focus()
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

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (submitting) return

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

    setSubmitting(true)
    try {
      await invoke('add_zamestnanec', {
        meno: trimmedMeno,
        priezvisko: trimmedPriezvisko,
        uvazokPercent: normalizedUvazok
      })
      toastService.add({ severity: 'success', summary: 'OK', detail: 'Zamestnanec bol pridaný', life: 2500 })
      back(true)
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
        toastService.add({ severity: 'error', summary: 'Chyba', detail: 'Chyba pri pridávaní: ' + msg, life: 4000 })
      }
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
        <div className="form-container form-container--sm">
          <h1 className="form-title">Pridať zamestnanca</h1>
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
                    {`Ročný limit (rekreácia aj šport): ${annualLimitFormatted} €`}
                  </small>
                )}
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
