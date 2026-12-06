import { Moon as MoonIcon, Sun as SunIcon } from 'lucide-react'
import { useAppContext } from '../context/AppContext'
import { UiButton } from './ui/UiButton'
import { UiTooltip } from './ui/UiTooltip'

export function ThemeToggle() {
  const { theme, toggleTheme } = useAppContext()
  const isDark = theme.mode === 'dark'

  return (
    <UiTooltip text={isDark ? 'Svetlý režim' : 'Tmavý režim'} side="bottom">
      <UiButton
        text
        rounded
        severity="secondary"
        className="theme-toggle"
        aria-label={isDark ? 'Prepnúť na svetlý režim' : 'Prepnúť na tmavý režim'}
        onClick={toggleTheme}
        icon={isDark ? <SunIcon className="icon" /> : <MoonIcon className="icon" />}
      />
    </UiTooltip>
  )
}
