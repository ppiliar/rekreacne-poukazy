import { vi } from 'vitest'

// matchMedia is used for theme initialization
if (!window.matchMedia) {
  window.matchMedia = () => ({
    matches: false,
    media: '',
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false
  })
}

// Some PrimeVue components use ResizeObserver
if (!globalThis.ResizeObserver) {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
}

// Make localStorage writable in happy-dom (it exists, but keep tests resilient)
if (!window.localStorage) {
  const store = new Map()
  window.localStorage = {
    getItem: key => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: key => store.delete(key),
    clear: () => store.clear()
  }
}

// Avoid noisy console errors during expected-failure tests
vi.spyOn(console, 'error').mockImplementation(() => {})
