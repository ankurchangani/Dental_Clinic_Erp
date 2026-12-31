'use client'

import { useTheme } from 'next-themes'
import { useTranslations } from 'next-intl'
import { Sun, Moon, Monitor, Check } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

export function ThemeToggle() {
  const t = useTranslations('layout.theme')
  const { theme, setTheme } = useTheme()

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="group/theme relative h-9 w-9 rounded-xl border border-transparent transition-[background-color,border-color,box-shadow,color] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:border-amber-500/30 hover:bg-amber-500/10 hover:shadow-[0_0_14px_rgba(245,158,11,0.22)] dark:hover:border-primary/40 dark:hover:bg-primary/15 dark:hover:shadow-[0_0_16px_rgba(20,184,166,0.28)] data-[state=open]:border-border data-[state=open]:bg-accent/80 motion-reduce:transition-none"
        >
          <span className="relative flex h-4 w-4 items-center justify-center transition-[scale,rotate,transform] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover/theme:scale-110 group-hover/theme:rotate-12 group-active/theme:scale-95 motion-reduce:transition-none motion-reduce:group-hover/theme:scale-100 motion-reduce:group-hover/theme:rotate-0 motion-reduce:group-active/theme:scale-100">
            <Sun
              data-theme-icon=""
              className="h-4 w-4 text-warning rotate-0 scale-100 opacity-100 transition-[scale,rotate,transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] dark:-rotate-90 dark:scale-0 dark:opacity-0 motion-reduce:transition-none"
            />
            <Moon
              data-theme-icon=""
              className="absolute inset-0 h-4 w-4 text-primary rotate-90 scale-0 opacity-0 transition-[scale,rotate,transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] dark:rotate-0 dark:scale-100 dark:opacity-100 motion-reduce:transition-none"
            />
          </span>
          <span className="sr-only">{t('toggle')}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-36">
        <DropdownMenuItem
          onClick={() => setTheme('light')}
          className="justify-between cursor-pointer transition-colors duration-150"
        >
          <span className="flex items-center gap-2">
            <Sun className="h-3.5 w-3.5 text-warning" />
            {t('light')}
          </span>
          {theme === 'light' && <Check className="h-3.5 w-3.5 text-primary" />}
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={() => setTheme('dark')}
          className="justify-between cursor-pointer transition-colors duration-150"
        >
          <span className="flex items-center gap-2">
            <Moon className="h-3.5 w-3.5 text-primary" />
            {t('dark')}
          </span>
          {theme === 'dark' && <Check className="h-3.5 w-3.5 text-primary" />}
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={() => setTheme('system')}
          className="justify-between cursor-pointer transition-colors duration-150"
        >
          <span className="flex items-center gap-2">
            <Monitor className="h-3.5 w-3.5 text-muted-foreground" />
            {t('system')}
          </span>
          {theme === 'system' && <Check className="h-3.5 w-3.5 text-primary" />}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
