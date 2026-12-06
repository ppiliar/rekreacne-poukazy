import type { ReactNode } from 'react'
import { Tooltip } from 'radix-ui'

export interface UiTooltipProps {
  text: string
  side?: 'top' | 'bottom' | 'left' | 'right'
  children: ReactNode
}

export function UiTooltip({ text, side = 'top', children }: UiTooltipProps) {
  if (!text || !text.trim()) {
    return <>{children}</>
  }

  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content side={side} sideOffset={6} className="ui-tooltip">
          {text}
          <Tooltip.Arrow className="ui-tooltip-arrow" />
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  )
}
