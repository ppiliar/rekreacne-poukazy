import type { ThemeMode } from '../types/models'

const STORAGE_KEY = 'theme.mode'

export function normalizeTheme(mode: string): ThemeMode {
  return mode === 'dark' ? 'dark' : 'light'
}

export function getStoredTheme(): ThemeMode | null {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY)
    if (stored === 'dark' || stored === 'light') {
      return stored
    }
    return null
  } catch {
    return null
  }
}

export function getSystemTheme(): ThemeMode {
  try {
    const prefersDark =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches
    return prefersDark ? 'dark' : 'light'
  } catch {
    return 'light'
  }
}

export function getInitialTheme(): ThemeMode {
  return getStoredTheme() ?? getSystemTheme()
}

export function applyThemeDom(mode: ThemeMode | string): ThemeMode {
  const normalized = normalizeTheme(mode)

  if (typeof document !== 'undefined') {
    if (normalized === 'dark') {
      document.documentElement.setAttribute('data-theme', 'dark')
    } else {
      document.documentElement.removeAttribute('data-theme')
    }
  }

  return normalized
}

export function persistTheme(mode: ThemeMode | string): ThemeMode {
  const normalized = applyThemeDom(mode)

  try {
    window.localStorage.setItem(STORAGE_KEY, normalized)
  } catch {
    // ignore storage errors
  }

  return normalized
}

export function applyTheme(mode: ThemeMode | string): ThemeMode {
  return persistTheme(mode)
}

export function subscribeSystemTheme(listener: (mode: ThemeMode) => void): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return () => {}
  }

  let mql: MediaQueryList
  try {
    mql = window.matchMedia('(prefers-color-scheme: dark)')
  } catch {
    return () => {}
  }

  const handler = (event: MediaQueryListEvent) => {
    listener(event.matches ? 'dark' : 'light')
  }

  if (typeof mql.addEventListener === 'function') {
    mql.addEventListener('change', handler)
    return () => {
      mql.removeEventListener('change', handler)
    }
  }

  if (typeof mql.addListener === 'function') {
    mql.addListener(handler)
    return () => {
      mql.removeListener(handler)
    }
  }

  return () => {}
}
