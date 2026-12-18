'use client'

import * as React from 'react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { usePathname } from 'next/navigation'
import { PanelLeftClose, PanelLeft } from 'lucide-react'
import { cn } from '@/lib/utils'
import { getNavigationForRole } from '@/config/nav'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { prefersReducedMotion } from '@/components/ui/motion'
import { useSidebar } from './sidebar-context'

interface SidebarProps {
  role: string
  hospitalName?: string
  hospitalLogo?: string | null
  plan?: string
}

export function Sidebar({ role, hospitalName, hospitalLogo, plan }: SidebarProps) {
  const t = useTranslations('layout')
  const tNav = useTranslations('nav')
  const tPlan = useTranslations('settings.subscription.planBadge')
  const pathname = usePathname()
  const navigation = React.useMemo(() => getNavigationForRole(role), [role])
  const { isCollapsed, toggleSidebar } = useSidebar()

  // Keep labels mounted while fading out during the 280ms collapse transition,
  // then unmount them on transitionend (or immediately when reduced motion is active).
  const [prevCollapsed, setPrevCollapsed] = React.useState(isCollapsed)
  const [contentCollapsed, setContentCollapsed] = React.useState(isCollapsed)

  if (isCollapsed !== prevCollapsed) {
    setPrevCollapsed(isCollapsed)
    if (!isCollapsed || prefersReducedMotion()) {
      setContentCollapsed(isCollapsed)
    }
  }

  const handleWidthTransitionEnd = (e: React.TransitionEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget || e.propertyName !== 'width') return
    if (isCollapsed) {
      setContentCollapsed(true)
    }
  }

  const labelFadeClass = isCollapsed
    ? 'opacity-0 -translate-x-1.5 pointer-events-none'
    : 'opacity-100 translate-x-0'

  return (
    <TooltipProvider delayDuration={0}>
      <div
        data-collapsed={String(isCollapsed)}
        onTransitionEnd={handleWidthTransitionEnd}
        className={cn(
          'flex h-full shrink-0 flex-col overflow-hidden border-r bg-card transition-[width] duration-[280ms] ease-[cubic-bezier(0.4,0,0.2,1)] motion-reduce:transition-none',
          isCollapsed ? 'w-[72px]' : 'w-[250px]'
        )}
      >
        {/* Fixed h-16 header prevents vertical nav jump across expand/collapse */}
        <div className="relative flex h-16 shrink-0 items-center border-b px-4">
          {!contentCollapsed && (
            <Link
              href="/dashboard"
              aria-hidden={isCollapsed}
              tabIndex={isCollapsed ? -1 : undefined}
              className={cn(
                'flex flex-1 items-center gap-3 min-w-0 overflow-hidden pr-11 transition-[opacity,transform] duration-200 ease-[cubic-bezier(0.4,0,0.2,1)] motion-reduce:transition-none',
                labelFadeClass
              )}
            >
              {hospitalLogo ? (
                <img
                  src={hospitalLogo}
                  alt={hospitalName || 'Logo'}
                  className="h-8 w-8 shrink-0 rounded-lg object-cover"
                />
              ) : (
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground font-bold text-sm">
                  {hospitalName?.charAt(0) || 'D'}
                </div>
              )}
              <div className="flex flex-col min-w-0">
                <span className="text-sm font-semibold leading-tight truncate max-w-[140px]">
                  {hospitalName || t('defaultClinic')}
                </span>
                {plan && (
                  <span
                    className={cn(
                      'text-[10px] leading-tight whitespace-nowrap',
                      plan === 'FREE' ? 'text-muted-foreground' : 'text-primary'
                    )}
                  >
                    {tPlan.has(plan) ? tPlan(plan) : plan}
                  </span>
                )}
              </div>
            </Link>
          )}

          {/* Toggle sits at right-[18px]: right-aligned at 250px, centered (18|36|18) at 72px */}
          <div className="absolute right-[18px] top-1/2 -translate-y-1/2">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-9 w-9 shrink-0"
                  aria-label={isCollapsed ? t('expandSidebar') : t('collapseSidebar')}
                  aria-expanded={!isCollapsed}
                  onClick={toggleSidebar}
                >
                  {isCollapsed ? (
                    <PanelLeft className="h-5 w-5" />
                  ) : (
                    <PanelLeftClose className="h-4 w-4" />
                  )}
                  <span className="sr-only">
                    {isCollapsed ? t('expandSidebar') : t('collapseSidebar')}
                  </span>
                </Button>
              </TooltipTrigger>
              {isCollapsed && <TooltipContent side="right">{t('expandSidebar')}</TooltipContent>}
            </Tooltip>
          </div>
        </div>

        {/* Navigation — fixed 48px icon column keeps icons locked horizontally */}
        <div className="flex-1 overflow-y-auto overflow-x-hidden">
          <nav className="flex flex-col gap-1 py-3 px-3">
            {navigation.map((section, sectionIndex) => (
              <div key={section.title} className={sectionIndex > 0 ? 'mt-4' : ''}>
                {/* Fixed h-4 mb-2 slot keeps nav item vertical positions identical across states */}
                <div className="relative mb-2 flex h-4 items-center px-3 overflow-hidden">
                  <span
                    aria-hidden="true"
                    className={cn(
                      'h-px w-full bg-border/60 transition-opacity duration-200 ease-[cubic-bezier(0.4,0,0.2,1)] motion-reduce:transition-none',
                      isCollapsed ? 'opacity-100' : 'opacity-0'
                    )}
                  />
                  {!contentCollapsed && (
                    <h4
                      aria-hidden={isCollapsed}
                      className={cn(
                        'absolute inset-x-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground truncate whitespace-nowrap transition-[opacity,transform] duration-200 ease-[cubic-bezier(0.4,0,0.2,1)] motion-reduce:transition-none',
                        labelFadeClass
                      )}
                    >
                      {tNav(section.title)}
                    </h4>
                  )}
                </div>

                <div className="flex flex-col gap-1">
                  {section.items.map((item) => {
                    const isActive =
                      pathname === item.href ||
                      (item.href !== '/dashboard' && pathname.startsWith(item.href))
                    const Icon = item.icon

                    return (
                      <Tooltip key={item.href}>
                        <TooltipTrigger asChild>
                          <Link
                            href={item.href}
                            className={cn(
                              'group relative flex h-10 min-w-0 items-center overflow-hidden rounded-md text-sm transition-colors duration-150 active:scale-[0.99] focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring',
                              isActive
                                ? 'bg-secondary text-secondary-foreground font-medium shadow-2xs'
                                : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground'
                            )}
                          >
                            {isActive && (
                              <span
                                aria-hidden="true"
                                className="absolute left-0 top-2 bottom-2 w-1 rounded-r-full bg-primary"
                              />
                            )}
                            <span className="flex h-10 w-12 shrink-0 items-center justify-center">
                              <Icon
                                className={cn(
                                  'h-4 w-4 shrink-0 transition-transform duration-150',
                                  !isActive && 'group-hover:scale-105'
                                )}
                              />
                            </span>
                            {!contentCollapsed && (
                              <>
                                <span
                                  aria-hidden={isCollapsed}
                                  className={cn(
                                    'flex-1 min-w-0 truncate whitespace-nowrap pr-2 transition-[opacity,transform] duration-200 ease-[cubic-bezier(0.4,0,0.2,1)] motion-reduce:transition-none',
                                    labelFadeClass
                                  )}
                                >
                                  {tNav(item.title)}
                                </span>
                                {item.badge && (
                                  <span
                                    aria-hidden={isCollapsed}
                                    className={cn(
                                      'mr-2 shrink-0 rounded-full bg-primary px-2 py-0.5 text-xs text-primary-foreground transition-[opacity,transform] duration-200 ease-[cubic-bezier(0.4,0,0.2,1)] motion-reduce:transition-none',
                                      labelFadeClass
                                    )}
                                  >
                                    {item.badge}
                                  </span>
                                )}
                              </>
                            )}
                          </Link>
                        </TooltipTrigger>
                        {isCollapsed && (
                          <TooltipContent side="right" className="flex items-center gap-2">
                            {tNav(item.title)}
                            {item.badge && (
                              <span className="rounded-full bg-primary px-2 py-0.5 text-xs text-primary-foreground">
                                {item.badge}
                              </span>
                            )}
                          </TooltipContent>
                        )}
                      </Tooltip>
                    )
                  })}
                </div>
              </div>
            ))}
          </nav>
        </div>

        {/* Footer */}
        <div className={cn('border-t py-3 text-center shrink-0', isCollapsed ? 'px-2' : 'px-4')}>
          <p className="text-[10px] text-muted-foreground whitespace-nowrap">
            {isCollapsed ? 'v1.0' : 'Dental ERP v1.0'}
          </p>
        </div>
      </div>
    </TooltipProvider>
  )
}
