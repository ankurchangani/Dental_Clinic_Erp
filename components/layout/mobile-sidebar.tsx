'use client'

import { useEffect, useRef } from 'react'
import { useTranslations } from 'next-intl'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { getNavigationForRole } from '@/config/nav'
import { Button } from '@/components/ui/button'
import { useAnimatedPresence } from '@/components/ui/motion'
import { gsap, useGSAP, prefersReducedMotion } from '@/lib/gsap'
import { useSidebar } from './sidebar-context'

interface MobileSidebarProps {
  role: string
  hospitalName?: string
  hospitalLogo?: string | null
  plan?: string
}

export function MobileSidebar({ role, hospitalName, hospitalLogo }: MobileSidebarProps) {
  const t = useTranslations('layout')
  const tNav = useTranslations('nav')
  const pathname = usePathname()
  const navigation = getNavigationForRole(role)
  const { mobileOpen, setMobileOpen } = useSidebar()
  const { mounted, state } = useAnimatedPresence(mobileOpen, 300)

  const drawerWrapperRef = useRef<HTMLDivElement>(null)
  const backdropRef = useRef<HTMLDivElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)

  // Close on route change
  useEffect(() => {
    setMobileOpen(false)
  }, [pathname, setMobileOpen])

  // Close on escape
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileOpen(false)
    }
    if (mobileOpen) window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [mobileOpen, setMobileOpen])

  // GSAP 0.3s mobile drawer slide-from-left & backdrop fade-in/out
  useGSAP(
    () => {
      if (!mounted || prefersReducedMotion()) return

      const backdrop = backdropRef.current
      const panel = panelRef.current
      if (!backdrop || !panel) return

      const tl = gsap.timeline()

      if (state === 'open') {
        tl.fromTo(
          backdrop,
          { opacity: 0 },
          { opacity: 1, duration: 0.3, ease: 'power2.out', overwrite: 'auto' },
          0
        ).fromTo(
          panel,
          { x: '-100%' },
          {
            x: '0%',
            duration: 0.3,
            ease: 'power2.inOut',
            clearProps: 'transform',
            overwrite: 'auto',
          },
          0
        )
      } else {
        tl.to(
          backdrop,
          { opacity: 0, duration: 0.3, ease: 'power2.inOut', overwrite: 'auto' },
          0
        ).to(panel, { x: '-100%', duration: 0.3, ease: 'power2.inOut', overwrite: 'auto' }, 0)
      }
    },
    { dependencies: [mounted, state] }
  )

  if (!mounted) return null

  return (
    <div
      ref={drawerWrapperRef}
      id="mobile-dashboard-sidebar"
      data-state={state}
      className={cn('fixed inset-0 z-50 md:hidden', state === 'closed' && 'pointer-events-none')}
    >
      {/* Backdrop */}
      <div
        ref={backdropRef}
        data-state={state}
        className="fixed inset-0 bg-background/80 backdrop-blur-xs"
        onClick={() => setMobileOpen(false)}
      />

      {/* Sidebar panel */}
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={t('toggleMenu')}
        data-state={state}
        className="fixed inset-y-0 left-0 w-[min(288px,80vw)] bg-card border-r shadow-xl"
      >
        {/* Header */}
        <div className="flex h-14 items-center justify-between border-b px-4">
          <Link
            href="/dashboard"
            className="flex items-center gap-3"
            onClick={() => setMobileOpen(false)}
          >
            {hospitalLogo ? (
              <img
                src={hospitalLogo}
                alt={hospitalName || 'Logo'}
                className="h-8 w-8 rounded-lg object-cover"
              />
            ) : (
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-primary-foreground font-bold text-sm">
                {hospitalName?.charAt(0) || 'D'}
              </div>
            )}
            <span className="text-sm font-semibold truncate">
              {hospitalName || t('defaultClinic')}
            </span>
          </Link>
          <Button
            variant="ghost"
            size="icon"
            className="h-10 w-10"
            aria-label={t('toggleMenu')}
            onClick={() => setMobileOpen(false)}
          >
            <X className="h-4 w-4" />
          </Button>
        </div>

        {/* Navigation */}
        <div className="flex-1 h-[calc(100vh-3.5rem)] overflow-y-auto overflow-x-hidden">
          <nav className="flex flex-col gap-1 p-3">
            {navigation.map((section, sectionIndex) => (
              <div key={section.title} className={sectionIndex > 0 ? 'mt-4' : ''}>
                <h4 className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {tNav(section.title)}
                </h4>
                <div className="flex flex-col gap-0.5">
                  {section.items.map((item) => {
                    const isActive =
                      pathname === item.href ||
                      (item.href !== '/dashboard' && pathname.startsWith(item.href))
                    const Icon = item.icon
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        onClick={() => setMobileOpen(false)}
                        className={cn(
                          'msb-nav-item relative flex h-10 items-center gap-3 rounded-md px-3 text-sm transition-all duration-150 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring',
                          isActive
                            ? 'bg-secondary text-secondary-foreground font-medium'
                            : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground'
                        )}
                      >
                        {isActive && (
                          <span
                            aria-hidden="true"
                            className="absolute left-0 top-2 bottom-2 w-1 rounded-r-full bg-primary animate-scale-in"
                          />
                        )}
                        <Icon className="h-4 w-4 shrink-0" />
                        <span className="truncate">{tNav(item.title)}</span>
                        {item.badge && (
                          <span className="ml-auto rounded-full bg-primary px-2 py-0.5 text-xs text-primary-foreground">
                            {item.badge}
                          </span>
                        )}
                      </Link>
                    )
                  })}
                </div>
              </div>
            ))}
          </nav>
        </div>
      </div>
    </div>
  )
}
