// @ts-nocheck
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import React from 'react'
import { SidebarProvider, useSidebar } from '@/components/layout/sidebar-context'
import { Sidebar } from '@/components/layout/sidebar'
import { MobileSidebar } from '@/components/layout/mobile-sidebar'
import { gsap } from '@/lib/gsap'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => '/dashboard',
}))

function DesktopSidebarHarness() {
  return (
    <SidebarProvider>
      <div className="flex">
        <Sidebar role="ADMIN" hospitalName="Bright Smile Dental" plan="PRO" />
        <div data-dashboard-main className="flex flex-1 min-w-0 flex-col">
          Main Content
        </div>
      </div>
    </SidebarProvider>
  )
}

function MobileDrawerHarness() {
  const { mobileOpen, setMobileOpen } = useSidebar()
  return (
    <div>
      <button type="button" onClick={() => setMobileOpen(!mobileOpen)}>
        Open Mobile Menu
      </button>
      <MobileSidebar role="ADMIN" hospitalName="Bright Smile Dental" />
    </div>
  )
}

describe('Sidebar & MobileSidebar animations', () => {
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
    vi.useRealTimers()
  })

  it('transitions desktop Sidebar width smoothly and fades out labels before unmounting on transitionend', () => {
    const { container } = render(<DesktopSidebarHarness />)
    const sidebarEl = container.querySelector('[data-collapsed]') as HTMLElement

    expect(sidebarEl).toHaveAttribute('data-collapsed', 'false')
    expect(sidebarEl.className).toContain('w-[250px]')
    expect(sidebarEl.className).toContain('transition-[width]')
    expect(sidebarEl.className).toContain('duration-[280ms]')
    expect(sidebarEl.className).toContain('ease-[cubic-bezier(0.4,0,0.2,1)]')
    expect(sidebarEl.className).toContain('motion-reduce:transition-none')

    const collapseBtn = screen.getByRole('button', { name: 'Collapse sidebar' })
    expect(collapseBtn).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('Patients')).toBeInTheDocument()

    // Collapse begins smooth width transition and fades labels cleanly without instant pop
    fireEvent.click(collapseBtn)
    expect(sidebarEl).toHaveAttribute('data-collapsed', 'true')
    expect(sidebarEl.className).toContain('w-[72px]')
    expect(screen.getByText('Patients').className).toContain('opacity-0')

    // After width transitionend completes, hidden label text unmounts cleanly
    fireEvent.transitionEnd(sidebarEl, { propertyName: 'width' })
    expect(screen.queryByText('Bright Smile Dental')).not.toBeInTheDocument()

    const expandBtn = screen.getByRole('button', { name: 'Expand sidebar' })
    expect(expandBtn).toHaveAttribute('aria-expanded', 'false')

    // Rapid toggle back to expanded restores labels smoothly
    fireEvent.click(expandBtn)
    expect(sidebarEl).toHaveAttribute('data-collapsed', 'false')
    expect(sidebarEl.className).toContain('w-[250px]')
    expect(screen.getByText('Bright Smile Dental')).toBeInTheDocument()
    expect(screen.getByText('Patients').className).toContain('opacity-100')
  })

  it('keeps nav link DOM nodes and icon containers mounted across toggle states', () => {
    const { container } = render(<DesktopSidebarHarness />)
    const navLinks = container.querySelectorAll('nav a')
    expect(navLinks.length).toBeGreaterThan(0)
    const firstLink = navLinks[0]
    expect(firstLink.className).toContain('overflow-hidden')
    expect(firstLink.className).toContain('min-w-0')

    fireEvent.click(screen.getByRole('button', { name: 'Collapse sidebar' }))
    fireEvent.transitionEnd(container.querySelector('[data-collapsed]')!, {
      propertyName: 'width',
    })
    const afterLinks = container.querySelectorAll('nav a')
    expect(afterLinks[0]).toBe(firstLink)
  })

  it('animates MobileSidebar drawer from left and closes on nav item click', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const timelineSpy = vi.spyOn(gsap, 'timeline')

    render(
      <SidebarProvider>
        <MobileDrawerHarness />
      </SidebarProvider>
    )

    fireEvent.click(screen.getByRole('button', { name: 'Open Mobile Menu' }))
    expect(screen.getByRole('dialog')).toHaveAttribute('data-state', 'open')
    expect(timelineSpy).toHaveBeenCalled()

    fireEvent.click(screen.getByRole('link', { name: 'Patients' }))
    expect(screen.getByRole('dialog')).toHaveAttribute('data-state', 'closed')

    await act(async () => {
      vi.advanceTimersByTime(320)
    })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('unmounts desktop labels immediately and skips MobileSidebar GSAP timeline when prefers-reduced-motion is reduce', () => {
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
    const timelineSpy = vi.spyOn(gsap, 'timeline')

    const { rerender } = render(<DesktopSidebarHarness />)
    fireEvent.click(screen.getByRole('button', { name: 'Collapse sidebar' }))
    expect(screen.queryByText('Bright Smile Dental')).not.toBeInTheDocument()

    rerender(
      <SidebarProvider>
        <MobileDrawerHarness />
      </SidebarProvider>
    )
    fireEvent.click(screen.getByRole('button', { name: 'Open Mobile Menu' }))
    expect(timelineSpy).not.toHaveBeenCalled()
  })
})
