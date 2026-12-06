import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import 'reset-css'
import '@fontsource-variable/inter'
import './styles.css'
import './components/ui/ui.css'
import App, { setAppErrorReporter } from './App'
import { applyThemeDom, getInitialTheme } from './utils/theme'

applyThemeDom(getInitialTheme())

let tauriLogError: ((message: string) => Promise<void>) | null = null
const MAX_PENDING_LOGS = 50
const pendingTauriLogs: string[] = []

const isTauriRuntime =
  typeof window !== 'undefined' && typeof window.__TAURI_INTERNALS__ !== 'undefined'

const PII_JSON_KEYS =
  'meno|priezvisko|dietaMeno|dietaPriezvisko|dietaDatumNarodenia|menoDietata|datumNarodeniaDietata|dieta_meno|dieta_priezvisko|dieta_datum_narodenia|meno_dietata|datum_narodenia_dietata|Meno|Priezvisko|DietaMeno|DietaPriezvisko|DietaDatumNarodenia|MenoDietata|DatumNarodeniaDietata'

const PII_KV_KEYS =
  'meno|priezvisko|dietaMeno|dietaPriezvisko|dietaDatumNarodenia|menoDietata|datumNarodeniaDietata|dieta_meno|dieta_priezvisko|dieta_datum_narodenia|meno_dietata|datum_narodenia_dietata'

const PII_JSON_REGEX = new RegExp(`("(?:${PII_JSON_KEYS})"\\s*:\\s*)"(?:\\\\.|[^"\\\\])*"`, 'g')
const PII_KV_REGEX = new RegExp(`(\\b(?:${PII_KV_KEYS})\\s*[:=]\\s*)([^,;\\r\\n\\)\\]\\}]+)`, 'gi')

const sanitizeLogText = (text: unknown): string => {
  const redacted = String(text ?? '')
    .replace(PII_JSON_REGEX, '$1"[REDACTED]"')
    .replace(PII_KV_REGEX, '$1[REDACTED]')

  return redacted.length > 2000 ? `${redacted.slice(0, 2000)}... [truncated]` : redacted
}

const toErrorMessage = (value: unknown): string => {
  let raw: string
  if (value instanceof Error) {
    raw = value.stack || value.message
  } else if (typeof value === 'string') {
    raw = value
  } else {
    try {
      raw = JSON.stringify(value)
    } catch {
      raw = String(value)
    }
  }
  return sanitizeLogText(raw)
}

const supportLogError = async (message: string): Promise<void> => {
  const safeMessage = sanitizeLogText(message)
  console.error(safeMessage)

  if (tauriLogError) {
    try {
      await tauriLogError(safeMessage)
    } catch (error) {
      console.error('[support-log] Failed to write to Tauri log', error)
    }
  } else if (isTauriRuntime) {
    if (pendingTauriLogs.length >= MAX_PENDING_LOGS) {
      pendingTauriLogs.shift()
    }
    pendingTauriLogs.push(safeMessage)
  }
}

setAppErrorReporter(supportLogError)

const initSupportLogging = async (): Promise<void> => {
  if (!isTauriRuntime) {
    return
  }

  try {
    const { attachConsole, error, info } = await import('@tauri-apps/plugin-log')
    tauriLogError = error
    await attachConsole()
    await info('[support-log] Frontend log bridge initialized')

    if (pendingTauriLogs.length > 0) {
      const queued = pendingTauriLogs.splice(0, pendingTauriLogs.length)
      for (const msg of queued) {
        try {
          await tauriLogError(msg)
        } catch (flushError) {
          console.error('[support-log] Failed to flush queued log', flushError)
        }
      }
    }
  } catch (error) {
    console.error('[support-log] Failed to initialize frontend log bridge', error)
  }
}

void initSupportLogging()

window.addEventListener('error', (event) => {
  const location = `${event.filename || 'unknown'}:${event.lineno || 0}:${event.colno || 0}`
  void supportLogError(`[window.error] ${event.message} @ ${location}`)
})

window.addEventListener('unhandledrejection', (event) => {
  void supportLogError(`[unhandledrejection] ${toErrorMessage(event.reason)}`)
})

createRoot(document.getElementById('app')!).render(
  <StrictMode>
    <App />
  </StrictMode>
)
