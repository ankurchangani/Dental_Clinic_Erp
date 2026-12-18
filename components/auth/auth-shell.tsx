'use client'

import * as React from 'react'
import { usePathname } from 'next/navigation'
import { ShieldCheck, CalendarCheck2, Activity } from 'lucide-react'
import { cn } from '@/lib/utils'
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
 * Split-screen authentication shell for DentalERP.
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
      <div className="auth-theme relative min-h-screen w-full overflow-x-hidden bg-[#020B18] text-[#F1F5F9]">
        {/* Subtle full-screen ambient backdrop */}
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_at_top_left,rgba(18,184,240,0.12),transparent_50%),radial-gradient(ellipse_at_bottom_right,rgba(2,132,199,0.1),transparent_55%)]"
        />

        <div className="relative mx-auto grid min-h-screen w-full max-w-7xl lg:grid-cols-2">
          {/* Left split-screen branding & animated dental visual (desktop) */}
          <section
            aria-label="DentalERP Overview"
            className="hidden lg:flex flex-col justify-between border-r border-[#1E293B]/80 px-12 py-10"
          >
            {/* Brand header */}
            <div className="flex items-center gap-3 animate-fade-in">
              <DentalBrandMark />
              <div>
                <p className="text-base font-semibold tracking-tight text-[#F1F5F9]">DentalERP</p>
                <p className="text-xs text-[#94A3B8]">Dental Clinic ERP Platform</p>
              </div>
            </div>

            {/* Centerpiece animated tooth visual + editorial copy */}
            <div className="my-auto flex flex-col items-center text-center gap-7 py-8">
              <DentalHeroVisual />

              <div className="max-w-md flex flex-col gap-3">
                <h1 className="text-3xl font-bold tracking-tight text-[#F1F5F9] sm:text-4xl">
                  Your Clinic,{' '}
                  <span className="bg-linear-to-r from-[#12B8F0] to-[#0284C7] bg-clip-text text-transparent">
                    Smarter.
                  </span>
                </h1>
                <p className="text-sm leading-relaxed text-[#94A3B8]">
                  Manage patient records, chairside appointments, dental charting, treatment plans,
                  and GST billing from one unified healthcare workspace.
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-2.5">
                {HIGHLIGHTS.map(({ icon: Icon, label }) => (
                  <div
                    key={label}
                    className="inline-flex items-center gap-2 rounded-full border border-[#1E293B] bg-[#0B1424]/80 px-3.5 py-1.5 text-xs font-medium text-[#F1F5F9]"
                  >
                    <Icon className="h-3.5 w-3.5 text-[#12B8F0]" aria-hidden="true" />
                    <span>{label}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Footer note */}
            <p className="text-xs text-[#94A3B8]">
              Precision clinic operations for dentists, receptionists, and care teams.
            </p>
          </section>

          {/* Right section: mobile brand strip + animated form card */}
          <section className="flex flex-col items-center justify-center px-4 py-8 sm:px-6 lg:px-12">
            {/* Compact mobile/tablet branding */}
            <div className="mb-6 flex flex-col items-center text-center gap-2 lg:hidden animate-fade-in">
              <div className="flex items-center gap-2.5">
                <DentalBrandMark className="h-9 w-9" />
                <span className="text-lg font-semibold tracking-tight text-[#F1F5F9]">
                  DentalERP
                </span>
              </div>
              <p className="text-xs text-[#94A3B8]">
                Your Clinic, Smarter. — Patients, appointments &amp; clinic operations.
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
