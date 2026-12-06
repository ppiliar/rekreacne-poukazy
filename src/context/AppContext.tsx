import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { ReportsFilterState, ThemeMode, ThemeState, UiState, Zamestnanec } from '../types/models'
import {
  applyThemeDom,
  getInitialTheme,
  getStoredTheme,
  persistTheme,
  subscribeSystemTheme
} from '../utils/theme'

export type BeforeNavigateGuard = () => boolean | Promise<boolean>

export interface AppContextValue {
  theme: ThemeState
  setTheme: (mode: ThemeMode) => void
  toggleTheme: () => void
  getUiState: () => UiState
  updateUiState: (patch: Partial<UiState>) => void
  setSelectedRok: (scope: string, rok: number) => void
  setCurrentEmployee: (emp: Zamestnanec | null) => void
  reportsFilter: ReportsFilterState
  setReportsFilter: (patch: Partial<ReportsFilterState>) => void
  resetSessionState: () => void
  setBeforeNavigate: (guard: BeforeNavigateGuard | null) => void
  getBeforeNavigate: () => BeforeNavigateGuard | null
}

function createDefaultReportsFilter(): ReportsFilterState {
  return {
    docType: 'doklady',
    periodType: 'year',
    rok: null,
    mesiac: new Date().getMonth() + 1
  }
}

function createDefaultUiState(): UiState {
  return {
    zamestnanciSearch: '',
    zamestnanciFilter: 'active',
    zamestnanciRok: new Date().getFullYear(),
    zamestnanciOnlyPending: false,
    zamestnanciSortField: 'Priezvisko',
    zamestnanciSortOrder: 1,
    selectedRokByScope: {},
    currentEmployee: null,
    reportsFilter: createDefaultReportsFilter()
  }
}

const AppContext = createContext<AppContextValue | undefined>(undefined)

export function AppProvider({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<ThemeMode>(() => getInitialTheme())
  const [reportsFilter, setReportsFilterState] = useState<ReportsFilterState>(() => createDefaultReportsFilter())

  const modeRef = useRef<ThemeMode>(mode)
  const hasExplicitThemeRef = useRef<boolean>(getStoredTheme() !== null)
  const uiStateRef = useRef<UiState>(createDefaultUiState())
  const beforeNavigateRef = useRef<BeforeNavigateGuard | null>(null)

  useEffect(() => {
    modeRef.current = mode
    applyThemeDom(mode)
  }, [mode])

  useEffect(() => {
    return subscribeSystemTheme(systemMode => {
      if (!hasExplicitThemeRef.current) {
        modeRef.current = systemMode
        applyThemeDom(systemMode)
        setMode(systemMode)
      }
    })
  }, [])

  const setTheme = useCallback((nextMode: ThemeMode) => {
    hasExplicitThemeRef.current = true
    const normalized = persistTheme(nextMode)
    modeRef.current = normalized
    setMode(normalized)
  }, [])

  const toggleTheme = useCallback(() => {
    hasExplicitThemeRef.current = true
    const next: ThemeMode = modeRef.current === 'dark' ? 'light' : 'dark'
    const normalized = persistTheme(next)
    modeRef.current = normalized
    setMode(normalized)
  }, [])

  const getUiState = useCallback(() => uiStateRef.current, [])

  const updateUiState = useCallback((patch: Partial<UiState>) => {
    Object.assign(uiStateRef.current, patch)
    if (patch.reportsFilter) {
      setReportsFilterState(patch.reportsFilter)
    }
  }, [])

  const setSelectedRok = useCallback((scope: string, rok: number) => {
    uiStateRef.current.selectedRokByScope[scope] = rok
  }, [])

  const setCurrentEmployee = useCallback((emp: Zamestnanec | null) => {
    uiStateRef.current.currentEmployee = emp ? { ...emp } : null
  }, [])

  const setReportsFilter = useCallback((patch: Partial<ReportsFilterState>) => {
    setReportsFilterState(prev => {
      const next = { ...prev, ...patch }
      uiStateRef.current.reportsFilter = next
      return next
    })
  }, [])

  const resetSessionState = useCallback(() => {
    const nextReportsFilter = createDefaultReportsFilter()
    uiStateRef.current.currentEmployee = null
    uiStateRef.current.selectedRokByScope = {}
    uiStateRef.current.zamestnanciRok = new Date().getFullYear()
    uiStateRef.current.zamestnanciOnlyPending = false
    uiStateRef.current.reportsFilter = nextReportsFilter
    setReportsFilterState(nextReportsFilter)
  }, [])

  const setBeforeNavigate = useCallback((guard: BeforeNavigateGuard | null) => {
    beforeNavigateRef.current = guard
  }, [])

  const getBeforeNavigate = useCallback(() => beforeNavigateRef.current, [])

  const value = useMemo<AppContextValue>(
    () => ({
      theme: { mode },
      setTheme,
      toggleTheme,
      getUiState,
      updateUiState,
      setSelectedRok,
      setCurrentEmployee,
      reportsFilter,
      setReportsFilter,
      resetSessionState,
      setBeforeNavigate,
      getBeforeNavigate
    }),
    [
      mode,
      setTheme,
      toggleTheme,
      getUiState,
      updateUiState,
      setSelectedRok,
      setCurrentEmployee,
      reportsFilter,
      setReportsFilter,
      resetSessionState,
      setBeforeNavigate,
      getBeforeNavigate
    ]
  )

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}

export function useAppContext(): AppContextValue {
  const ctx = useContext(AppContext)
  if (!ctx) {
    throw new Error('useAppContext must be used within AppProvider')
  }
  return ctx
}
