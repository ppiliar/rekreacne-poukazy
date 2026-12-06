import { useSyncExternalStore } from 'react'
import { Toast } from 'radix-ui'
import { X as XIcon } from 'lucide-react'
import { getToastSnapshot, subscribeToast, toastService } from '../../utils/toast'

export function AppToast() {
  const messages = useSyncExternalStore(subscribeToast, getToastSnapshot, getToastSnapshot)

  return (
    <Toast.Provider duration={3000} label="Upozornenia">
      {messages.map(msg => (
        <Toast.Root
          key={msg.id}
          open={true}
          duration={msg.life ?? 3000}
          className={`ui-toast ui-toast--${msg.severity}`}
          onOpenChange={val => {
            if (!val) toastService.remove(msg.id)
          }}
        >
          <div className="ui-toast-body">
            {msg.summary && <Toast.Title className="ui-toast-title">{msg.summary}</Toast.Title>}
            {msg.detail && <Toast.Description className="ui-toast-desc">{msg.detail}</Toast.Description>}
          </div>
          <Toast.Close className="ui-toast-close" aria-label="Zavrieť">
            <XIcon className="ui-toast-close-icon" />
          </Toast.Close>
        </Toast.Root>
      ))}
      <Toast.Viewport className="ui-toast-viewport" />
    </Toast.Provider>
  )
}
