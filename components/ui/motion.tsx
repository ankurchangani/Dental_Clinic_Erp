'use client'

import * as React from 'react'
import { cn } from '@/lib/utils'

/**
 * Check whether the user prefers reduced motion. Safe in SSR and JSDOM.
 */
export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return true
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)')?.matches ?? false
}

interface AnimatedNumberProps {
  value: number
  format?: (val: number) => string
  duration?: number
  className?: string
}

/**
 * Smoothly interpolates numeric KPI values when data updates (e.g. changing
 * filters or refreshing live stats) while rendering the exact initial value
 * immediately on first paint so clinical data is never delayed.
 */
export function AnimatedNumber({
  value,
  format = (v) => Math.round(v).toString(),
  duration = 380,
  className,
}: AnimatedNumberProps) {
  const [display, setDisplay] = React.useState(value)
  const prevRef = React.useRef(value)
  const rafRef = React.useRef<number | null>(null)
  const reduced = prefersReducedMotion()

  React.useEffect(() => {
    const startVal = prevRef.current
    const endVal = value

    if (startVal === endVal) return

    if (reduced || typeof window.requestAnimationFrame !== 'function') {
      prevRef.current = endVal
      return
    }

    const startTime = performance.now()
    const step = (now: number) => {
      const elapsed = now - startTime
      const progress = Math.min(elapsed / duration, 1)
      // Cubic ease-out
      const eased = 1 - Math.pow(1 - progress, 3)
      setDisplay(startVal + (endVal - startVal) * eased)

      if (progress < 1) {
        rafRef.current = window.requestAnimationFrame(step)
      } else {
        prevRef.current = endVal
        setDisplay(endVal)
      }
    }

    rafRef.current = window.requestAnimationFrame(step)

    return () => {
      if (rafRef.current !== null && typeof window.cancelAnimationFrame === 'function') {
        window.cancelAnimationFrame(rafRef.current)
      }
      prevRef.current = endVal
    }
  }, [value, duration, reduced])

  return <span className={cn('tabular-nums', className)}>{format(reduced ? value : display)}</span>
}

interface StaggerItemProps extends React.HTMLAttributes<HTMLDivElement> {
  index?: number
}

/**
 * Lightweight CSS-driven staggered entrance container. Uses CSS custom property
 * `--stagger-index` so it requires zero JS timers or re-renders.
 */
export function StaggerItem({ index = 0, className, style, children, ...props }: StaggerItemProps) {
  return (
    <div
      className={cn('stagger-item', className)}
      style={{ '--stagger-index': index, ...style } as React.CSSProperties}
      {...props}
    >
      {children}
    </div>
  )
}

/**
 * Delays unmounting until a CSS closing animation completes, while staying
 * immediate when `prefers-reduced-motion: reduce` is enabled.
 */
export function useAnimatedPresence(open: boolean, durationMs = 200) {
  const [prevOpen, setPrevOpen] = React.useState(open)
  const [closing, setClosing] = React.useState(false)

  if (open !== prevOpen) {
    setPrevOpen(open)
    if (!open && !prefersReducedMotion()) {
      setClosing(true)
    } else if (open) {
      setClosing(false)
    }
  }

  React.useEffect(() => {
    if (!closing) return
    const timer = window.setTimeout(() => {
      setClosing(false)
    }, durationMs)
    return () => window.clearTimeout(timer)
  }, [closing, durationMs])

  return {
    mounted: open || closing,
    state: (open ? 'open' : 'closed') as 'open' | 'closed',
  }
}
