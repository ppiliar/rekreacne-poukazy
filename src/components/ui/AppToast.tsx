import { useSyncExternalStore } from 'react'
import { Toast } from 'radix-ui'
import {
  AlertTriangle as AlertTriangleIcon,
  CheckCircle2 as CheckCircle2Icon,
  Info as InfoIcon,
  X as XIcon,
  XCircle as XCircleIcon
} from 'lucide-react'
import {
  getToastSnapshot,
  subscribeToast,
  toastService,
  type ToastSeverity
} from '../../utils/toast'

function renderSeverityIcon(severity: ToastSeverity) {
  switch (severity) {
    case 'success':
      return <CheckCircle2Icon className="ui-toast-icon ui-toast-icon--success" aria-hidden="true" />
    case 'warn':
      return <AlertTriangleIcon className="ui-toast-icon ui-toast-icon--warn" aria-hidden="true" />
    case 'error':
      return <XCircleIcon className="ui-toast-icon ui-toast-icon--error" aria-hidden="true" />
    case 'info':
      return <InfoIcon className="ui-toast-icon ui-toast-icon--info" aria-hidden="true" />
  }
}

export function AppToast() {
  const messages = useSyncExternalStore(subscribeToast, getToastSnapshot, getToastSnapshot)

  return (
    <Toast.Provider duration={3000} label="Upozornenia">
      {messages.map(msg => {
        const life = msg.life ?? 3000
        const duration = life <= 0 ? Number.POSITIVE_INFINITY : life

        return (
          <Toast.Root
            key={msg.id}
            open={true}
            duration={duration}
            className={`ui-toast ui-toast--${msg.severity}`}
            onOpenChange={val => {
              if (!val) toastService.remove(msg.id)
            }}
          >
            {renderSeverityIcon(msg.severity)}
            <div className="ui-toast-body">
              {msg.summary && <Toast.Title className="ui-toast-title">{msg.summary}</Toast.Title>}
              {msg.detail && (
                <Toast.Description className="ui-toast-desc">{msg.detail}</Toast.Description>
              )}
            </div>
            <Toast.Close className="ui-toast-close" aria-label="Zavrieť">
              <XIcon className="ui-toast-close-icon" />
            </Toast.Close>
          </Toast.Root>
        )
      })}
      <Toast.Viewport className="ui-toast-viewport" />
    </Toast.Provider>
  )
}
