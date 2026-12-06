export interface ConfirmOptions {
  header?: string
  message: string
  acceptLabel?: string
  rejectLabel?: string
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
  options: ConfirmOptions | null
}

const listeners = new Set<() => void>()
let confirmSnapshot: ConfirmState = {
  open: false,
  options: null
}

function emit() {
  for (const listener of listeners) {
    listener()
  }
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
  confirmSnapshot = { open: false, options: null }
  emit()
}

export const confirmService: ConfirmService = {
  require(options: ConfirmOptions) {
    confirmSnapshot = { open: true, options }
    emit()
  }
}

export async function handleConfirmAccept(): Promise<void> {
  const opts = confirmSnapshot.options
  confirmSnapshot = { open: false, options: null }
  emit()
  if (opts?.accept) {
    await opts.accept()
  }
}

export function handleConfirmReject(): void {
  const opts = confirmSnapshot.options
  confirmSnapshot = { open: false, options: null }
  emit()
  if (opts?.reject) {
    opts.reject()
  }
}
