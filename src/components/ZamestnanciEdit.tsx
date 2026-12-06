import { useEffect, useRef, useState, type FormEvent } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { ArrowLeft as ArrowLeftIcon } from 'lucide-react'
import { ThemeToggle } from './ThemeToggle'
import { UiButton } from './ui/UiButton'
import { UiInput } from './ui/UiInput'
import type { ViewName, Zamestnanec } from '../types/models'
import { confirmService } from '../utils/confirm'
import { toastService } from '../utils/toast'

export interface ZamestnanciEditProps {
  compData?: number | string
  onSwitch: (componentName: ViewName, data?: unknown) => void
}

export function ZamestnanciEdit({ compData, onSwitch }: ZamestnanciEditProps) {
  const [meno, setMeno] = useState('')
  const [priezvisko, setPriezvisko] = useState('')
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [errors, setErrors] = useState({ meno: '', priezvisko: '' })
  const initialSnapshotRef = useRef('')

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      setLoading(true)
      const zamId = Number(compData)
      if (!Number.isInteger(zamId)) {
        setLoading(false)
        toastService.add({ severity: 'error', summary: 'Chyba', detail: 'Neplatné ID zamestnanca', life: 4000 })
        return
      }

      try {
        const zam = await invoke<Zamestnanec>('get_zamestnanec', { id: zamId })
        if (cancelled) return
        setMeno(zam.Meno)
        setPriezvisko(zam.Priezvisko)
        initialSnapshotRef.current = JSON.stringify({ meno: zam.Meno, priezvisko: zam.Priezvisko })
      } catch (error) {
        if (cancelled) return
        toastService.add({ severity: 'error', summary: 'Chyba', detail: 'Chyba pri načítaní: ' + error, life: 4000 })
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    void load()
    return () => {
      cancelled = true
    }
  }, [compData])

  const back = (force = false) => {
    const isDirty = Boolean(initialSnapshotRef.current) && JSON.stringify({ meno, priezvisko }) !== initialSnapshotRef.current
    if (!force && isDirty) {
      confirmService.require({
        header: 'Neuložené zmeny',
        message: 'Máte neuložené zmeny. Naozaj chcete odísť?',
        acceptLabel: 'Odísť',
        rejectLabel: 'Zostať',
        acceptClass: 'p-button-danger',
        rejectClass: 'p-button-secondary',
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
    if (submitting || loading) return

    const zamId = Number(compData)
    if (!Number.isInteger(zamId)) {
      toastService.add({ severity: 'error', summary: 'Chyba', detail: 'Neplatné ID zamestnanca', life: 4000 })
      return
    }

    const trimmedMeno = meno.trim()
    const trimmedPriezvisko = priezvisko.trim()
    setErrors({
      meno: trimmedMeno ? '' : 'Zadajte meno',
      priezvisko: trimmedPriezvisko ? '' : 'Zadajte priezvisko'
    })

    if (!trimmedMeno || !trimmedPriezvisko) {
      toastService.add({ severity: 'warn', summary: 'Upozornenie', detail: 'Vyplňte všetky polia', life: 3000 })
      document.getElementById(!trimmedMeno ? 'meno' : 'priezvisko')?.focus()
      return
    }

    setSubmitting(true)
    try {
      await invoke('edit_zamestnanec', {
        id: zamId,
        meno: trimmedMeno,
        priezvisko: trimmedPriezvisko
      })
      toastService.add({ severity: 'success', summary: 'OK', detail: 'Zmeny boli uložené', life: 2500 })
      back(true)
    } catch (error) {
      const msg = String(error)
      if (msg.includes('in archive')) {
        toastService.add({
          severity: 'error',
          summary: 'Chyba',
          detail: 'Tento zamestnanec už existuje v archíve. Obnovte ho v zozname archivovaných zamestnancov.',
          life: 4500
        })
      } else if (msg.includes('already exists') || msg.includes('QueryReturned')) {
        toastService.add({ severity: 'error', summary: 'Chyba', detail: 'Tento zamestnanec už existuje', life: 3500 })
      } else {
        toastService.add({ severity: 'error', summary: 'Chyba', detail: 'Chyba pri ukladaní: ' + msg, life: 4000 })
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
          <h1 className="form-title">Upraviť zamestnanca</h1>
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
