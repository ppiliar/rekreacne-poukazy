import { createApp } from 'vue'
import App from './App.vue'
import 'reset-css'
import '@fontsource-variable/inter'
import './styles.css'
import PrimeVue from 'primevue/config'
import Aura from '@primevue/themes/aura'
import ToastService from 'primevue/toastservice'
import ConfirmationService from 'primevue/confirmationservice'
import Tooltip from 'primevue/tooltip'
import 'primeicons/primeicons.css'
import { skLocale } from './utils/primevueLocaleSk'
import { applyTheme, getInitialTheme } from './utils/theme'

applyTheme(getInitialTheme())

let tauriLogError: ((message: string) => Promise<void>) | null = null

const isTauriRuntime =
  typeof window !== 'undefined' && typeof window.__TAURI_INTERNALS__ !== 'undefined'

const sanitizeLogText = (text: unknown): string => {
  const redacted = String(text ?? '')
    .replace(
      /("(?:meno|priezvisko|dietaMeno|dietaPriezvisko|dietaDatumNarodenia|Meno|Priezvisko|DietaMeno|DietaPriezvisko|DietaDatumNarodenia)"\s*:\s*)"[^"]*"/g,
      '$1"[REDACTED]"'
    )
    .replace(
      /(\b(?:meno|priezvisko|dieta_meno|dieta_priezvisko|dieta_datum_narodenia)\s*[:=]\s*)([^\s,;]+)/gi,
      '$1[REDACTED]'
    )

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
  }
}

const initSupportLogging = async (): Promise<void> => {
  if (!isTauriRuntime) {
    return
  }

  try {
    const { attachConsole, error, info } = await import('@tauri-apps/plugin-log')
    tauriLogError = error
    await attachConsole()
    await info('[support-log] Frontend log bridge initialized')
  } catch (error) {
    console.error('[support-log] Failed to initialize frontend log bridge', error)
  }
}

void initSupportLogging()

const app = createApp(App)

window.addEventListener('error', (event) => {
  const location = `${event.filename || 'unknown'}:${event.lineno || 0}:${event.colno || 0}`
  void supportLogError(`[window.error] ${event.message} @ ${location}`)
})

window.addEventListener('unhandledrejection', (event) => {
  void supportLogError(`[unhandledrejection] ${toErrorMessage(event.reason)}`)
})

app.config.errorHandler = (error, _instance, info) => {
  void supportLogError(`[vue.error] ${info} | ${toErrorMessage(error)}`)
}

app.use(PrimeVue, {
  locale: skLocale,
  theme: {
    preset: Aura,
    options: {
      darkModeSelector: '[data-theme="dark"]'
    }
  }
})

app.directive('tooltip', Tooltip)
app.use(ToastService)
app.use(ConfirmationService)
app.mount('#app')
