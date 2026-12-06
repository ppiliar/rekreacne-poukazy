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

let nextToastId = 1
const timers = new Map<number, ReturnType<typeof setTimeout>>()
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
  for (const timer of timers.values()) {
    clearTimeout(timer)
  }
  timers.clear()
  messagesSnapshot = []
  emit()
}

export const toastService: ToastService = {
  add(msg: Omit<ToastMessage, 'id'>) {
    const id = nextToastId++
    const life = msg.life ?? 3000
    messagesSnapshot = [...messagesSnapshot, { ...msg, id, life }]
    emit()

    if (life > 0) {
      const timer = setTimeout(() => {
        toastService.remove(id)
      }, life)
      timers.set(id, timer)
    }
  },
  remove(id: number) {
    const timer = timers.get(id)
    if (timer) {
      clearTimeout(timer)
      timers.delete(id)
    }
    const next = messagesSnapshot.filter(m => m.id !== id)
    if (next.length !== messagesSnapshot.length) {
      messagesSnapshot = next
      emit()
    }
  }
}
