import type { ReactNode } from 'react'
import { DropdownMenu } from 'radix-ui'

export interface DropdownMenuOption {
  label: string
  command: () => void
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
            <DropdownMenu.Item key={idx} className="ui-dropdown-item" onSelect={() => item.command()}>
              {item.label}
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  )
}
