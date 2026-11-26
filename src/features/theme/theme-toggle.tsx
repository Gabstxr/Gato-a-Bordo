import { Moon, Sun } from 'lucide-react'

import { Button } from '@/components/ui/button'

import { useTheme } from './use-theme'

/** Alterna entre modo claro e escuro. O rótulo diz a ação, não o estado. */
export function ThemeToggle({ className }: { className?: string }) {
  const { theme, toggle } = useTheme()
  const toDark = theme === 'light'
  const Icon = toDark ? Moon : Sun
  return (
    <Button
      type="button"
      variant="outline"
      size="icon"
      className={className}
      aria-label={toDark ? 'Ativar modo escuro' : 'Ativar modo claro'}
      onClick={toggle}
    >
      <Icon aria-hidden="true" />
    </Button>
  )
}
