import type { ThemeMode } from '../types/models'

export function getInitialTheme(): ThemeMode {
  try {
    const stored = window.localStorage.getItem('theme.mode')
    if (stored === 'dark' || stored === 'light') {
      return stored
    }

    const prefersDark =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches
    return prefersDark ? 'dark' : 'light'
  } catch {
    return 'light'
  }
}

export function applyTheme(mode: string): ThemeMode {
  const normalized: ThemeMode = mode === 'dark' ? 'dark' : 'light'

  if (typeof document !== 'undefined') {
    if (normalized === 'dark') {
      document.documentElement.setAttribute('data-theme', 'dark')
    } else {
      document.documentElement.removeAttribute('data-theme')
    }
  }

  try {
    window.localStorage.setItem('theme.mode', normalized)
  } catch {
    // ignore storage errors
  }

  return normalized
}
