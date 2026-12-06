import { Component, useCallback, useEffect, useRef, useState, type ErrorInfo, type ReactNode } from 'react'
import { Tooltip } from 'radix-ui'
import { AppProvider, useAppContext } from './context/AppContext'
import { AppToast } from './components/ui/AppToast'
import { AppConfirmDialog } from './components/ui/AppConfirmDialog'
import { UiButton } from './components/ui/UiButton'
import { Zamestnanci } from './components/Zamestnanci'
import { ZamestnanciAdd } from './components/ZamestnanciAdd'
import { ZamestnanciEdit } from './components/ZamestnanciEdit'
import { Doklady } from './components/Doklady'
import { DokladyAdd } from './components/DokladyAdd'
import { DokladyEdit } from './components/DokladyEdit'
import { SportDoklady } from './components/SportDoklady'
import { SportDokladyAdd } from './components/SportDokladyAdd'
import { SportDokladyEdit } from './components/SportDokladyEdit'
import { Reports } from './components/Reports'
import { getConfirmSnapshot } from './utils/confirm'
import type { DokladEditPayload, ViewName, ViewPayloadMap } from './types/models'

export type AppErrorReporter = (message: string) => void | Promise<void>

let appErrorReporter: AppErrorReporter | null = null

export function setAppErrorReporter(reporter: AppErrorReporter | null): void {
  appErrorReporter = reporter
}

type ActiveView = {
  [K in ViewName]: { name: K; data: ViewPayloadMap[K] }
}[ViewName]

interface AppErrorBoundaryProps {
  onResetHome: () => void
  children: ReactNode
}

interface AppErrorBoundaryState {
  hasError: boolean
  errorMessage: string
}

export class AppErrorBoundary extends Component<AppErrorBoundaryProps, AppErrorBoundaryState> {
  state: AppErrorBoundaryState = {
    hasError: false,
    errorMessage: ''
  }

  static getDerivedStateFromError(error: Error): AppErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'Neznáma chyba aplikácie'
    }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    const details = `[AppErrorBoundary] ${error?.stack || error?.message || String(error)}\n${info.componentStack || ''}`
    if (appErrorReporter) {
      void appErrorReporter(details)
    } else {
      console.error(details)
    }
  }

  private handleGoHome = () => {
    this.setState({ hasError: false, errorMessage: '' })
    this.props.onResetHome()
  }

  private handleReload = () => {
    window.location.reload()
  }

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="error-boundary-screen" role="alert">
          <div className="error-boundary-card">
            <h1 className="error-boundary-title">Nastala neočakávaná chyba</h1>
            <p className="error-boundary-desc">
              Zobrazenie sa nepodarilo vykresliť. Môžete sa vrátiť na zoznam zamestnancov alebo obnoviť aplikáciu.
            </p>
            {this.state.errorMessage && (
              <pre className="error-boundary-detail">{this.state.errorMessage}</pre>
            )}
            <div className="error-boundary-actions">
              <UiButton severity="primary" onClick={this.handleGoHome}>
                Späť na zamestnancov
              </UiButton>
              <UiButton severity="secondary" outlined onClick={this.handleReload}>
                Obnoviť aplikáciu
              </UiButton>
            </div>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

function getParentView(view: ActiveView): ActiveView | null {
  switch (view.name) {
    case 'Zamestnanci':
      return null
    case 'ZamestnanciAdd':
    case 'ZamestnanciEdit':
    case 'Reports':
    case 'Doklady':
    case 'SportDoklady':
      return { name: 'Zamestnanci', data: undefined }
    case 'DokladyAdd':
      return { name: 'Doklady', data: view.data }
    case 'DokladyEdit':
      return { name: 'Doklady', data: view.data.zamId }
    case 'SportDokladyAdd':
      return { name: 'SportDoklady', data: view.data }
    case 'SportDokladyEdit':
      return { name: 'SportDoklady', data: view.data.zamId }
  }
}

function hasOpenOverlay(): boolean {
  if (getConfirmSnapshot().open) return true
  if (typeof document === 'undefined') return false
  return Boolean(
    document.querySelector(
      '[role="alertdialog"], [role="dialog"], [role="menu"], [role="listbox"], .ui-popover'
    )
  )
}

function toActiveView(componentName: ViewName, data: unknown): ActiveView {
  switch (componentName) {
    case 'Zamestnanci':
      return { name: 'Zamestnanci', data: undefined }
    case 'ZamestnanciAdd':
      return { name: 'ZamestnanciAdd', data: undefined }
    case 'ZamestnanciEdit':
      return { name: 'ZamestnanciEdit', data: data as number | string }
    case 'Doklady':
      return { name: 'Doklady', data: data as number | string }
    case 'DokladyAdd':
      return { name: 'DokladyAdd', data: data as number | string }
    case 'DokladyEdit':
      return { name: 'DokladyEdit', data: data as DokladEditPayload }
    case 'SportDoklady':
      return { name: 'SportDoklady', data: data as number | string }
    case 'SportDokladyAdd':
      return { name: 'SportDokladyAdd', data: data as number | string }
    case 'SportDokladyEdit':
      return { name: 'SportDokladyEdit', data: data as DokladEditPayload }
    case 'Reports':
      return { name: 'Reports', data: undefined }
  }
}

function AppShell() {
  const { getBeforeNavigate, setBeforeNavigate } = useAppContext()
  const [activeView, setActiveView] = useState<ActiveView>({ name: 'Zamestnanci', data: undefined })
  const viewContainerRef = useRef<HTMLDivElement | null>(null)
  const activeViewRef = useRef<ActiveView>(activeView)
  const isFirstRenderRef = useRef(true)

  useEffect(() => {
    activeViewRef.current = activeView
  }, [activeView])

  const changeView = useCallback(
    <V extends ViewName>(
      componentName: V,
      ...args: ViewPayloadMap[V] extends undefined ? [data?: undefined] : [data: ViewPayloadMap[V]]
    ) => {
      setBeforeNavigate(null)
      setActiveView(toActiveView(componentName, args[0]))
    },
    [setBeforeNavigate]
  )

  const handleSwitch = useCallback(
    (componentName: ViewName, data: unknown = null) => {
      setBeforeNavigate(null)
      setActiveView(toActiveView(componentName, data))
    },
    [setBeforeNavigate]
  )

  const resetHome = useCallback(() => {
    setBeforeNavigate(null)
    setActiveView({ name: 'Zamestnanci', data: undefined })
  }, [setBeforeNavigate])

  // Restore focus on view transition without overriding explicit field autofocus
  useEffect(() => {
    if (isFirstRenderRef.current) {
      isFirstRenderRef.current = false
      return
    }
    const container = viewContainerRef.current
    if (!container) return

    const activeEl = document.activeElement
    if (activeEl && activeEl !== document.body && container.contains(activeEl)) {
      return
    }

    const heading = container.querySelector<HTMLElement>('h1, .page-title, .form-title')
    if (heading) {
      if (!heading.hasAttribute('tabindex')) {
        heading.setAttribute('tabindex', '-1')
      }
      heading.focus({ preventScroll: true })
    } else {
      container.focus({ preventScroll: true })
    }
  }, [activeView.name, activeView.data])

  // Global Alt+Left back navigation when no overlay is open
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.key !== 'ArrowLeft') {
        return
      }
      if (hasOpenOverlay()) return

      const parent = getParentView(activeViewRef.current)
      if (!parent) return

      event.preventDefault()

      const guard = getBeforeNavigate()
      if (guard) {
        void Promise.resolve(guard()).then(allowed => {
          if (allowed) {
            setBeforeNavigate(null)
            setActiveView(parent)
          }
        })
        return
      }

      setBeforeNavigate(null)
      setActiveView(parent)
    }

    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [getBeforeNavigate, setBeforeNavigate])

  const renderView = () => {
    switch (activeView.name) {
      case 'Zamestnanci':
        return <Zamestnanci onSwitch={handleSwitch} />
      case 'ZamestnanciAdd':
        return <ZamestnanciAdd onSwitch={handleSwitch} />
      case 'ZamestnanciEdit':
        return <ZamestnanciEdit compData={activeView.data} onSwitch={handleSwitch} />
      case 'Doklady':
        return <Doklady compData={activeView.data} onSwitch={handleSwitch} />
      case 'DokladyAdd':
        return <DokladyAdd compData={activeView.data} onSwitch={handleSwitch} />
      case 'DokladyEdit':
        return <DokladyEdit compData={activeView.data} onSwitch={handleSwitch} />
      case 'SportDoklady':
        return <SportDoklady compData={activeView.data} onSwitch={handleSwitch} />
      case 'SportDokladyAdd':
        return <SportDokladyAdd compData={activeView.data} onSwitch={handleSwitch} />
      case 'SportDokladyEdit':
        return <SportDokladyEdit compData={activeView.data} onSwitch={handleSwitch} />
      case 'Reports':
        return <Reports onSwitch={handleSwitch} />
    }
  }

  // Keep changeView referenced for strict typing verification
  void changeView

  return (
    <Tooltip.Provider delayDuration={250}>
      <div className="app-container">
        <AppToast />
        <AppConfirmDialog />
        <AppErrorBoundary onResetHome={resetHome}>
          <div ref={viewContainerRef} className="app-view-root" tabIndex={-1}>
            {renderView()}
          </div>
        </AppErrorBoundary>
      </div>
    </Tooltip.Provider>
  )
}

export default function App() {
  return (
    <AppProvider>
      <AppShell />
    </AppProvider>
  )
}
