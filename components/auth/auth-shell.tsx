'use client'

import * as React from 'react'
import { usePathname } from 'next/navigation'
import { ShieldCheck, CalendarCheck2, Activity } from 'lucide-react'
import { cn } from '@/lib/utils'
import { ThemeToggle } from '@/components/layout/theme-toggle'
import { DentalBrandMark, DentalHeroVisual } from './dental-hero-visual'

type TransitionDirection = 'initial' | 'forward' | 'backward'

interface AuthTransitionContextValue {
  setDirection: (dir: TransitionDirection) => void
  isTransitioning: boolean
  beginNavigation: (dir: TransitionDirection, targetPath?: string) => void
}

const AuthTransitionContext = React.createContext<AuthTransitionContextValue>({
  setDirection: () => {},
  isTransitioning: false,
  beginNavigation: () => {},
})

export function useAuthTransition() {
  return React.useContext(AuthTransitionContext)
}

const HIGHLIGHTS = [
  { icon: ShieldCheck, label: 'Patient Records' },
  { icon: CalendarCheck2, label: 'Smart Scheduling' },
  { icon: Activity, label: 'Clinical & Billing' },
]

/**
 * Split-screen authentication shell for DentWise.
 * Keeps the left brand & dental illustration mounted across route transitions
 * while applying directional horizontal slide + opacity transitions to the
 * right-hand form column.
 */
export function AuthShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const [direction, setDirection] = React.useState<TransitionDirection>('initial')
  const [navTargetPath, setNavTargetPath] = React.useState<string | null>(null)

  const beginNavigation = React.useCallback(
    (dir: TransitionDirection, targetPath?: string) => {
      setDirection(dir)
      if (targetPath && targetPath !== pathname) {
        setNavTargetPath(targetPath)
      }
    },
    [pathname]
  )

  const isTransitioning = navTargetPath !== null && navTargetPath !== pathname

  const transitionClass =
    direction === 'forward'
      ? 'animate-auth-slide-right'
      : direction === 'backward'
        ? 'animate-auth-slide-left'
        : 'animate-fade-up'

  const isSignup = pathname === '/signup'

  const contextValue = React.useMemo(
    () => ({ setDirection, isTransitioning, beginNavigation }),
    [isTransitioning, beginNavigation]
  )

  return (
    <AuthTransitionContext.Provider value={contextValue}>
      <div className="relative min-h-screen w-full overflow-x-hidden bg-background text-foreground transition-colors duration-200">
        {/* Subtle full-screen ambient backdrop matching Dashboard Clinical Teal + Soft Mint */}
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_at_top_left,hsl(var(--primary)/0.07),transparent_52%),radial-gradient(ellipse_at_bottom_right,hsl(var(--pastel-mint)/0.65),transparent_55%)] dark:bg-[radial-gradient(ellipse_at_top_left,hsl(var(--primary)/0.14),transparent_52%),radial-gradient(ellipse_at_bottom_right,hsl(var(--secondary)/0.35),transparent_55%)]"
        />

        {/* Theme switcher aligned with Dashboard header */}
        <div className="absolute right-4 top-4 z-20 sm:right-6 sm:top-6">
          <ThemeToggle />
        </div>

        <div className="relative mx-auto grid min-h-screen w-full max-w-7xl lg:grid-cols-2">
          {/* Left split-screen branding & animated dental visual (desktop) */}
          <section
            aria-label="DentWise Overview"
            className="hidden lg:flex flex-col justify-between border-r border-border bg-card/40 px-12 py-10"
          >
            {/* Brand header */}
            <div className="flex items-center gap-3 animate-fade-in">
              <DentalBrandMark />
              <div>
                <p className="text-base font-semibold tracking-tight text-foreground">DentWise</p>
                <p className="text-xs text-muted-foreground">Smarter Dental Practice Management</p>
              </div>
            </div>

            {/* Centerpiece animated tooth visual + editorial copy */}
            <div className="my-auto flex flex-col items-center text-center gap-7 py-8">
              <DentalHeroVisual />

              <div className="max-w-md flex flex-col gap-3">
                <h1 className="text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
                  Your Clinic, <span className="text-primary">Smarter.</span>
                </h1>
                <p className="text-sm leading-relaxed text-muted-foreground">
                  Manage patient records, chairside appointments, dental charting, treatment plans,
                  and GST billing from one unified healthcare workspace.
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-2.5">
                {HIGHLIGHTS.map(({ icon: Icon, label }) => (
                  <div
                    key={label}
                    className="inline-flex items-center gap-2 rounded-full border border-border/90 bg-card px-3.5 py-1.5 text-xs font-medium text-foreground shadow-[0_1px_2px_rgba(23,43,42,0.04)] dark:shadow-[0_1px_3px_rgba(0,0,0,0.28)]"
                  >
                    <Icon className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                    <span>{label}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Footer note */}
            <p className="text-xs text-muted-foreground">
              DentWise — Smarter Dental Practice Management for dentists, receptionists, and care
              teams.
            </p>
          </section>

          {/* Right section: mobile brand strip + animated form card */}
          <section className="flex flex-col items-center justify-center px-4 pb-8 pt-14 sm:px-6 lg:py-8 lg:px-12">
            {/* Compact mobile/tablet branding */}
            <div className="mb-6 flex flex-col items-center text-center gap-2 lg:hidden animate-fade-in">
              <div className="flex items-center gap-2.5">
                <DentalBrandMark className="h-9 w-9" />
                <span className="text-lg font-semibold tracking-tight text-foreground">
                  DentWise
                </span>
              </div>
              <p className="text-xs text-muted-foreground">
                Smarter Dental Practice Management — Patients, appointments &amp; clinic operations.
              </p>
            </div>

            <div
              key={pathname}
              className={cn(
                'w-full transition-[max-width] duration-200',
                isSignup ? 'max-w-lg' : 'max-w-md',
                transitionClass
              )}
            >
              {children}
            </div>
          </section>
        </div>
      </div>
    </AuthTransitionContext.Provider>
  )
}
