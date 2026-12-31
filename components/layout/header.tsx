'use client'

import dynamic from 'next/dynamic'
import { useTranslations } from 'next-intl'
import { Menu } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { GlobalSearch } from './global-search'
import { useSidebar } from './sidebar-context'

const ThemeToggle = dynamic(() => import('./theme-toggle').then((m) => m.ThemeToggle), {
  ssr: false,
  loading: () => <div className="h-9 w-9 rounded-md bg-muted animate-pulse" />,
})

const UserMenu = dynamic(() => import('./user-menu').then((m) => m.UserMenu), {
  ssr: false,
  loading: () => <div className="h-10 w-10 rounded-full bg-muted animate-pulse" />,
})

const NotificationTray = dynamic(
  () => import('./notification-tray').then((m) => m.NotificationTray),
  {
    ssr: false,
    loading: () => <div className="h-10 w-10 rounded bg-muted animate-pulse" />,
  }
)

interface HeaderProps {
  user: {
    name: string
    email: string
    role: string
  }
}

export function Header({ user }: HeaderProps) {
  const t = useTranslations('layout')
  const { mobileOpen, setMobileOpen } = useSidebar()

  return (
    <header className="sticky top-0 z-40 flex h-16 shrink-0 items-center gap-2 sm:gap-4 border-b border-border/90 bg-card/90 backdrop-blur-md px-3 sm:px-4 md:px-6 transition-colors duration-200">
      {/* Mobile menu button */}
      <Button
        variant="ghost"
        size="icon"
        className="md:hidden shrink-0"
        aria-expanded={mobileOpen}
        aria-controls="mobile-dashboard-sidebar"
        onClick={() => setMobileOpen(!mobileOpen)}
      >
        <Menu className="h-5 w-5" />
        <span className="sr-only">{t('toggleMenu')}</span>
      </Button>

      {/* Global Search */}
      <GlobalSearch />

      {/* Right side */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        {/* Theme toggle */}
        <ThemeToggle />

        {/* Notifications */}
        <NotificationTray />

        {/* User menu */}
        <UserMenu user={user} />
      </div>
    </header>
  )
}
