export type ConfirmSeverity = 'primary' | 'danger' | 'warn'

export interface ConfirmOptions {
  header?: string
  message: string
  acceptLabel?: string
  rejectLabel?: string
  severity?: ConfirmSeverity
  acceptClass?: string
  rejectClass?: string
  accept?: () => void | Promise<void>
  reject?: () => void
}

export interface ConfirmService {
  require: (options: ConfirmOptions) => void
}

export interface ConfirmState {
  open: boolean
  busy: boolean
  options: ConfirmOptions | null
}

const listeners = new Set<() => void>()
const queue: ConfirmOptions[] = []
let confirmSnapshot: ConfirmState = {
  open: false,
  busy: false,
  options: null
}

function emit() {
  for (const listener of listeners) {
    listener()
  }
}

function advanceQueue() {
  const next = queue.shift() ?? null
  confirmSnapshot = next
    ? { open: true, busy: false, options: next }
    : { open: false, busy: false, options: null }
  emit()
}

export function subscribeConfirm(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function getConfirmSnapshot(): ConfirmState {
  return confirmSnapshot
}

export function resetConfirm(): void {
  queue.length = 0
  confirmSnapshot = { open: false, busy: false, options: null }
  emit()
}

export const confirmService: ConfirmService = {
  require(options: ConfirmOptions) {
    if (confirmSnapshot.open) {
      queue.push(options)
      return
    }
    confirmSnapshot = { open: true, busy: false, options }
    emit()
  }
}

export async function handleConfirmAccept(): Promise<void> {
  if (!confirmSnapshot.open || confirmSnapshot.busy) return
  const opts = confirmSnapshot.options

  if (!opts?.accept) {
    advanceQueue()
    return
  }

  confirmSnapshot = { ...confirmSnapshot, busy: true }
  emit()

  try {
    await opts.accept()
  } catch (error) {
    console.error('[confirm] Accept handler failed:', error)
  } finally {
    if (confirmSnapshot.options === opts) {
      advanceQueue()
    }
  }
}

export function handleConfirmReject(): void {
  if (!confirmSnapshot.open || confirmSnapshot.busy) return
  const opts = confirmSnapshot.options
  advanceQueue()
  if (opts?.reject) {
    opts.reject()
  }
}
