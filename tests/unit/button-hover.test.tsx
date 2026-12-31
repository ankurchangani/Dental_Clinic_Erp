// @ts-nocheck
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import React from 'react'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { gsap } from '@/lib/gsap'

describe('Button GSAP hover and press animations', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }))
  })

  afterEach(() => {
    gsap.killTweensOf('*')
  })

  it('animates hover lift/scale and smooth return across button variants', () => {
    const toSpy = vi.spyOn(gsap, 'to')

    render(
      <div>
        <Button>Book Appointment</Button>
        <Button variant="outline">Cancel</Button>
        <Button variant="secondary">Secondary</Button>
        <Button variant="ghost" size="icon" aria-label="View">
          <span>V</span>
        </Button>
      </div>
    )

    const primary = screen.getByRole('button', { name: 'Book Appointment' })
    expect(primary.className).toContain('hover:shadow-sm')
    expect(primary.className).toContain('hover:bg-[hsl(var(--primary-dark))]')
    expect(primary.className).not.toContain('transition-all')

    const outline = screen.getByRole('button', { name: 'Cancel' })
    expect(outline.className).toContain('hover:border-primary/40')

    const iconBtn = screen.getByRole('button', { name: 'View' })
    expect(iconBtn.className).toContain(
      'hover:[&_svg:not(.animate-spin):not([data-theme-icon])]:scale-110'
    )

    fireEvent.mouseEnter(primary)
    expect(toSpy).toHaveBeenCalledWith(
      primary,
      expect.objectContaining({
        y: -2,
        scale: 1.02,
        duration: 0.2,
        ease: 'power2.out',
      })
    )

    fireEvent.mouseLeave(primary)
    expect(toSpy).toHaveBeenCalledWith(
      primary,
      expect.objectContaining({
        y: 0,
        scale: 1,
        duration: 0.22,
        ease: 'power2.inOut',
        clearProps: 'transform',
      })
    )
  })

  it('animates active scale(0.98) on press and preserves click/custom handlers', () => {
    const toSpy = vi.spyOn(gsap, 'to')
    const onClick = vi.fn()
    const onMouseEnter = vi.fn()

    render(
      <Button onClick={onClick} onMouseEnter={onMouseEnter}>
        Record Payment
      </Button>
    )

    const btn = screen.getByRole('button', { name: 'Record Payment' })
    fireEvent.mouseEnter(btn)
    expect(onMouseEnter).toHaveBeenCalledTimes(1)

    fireEvent.mouseDown(btn)
    expect(toSpy).toHaveBeenCalledWith(
      btn,
      expect.objectContaining({
        y: 0,
        scale: 0.98,
        duration: 0.1,
        ease: 'power2.out',
      })
    )

    fireEvent.mouseUp(btn)
    fireEvent.click(btn)
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('supports Button asChild with Link without interfering with navigation attributes', () => {
    const toSpy = vi.spyOn(gsap, 'to')

    render(
      <Button asChild variant="outline">
        <Link href="/appointments/new">New Appointment</Link>
      </Button>
    )

    const link = screen.getByRole('link', { name: 'New Appointment' })
    expect(link).toHaveAttribute('href', '/appointments/new')

    fireEvent.mouseEnter(link)
    expect(toSpy).toHaveBeenCalledWith(
      link,
      expect.objectContaining({
        y: -2,
        scale: 1.02,
      })
    )
  })

  it('skips hover lift on link variant and disabled buttons', () => {
    const toSpy = vi.spyOn(gsap, 'to')

    render(
      <div>
        <Button variant="link">Learn more</Button>
        <Button disabled>Disabled Action</Button>
      </div>
    )

    const linkBtn = screen.getByRole('button', { name: 'Learn more' })
    const disabledBtn = screen.getByRole('button', { name: 'Disabled Action' })

    fireEvent.mouseEnter(linkBtn)
    fireEvent.mouseEnter(disabledBtn)
    fireEvent.mouseDown(disabledBtn)

    expect(toSpy).not.toHaveBeenCalled()
  })

  it('skips hover animations on touch-only devices and when prefers-reduced-motion is reduce', () => {
    const toSpy = vi.spyOn(gsap, 'to')

    vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => ({
      matches: query === '(hover: none)',
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }))

    const { rerender } = render(<Button>Save Invoice</Button>)
    const btn = screen.getByRole('button', { name: 'Save Invoice' })
    fireEvent.mouseEnter(btn)
    expect(toSpy).not.toHaveBeenCalled()

    vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => ({
      matches: query === '(prefers-reduced-motion: reduce)',
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }))

    rerender(<Button>Save Invoice</Button>)
    fireEvent.mouseEnter(btn)
    fireEvent.mouseDown(btn)
    fireEvent.mouseLeave(btn)
    expect(toSpy).not.toHaveBeenCalled()
  })

  it('kills GSAP tweens on unmount', () => {
    const killSpy = vi.spyOn(gsap, 'killTweensOf')
    const { unmount } = render(<Button>Create Patient</Button>)
    const btn = screen.getByRole('button', { name: 'Create Patient' })

    unmount()
    expect(killSpy).toHaveBeenCalledWith(btn)
  })
})
