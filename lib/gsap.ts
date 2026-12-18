'use client'

import * as React from 'react'
import gsap from 'gsap'
import { useGSAP } from '@gsap/react'
import { prefersReducedMotion } from '@/components/ui/motion'

if (typeof window !== 'undefined') {
  gsap.registerPlugin(useGSAP)
}

export interface ButtonHoverAnimationOptions {
  y?: number
  scale?: number
}

function isTouchHoverUnsupported(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false
  }
  return window.matchMedia('(hover: none)')?.matches ?? false
}

export function animateButtonHover(
  target: HTMLElement,
  options?: ButtonHoverAnimationOptions
): void {
  if (prefersReducedMotion() || isTouchHoverUnsupported()) return
  gsap.to(target, {
    y: options?.y ?? -2,
    scale: options?.scale ?? 1.02,
    duration: 0.2,
    ease: 'power2.out',
    overwrite: 'auto',
  })
}

export function animateButtonLeave(target: HTMLElement): void {
  if (prefersReducedMotion()) return
  gsap.to(target, {
    y: 0,
    scale: 1,
    duration: 0.22,
    ease: 'power2.inOut',
    overwrite: 'auto',
    clearProps: 'transform',
  })
}

export function animateButtonActive(target: HTMLElement): void {
  if (prefersReducedMotion()) return
  gsap.to(target, {
    y: 0,
    scale: 0.98,
    duration: 0.1,
    ease: 'power2.out',
    overwrite: 'auto',
  })
}

export interface UseButtonHoverParams<T extends HTMLElement = HTMLButtonElement> {
  enabled?: boolean
  disabled?: boolean
  y?: number
  scale?: number
  onPointerEnter?: React.PointerEventHandler<T>
  onPointerDown?: React.PointerEventHandler<T>
  onPointerUp?: React.PointerEventHandler<T>
  onPointerCancel?: React.PointerEventHandler<T>
  onMouseEnter?: React.MouseEventHandler<T>
  onMouseLeave?: React.MouseEventHandler<T>
  onMouseDown?: React.MouseEventHandler<T>
  onMouseUp?: React.MouseEventHandler<T>
  onBlur?: React.FocusEventHandler<T>
}

/**
 * Reusable GSAP hover & press interaction hook for buttons across DentalERP.
 * Handles desktop mouse hover lift/scale, active press feedback, touch safety,
 * reduced-motion respect, disabled reset, and unmount tween cleanup.
 */
export function useButtonHoverAnimation<T extends HTMLElement = HTMLButtonElement>({
  enabled = true,
  disabled = false,
  y = -2,
  scale = 1.02,
  onPointerEnter,
  onPointerDown,
  onPointerUp,
  onPointerCancel,
  onMouseEnter,
  onMouseLeave,
  onMouseDown,
  onMouseUp,
  onBlur,
}: UseButtonHoverParams<T> = {}) {
  const elementRef = React.useRef<T | null>(null)
  const lastPointerTouchRef = React.useRef(false)

  React.useEffect(() => {
    const node = elementRef.current
    if (!node) return
    if (disabled || !enabled) {
      gsap.killTweensOf(node)
      gsap.set(node, { clearProps: 'transform' })
    }
    return () => {
      gsap.killTweensOf(node)
    }
  }, [disabled, enabled])

  const handlePointerEnter: React.PointerEventHandler<T> = React.useCallback(
    (e) => {
      lastPointerTouchRef.current = e.pointerType === 'touch'
      onPointerEnter?.(e)
    },
    [onPointerEnter]
  )

  const handleMouseEnter: React.MouseEventHandler<T> = React.useCallback(
    (e) => {
      onMouseEnter?.(e)
      if (!enabled || disabled || lastPointerTouchRef.current) return
      animateButtonHover(e.currentTarget, { y, scale })
    },
    [enabled, disabled, y, scale, onMouseEnter]
  )

  const handleMouseLeave: React.MouseEventHandler<T> = React.useCallback(
    (e) => {
      lastPointerTouchRef.current = false
      onMouseLeave?.(e)
      if (!enabled) return
      animateButtonLeave(e.currentTarget)
    },
    [enabled, onMouseLeave]
  )

  const handlePointerDown: React.PointerEventHandler<T> = React.useCallback(
    (e) => {
      lastPointerTouchRef.current = e.pointerType === 'touch'
      onPointerDown?.(e)
      if (!enabled || disabled) return
      animateButtonActive(e.currentTarget)
    },
    [enabled, disabled, onPointerDown]
  )

  const handleMouseDown: React.MouseEventHandler<T> = React.useCallback(
    (e) => {
      onMouseDown?.(e)
      if (!enabled || disabled || lastPointerTouchRef.current) return
      animateButtonActive(e.currentTarget)
    },
    [enabled, disabled, onMouseDown]
  )

  const handlePointerUp: React.PointerEventHandler<T> = React.useCallback(
    (e) => {
      onPointerUp?.(e)
      if (!enabled || disabled) return
      if (e.pointerType === 'touch') {
        animateButtonLeave(e.currentTarget)
      }
    },
    [enabled, disabled, onPointerUp]
  )

  const handleMouseUp: React.MouseEventHandler<T> = React.useCallback(
    (e) => {
      onMouseUp?.(e)
      if (!enabled || disabled || lastPointerTouchRef.current) return
      if (typeof e.currentTarget.matches === 'function' && e.currentTarget.matches(':hover')) {
        animateButtonHover(e.currentTarget, { y, scale })
      } else {
        animateButtonLeave(e.currentTarget)
      }
    },
    [enabled, disabled, y, scale, onMouseUp]
  )

  const handlePointerCancel: React.PointerEventHandler<T> = React.useCallback(
    (e) => {
      lastPointerTouchRef.current = false
      onPointerCancel?.(e)
      if (!enabled) return
      animateButtonLeave(e.currentTarget)
    },
    [enabled, onPointerCancel]
  )

  const handleBlur: React.FocusEventHandler<T> = React.useCallback(
    (e) => {
      onBlur?.(e)
      if (!enabled) return
      if (typeof e.currentTarget.matches !== 'function' || !e.currentTarget.matches(':hover')) {
        animateButtonLeave(e.currentTarget)
      }
    },
    [enabled, onBlur]
  )

  return {
    elementRef,
    eventHandlers: {
      onPointerEnter: handlePointerEnter,
      onPointerDown: handlePointerDown,
      onPointerUp: handlePointerUp,
      onPointerCancel: handlePointerCancel,
      onMouseEnter: handleMouseEnter,
      onMouseLeave: handleMouseLeave,
      onMouseDown: handleMouseDown,
      onMouseUp: handleMouseUp,
      onBlur: handleBlur,
    },
  }
}

export function mergeRefs<T>(...refs: Array<React.Ref<T> | undefined>): React.RefCallback<T> {
  return (value) => {
    for (const ref of refs) {
      if (typeof ref === 'function') {
        ref(value)
      } else if (ref && typeof ref === 'object') {
        ;(ref as React.MutableRefObject<T | null>).current = value
      }
    }
  }
}

export { gsap, useGSAP, prefersReducedMotion }
