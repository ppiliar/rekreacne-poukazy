import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { ArrowLeft as ArrowLeftIcon } from 'lucide-react'
import { useAppContext } from '../context/AppContext'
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
  const { setBeforeNavigate } = useAppContext()

  const [meno, setMeno] = useState('')
  const [priezvisko, setPriezvisko] = useState('')
  const [loading, setLoading] = useState(() => Number.isInteger(Number(compData)))
  const [loadError, setLoadError] = useState<string | null>(() =>
    Number.isInteger(Number(compData)) ? null : 'Neplatné ID zamestnanca.'
  )
  const [retryNonce, setRetryNonce] = useState(0)
  const [submitting, setSubmitting] = useState(false)
  const [errors, setErrors] = useState({ meno: '', priezvisko: '' })
  const [initialSnapshot, setInitialSnapshot] = useState('')
  const loadRequestIdRef = useRef(0)
  const mountedRef = useRef(true)

  const isDirty = Boolean(initialSnapshot) && !loadError && JSON.stringify({ meno, priezvisko }) !== initialSnapshot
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
        setMeno(zam.Meno)
        setPriezvisko(zam.Priezvisko)
        setInitialSnapshot(JSON.stringify({ meno: zam.Meno, priezvisko: zam.Priezvisko }))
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
    if (submitting || loading || loadError) return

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
      setSubmitting(false)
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
