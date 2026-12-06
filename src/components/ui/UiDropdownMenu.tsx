import { Fragment, type ReactNode } from 'react'
import { DropdownMenu } from 'radix-ui'

export interface DropdownMenuOption {
  label: string
  command: () => void
  icon?: ReactNode
  disabled?: boolean
  destructive?: boolean
  separatorBefore?: boolean
}

export interface UiDropdownMenuProps {
  items: DropdownMenuOption[]
  open?: boolean
  onOpenChange?: (open: boolean) => void
  trigger: ReactNode
}

export function UiDropdownMenu({ items, open, onOpenChange, trigger }: UiDropdownMenuProps) {
  return (
    <DropdownMenu.Root open={open} onOpenChange={onOpenChange}>
      <DropdownMenu.Trigger asChild>{trigger}</DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content className="ui-dropdown-content" align="end" sideOffset={6}>
          {items.map((item, idx) => (
            <Fragment key={`${item.label}-${idx}`}>
              {item.separatorBefore && <DropdownMenu.Separator className="ui-dropdown-separator" />}
              <DropdownMenu.Item
                disabled={item.disabled}
                className={`ui-dropdown-item${item.destructive ? ' ui-dropdown-item--destructive' : ''}`}
                onSelect={() => {
                  if (!item.disabled) {
                    item.command()
                  }
                }}
              >
                {item.icon && (
                  <span className="ui-dropdown-icon" aria-hidden="true">
                    {item.icon}
                  </span>
                )}
                <span>{item.label}</span>
              </DropdownMenu.Item>
            </Fragment>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  )
}
