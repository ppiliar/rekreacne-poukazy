import { useSyncExternalStore } from 'react'
import { AlertDialog } from 'radix-ui'
import { UiButton } from './UiButton'
import {
  getConfirmSnapshot,
  handleConfirmAccept,
  handleConfirmReject,
  subscribeConfirm
} from '../../utils/confirm'

export function AppConfirmDialog() {
  const state = useSyncExternalStore(subscribeConfirm, getConfirmSnapshot, getConfirmSnapshot)

  const cls = state.options?.acceptClass || ''
  const acceptSeverity: 'primary' | 'warn' | 'danger' =
    state.options?.severity ??
    (cls.includes('danger') ? 'danger' : cls.includes('warn') ? 'warn' : 'primary')

  return (
    <AlertDialog.Root
      open={state.open}
      onOpenChange={val => {
        if (!val && state.open && !state.busy) {
          handleConfirmReject()
        }
      }}
    >
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="ui-dialog-overlay" />
        <AlertDialog.Content
          className="ui-dialog-content"
          onEscapeKeyDown={event => {
            if (state.busy) {
              event.preventDefault()
            }
          }}
        >
          <AlertDialog.Title className="ui-dialog-title">
            {state.options?.header || 'Potvrdenie'}
          </AlertDialog.Title>
          <AlertDialog.Description className="ui-dialog-desc">
            {state.options?.message}
          </AlertDialog.Description>
          <div className="ui-dialog-actions">
            <UiButton
              severity="secondary"
              outlined
              disabled={state.busy}
              onClick={handleConfirmReject}
            >
              {state.options?.rejectLabel || 'Nie'}
            </UiButton>
            <UiButton
              severity={acceptSeverity}
              loading={state.busy}
              onClick={() => void handleConfirmAccept()}
            >
              {state.options?.acceptLabel || 'Áno'}
            </UiButton>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  )
}
