export type ToastSeverity = 'success' | 'info' | 'warn' | 'error'

export interface ToastMessage {
  id: number
  severity: ToastSeverity
  summary?: string
  detail?: string
  life?: number
}

export interface ToastService {
  add: (msg: Omit<ToastMessage, 'id'>) => void
  remove: (id: number) => void
}

const MAX_TOASTS = 5

let nextToastId = 1
const listeners = new Set<() => void>()
let messagesSnapshot: ToastMessage[] = []

function emit() {
  for (const listener of listeners) {
    listener()
  }
}

export function subscribeToast(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function getToastSnapshot(): ToastMessage[] {
  return messagesSnapshot
}

export function resetToasts(): void {
  messagesSnapshot = []
  emit()
}

export const toastService: ToastService = {
  add(msg: Omit<ToastMessage, 'id'>) {
    const id = nextToastId++
    const life = msg.life ?? 3000
    const next = [...messagesSnapshot, { ...msg, id, life }]
    messagesSnapshot = next.length > MAX_TOASTS ? next.slice(next.length - MAX_TOASTS) : next
    emit()
  },
  remove(id: number) {
    const next = messagesSnapshot.filter(m => m.id !== id)
    if (next.length !== messagesSnapshot.length) {
      messagesSnapshot = next
      emit()
    }
  }
}
