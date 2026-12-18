// @ts-nocheck
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, act, fireEvent } from '@testing-library/react'
import React from 'react'
import {
  AnimatedNumber,
  StaggerItem,
  prefersReducedMotion,
  useAnimatedPresence,
} from '@/components/ui/motion'
import { SidebarProvider, useSidebar } from '@/components/layout/sidebar-context'
import { MobileSidebar } from '@/components/layout/mobile-sidebar'

describe('Motion primitives', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it('prefersReducedMotion returns boolean safely when matchMedia is available', () => {
    expect(typeof prefersReducedMotion()).toBe('boolean')
  })

  it('AnimatedNumber renders initial value immediately without delaying data visibility', () => {
    render(<AnimatedNumber value={42} />)
    expect(screen.getByText('42')).toBeInTheDocument()
  })

  it('AnimatedNumber applies custom formatter and tabular-nums', () => {
    render(<AnimatedNumber value={1500} format={(v) => `$${Math.round(v)}`} />)
    const el = screen.getByText('$1500')
    expect(el).toBeInTheDocument()
    expect(el.className).toContain('tabular-nums')
  })

  it('AnimatedNumber updates immediately when prefers-reduced-motion is reduce', () => {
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

    const { rerender } = render(<AnimatedNumber value={10} />)
    expect(screen.getByText('10')).toBeInTheDocument()

    rerender(<AnimatedNumber value={25} />)
    expect(screen.getByText('25')).toBeInTheDocument()
  })

  it('AnimatedNumber interpolates smoothly via requestAnimationFrame when motion is allowed', () => {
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
    let now = 0
    vi.spyOn(performance, 'now').mockImplementation(() => now)
    const callbacks: FrameRequestCallback[] = []
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      callbacks.push(cb)
      return callbacks.length
    })

    const { rerender } = render(<AnimatedNumber value={0} duration={400} />)
    expect(screen.getByText('0')).toBeInTheDocument()

    rerender(<AnimatedNumber value={100} duration={400} />)
    expect(callbacks.length).toBeGreaterThan(0)

    act(() => {
      now = 400
      callbacks[callbacks.length - 1](400)
    })
    expect(screen.getByText('100')).toBeInTheDocument()
  })

  it('StaggerItem sets --stagger-index CSS variable and stagger-item class', () => {
    const { container } = render(
      <StaggerItem index={3} data-testid="stagger">
        <span>Item</span>
      </StaggerItem>
    )
    const el = container.firstChild as HTMLElement
    expect(el.className).toContain('stagger-item')
    expect(el.style.getPropertyValue('--stagger-index')).toBe('3')
  })
})

function PresenceProbe({ open, duration = 200 }: { open: boolean; duration?: number }) {
  const { mounted, state } = useAnimatedPresence(open, duration)
  if (!mounted) return null
  return (
    <div data-testid="presence-panel" data-state={state}>
      Panel
    </div>
  )
}

function MobileSidebarHarness() {
  const { mobileOpen, setMobileOpen } = useSidebar()
  return (
    <div>
      <button type="button" onClick={() => setMobileOpen(!mobileOpen)}>
        Toggle
      </button>
      <MobileSidebar role="ADMIN" hospitalName="Dental Clinic" />
    </div>
  )
}

describe('Dashboard open/close presence animations', () => {
  beforeEach(() => {
    vi.useFakeTimers()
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
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('useAnimatedPresence keeps element mounted with data-state="closed" until closing animation finishes', () => {
    const { rerender } = render(<PresenceProbe open={false} duration={200} />)
    expect(screen.queryByTestId('presence-panel')).not.toBeInTheDocument()

    rerender(<PresenceProbe open={true} duration={200} />)
    expect(screen.getByTestId('presence-panel')).toHaveAttribute('data-state', 'open')

    rerender(<PresenceProbe open={false} duration={200} />)
    // Still mounted while closing animation runs
    expect(screen.getByTestId('presence-panel')).toHaveAttribute('data-state', 'closed')

    act(() => {
      vi.advanceTimersByTime(199)
    })
    expect(screen.getByTestId('presence-panel')).toBeInTheDocument()

    act(() => {
      vi.advanceTimersByTime(1)
    })
    expect(screen.queryByTestId('presence-panel')).not.toBeInTheDocument()
  })

  it('useAnimatedPresence unmounts immediately when prefers-reduced-motion is reduce', () => {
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

    const { rerender } = render(<PresenceProbe open={true} duration={200} />)
    expect(screen.getByTestId('presence-panel')).toHaveAttribute('data-state', 'open')

    rerender(<PresenceProbe open={false} duration={200} />)
    expect(screen.queryByTestId('presence-panel')).not.toBeInTheDocument()
  })

  it('MobileSidebar opens smoothly, closes on Escape/backdrop, and waits for closing animation', () => {
    render(
      <SidebarProvider>
        <MobileSidebarHarness />
      </SidebarProvider>
    )

    fireEvent.click(screen.getByRole('button', { name: 'Toggle' }))
    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveAttribute('data-state', 'open')

    // Escape triggers closing animation without instant unmount
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.getByRole('dialog')).toHaveAttribute('data-state', 'closed')

    act(() => {
      vi.advanceTimersByTime(300)
    })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    // Re-open and close by clicking backdrop outside the drawer
    fireEvent.click(screen.getByRole('button', { name: 'Toggle' }))
    expect(screen.getByRole('dialog')).toHaveAttribute('data-state', 'open')

    const wrapper = document.getElementById('mobile-dashboard-sidebar')!
    const backdrop = wrapper.firstElementChild as HTMLElement
    fireEvent.click(backdrop)
    expect(screen.getByRole('dialog')).toHaveAttribute('data-state', 'closed')

    act(() => {
      vi.advanceTimersByTime(300)
    })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})
