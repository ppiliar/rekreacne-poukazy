import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { ThemeState, UiState, Zamestnanec } from '../types/models'
import { applyTheme, getInitialTheme } from '../utils/theme'

export interface AppContextValue {
  theme: ThemeState
  setTheme: (mode: string) => void
  toggleTheme: () => void
  getUiState: () => UiState
  updateUiState: (patch: Partial<UiState>) => void
  setSelectedRok: (scope: string, rok: number) => void
  setCurrentEmployee: (emp: Zamestnanec | null) => void
}

function createDefaultUiState(): UiState {
  return {
    zamestnanciSearch: '',
    zamestnanciFilter: 'active',
    zamestnanciSortField: 'Priezvisko',
    zamestnanciSortOrder: 1,
    selectedRokByScope: {},
    currentEmployee: null
  }
}

const fallbackUiState = createDefaultUiState()

const defaultContextValue: AppContextValue = {
  theme: { mode: 'light' },
  setTheme: () => {},
  toggleTheme: () => {},
  getUiState: () => fallbackUiState,
  updateUiState: () => {},
  setSelectedRok: () => {},
  setCurrentEmployee: () => {}
}

const AppContext = createContext<AppContextValue>(defaultContextValue)

export function AppProvider({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<'light' | 'dark'>(() => applyTheme(getInitialTheme()))
  const uiStateRef = useRef<UiState>(createDefaultUiState())

  useEffect(() => {
    applyTheme(mode)
  }, [mode])

  const setTheme = useCallback((nextMode: string) => {
    setMode(applyTheme(nextMode))
  }, [])

  const toggleTheme = useCallback(() => {
    setMode(prev => applyTheme(prev === 'dark' ? 'light' : 'dark'))
  }, [])

  const getUiState = useCallback(() => uiStateRef.current, [])

  const updateUiState = useCallback((patch: Partial<UiState>) => {
    Object.assign(uiStateRef.current, patch)
  }, [])

  const setSelectedRok = useCallback((scope: string, rok: number) => {
    uiStateRef.current.selectedRokByScope[scope] = rok
  }, [])

  const setCurrentEmployee = useCallback((emp: Zamestnanec | null) => {
    uiStateRef.current.currentEmployee = emp ? { ...emp } : null
  }, [])

  const value = useMemo<AppContextValue>(
    () => ({
      theme: { mode },
      setTheme,
      toggleTheme,
      getUiState,
      updateUiState,
      setSelectedRok,
      setCurrentEmployee
    }),
    [mode, setTheme, toggleTheme, getUiState, updateUiState, setSelectedRok, setCurrentEmployee]
  )

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}

export function useAppContext(): AppContextValue {
  return useContext(AppContext)
}
