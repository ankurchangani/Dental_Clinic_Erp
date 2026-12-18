// @ts-nocheck
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'
import React from 'react'
import { NextRequest } from 'next/server'
import { GlobalSearch } from '@/components/layout/global-search'
import { gsap } from '@/lib/gsap'

const mockPush = vi.fn()
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush }),
  usePathname: () => '/dashboard',
}))

vi.mock('@/lib/prisma', () => import('../__mocks__/prisma'))
vi.mock('@/lib/api-helpers', () => ({
  requireAuthAndRole: vi.fn(),
  getAuthenticatedHospital: vi.fn(),
}))

import { GET as searchGET } from '@/app/api/search/route'
import { requireAuthAndRole } from '@/lib/api-helpers'
import { prisma } from '@/lib/prisma'

describe('Intelligent GSAP GlobalSearch', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    vi.mocked(global.fetch).mockReset()
    mockPush.mockReset()
    window.localStorage.clear()
    vi.useFakeTimers({ shouldAdvanceTime: true })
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

  it('animates header search trigger focus expansion/glow and blur reset with GSAP', () => {
    const toSpy = vi.spyOn(gsap, 'to')

    render(<GlobalSearch />)
    const trigger = screen.getByRole('button', { name: 'Search patients, appointments...' })

    fireEvent.focus(trigger)
    expect(toSpy).toHaveBeenCalledWith(
      trigger,
      expect.objectContaining({
        scale: 1.015,
        duration: 0.2,
        ease: 'power2.out',
      })
    )

    fireEvent.blur(trigger)
    expect(toSpy).toHaveBeenCalledWith(
      trigger,
      expect.objectContaining({
        scale: 1,
        duration: 0.2,
        ease: 'power2.inOut',
        clearProps: 'transform,boxShadow',
      })
    )
  })

  it('shows quick suggestions & recent searches when empty, then animates live partial results and highlights matches', async () => {
    const fromToSpy = vi.spyOn(gsap, 'fromTo')
    vi.mocked(global.fetch).mockResolvedValue({
      ok: true,
      json: async () => ({
        patients: [
          {
            id: 'p1',
            label: 'Ankur Changani',
            sublabel: 'PAT-101 · 9876543210',
            href: '/patients/p1',
          },
          {
            id: 'p2',
            label: 'Ankur Patel',
            sublabel: 'PAT-102 · 9876543211',
            href: '/patients/p2',
          },
        ],
        appointments: [],
        invoices: [],
        staff: [],
        treatments: [],
      }),
    } as Response)

    render(<GlobalSearch />)
    fireEvent.click(screen.getByRole('button', { name: 'Search patients, appointments...' }))

    expect(screen.getByText('Quick search suggestions')).toBeInTheDocument()
    expect(screen.getByText('Invoices & Billing')).toBeInTheDocument()

    const input = screen.getByRole('combobox')
    fireEvent.change(input, { target: { value: 'ank' } })

    // Skeleton loading state before debounce completes
    expect(screen.getByText('Searching...')).toBeInTheDocument()

    await act(async () => {
      vi.advanceTimersByTime(300)
    })

    await waitFor(() => {
      expect(screen.getByText('Ankur Changani')).toBeInTheDocument()
      expect(screen.getByText('Ankur Patel')).toBeInTheDocument()
    })

    const marks = document.querySelectorAll('mark')
    expect(marks.length).toBeGreaterThanOrEqual(2)
    expect(marks[0].textContent).toBe('Ank')

    // Dropdown panel & staggered item animations triggered
    expect(
      fromToSpy.mock.calls.some(
        ([target, , vars]) =>
          target instanceof Element &&
          target.classList.contains('gs-results-panel') &&
          (vars as Record<string, unknown>)?.duration === 0.24
      )
    ).toBe(true)

    // Keyboard navigation + selection stores recent search and navigates
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    expect(screen.getAllByRole('option')[0]).toHaveAttribute('aria-selected', 'true')
    fireEvent.keyDown(input, { key: 'Enter' })

    expect(mockPush).toHaveBeenCalledWith('/patients/p1')

    // Re-opening displays the saved recent search
    fireEvent.keyDown(document, { key: '/' })
    expect(screen.getByText('Recent searches')).toBeInTheDocument()
    expect(screen.getByText('Ankur Changani')).toBeInTheDocument()
  })

  it('discards outdated search responses when user types a newer query', async () => {
    let resolveFirst!: (val: Response) => void
    let resolveSecond!: (val: Response) => void

    vi.mocked(global.fetch)
      .mockImplementationOnce(
        () =>
          new Promise<Response>((res) => {
            resolveFirst = res
          })
      )
      .mockImplementationOnce(
        () =>
          new Promise<Response>((res) => {
            resolveSecond = res
          })
      )

    render(<GlobalSearch />)
    fireEvent.keyDown(document, { key: '/' })
    const input = screen.getByRole('combobox')

    fireEvent.change(input, { target: { value: 'ank' } })
    await act(async () => {
      vi.advanceTimersByTime(300)
    })

    fireEvent.change(input, { target: { value: 'pat' } })
    await act(async () => {
      vi.advanceTimersByTime(300)
    })

    // Resolve newer query first, then older stale query
    await act(async () => {
      resolveSecond({
        ok: true,
        json: async () => ({
          patients: [{ id: 'p2', label: 'Patel Dental', sublabel: 'PAT-2', href: '/patients/p2' }],
          appointments: [],
          invoices: [],
          staff: [],
          treatments: [],
        }),
      } as Response)
    })

    await act(async () => {
      resolveFirst({
        ok: true,
        json: async () => ({
          patients: [{ id: 'p1', label: 'Stale Result', sublabel: 'OLD', href: '/patients/p1' }],
          appointments: [],
          invoices: [],
          staff: [],
          treatments: [],
        }),
      } as Response)
    })

    expect(screen.getByText('Patel Dental')).toBeInTheDocument()
    expect(screen.queryByText('Stale Result')).not.toBeInTheDocument()
  })

  it('closes search modal on Escape and respects prefers-reduced-motion', async () => {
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

    const toSpy = vi.spyOn(gsap, 'to')
    const fromToSpy = vi.spyOn(gsap, 'fromTo')

    render(<GlobalSearch />)
    const trigger = screen.getByRole('button', { name: 'Search patients, appointments...' })
    fireEvent.focus(trigger)
    fireEvent.click(trigger)

    const input = screen.getByRole('combobox')
    expect(input).toBeInTheDocument()
    fireEvent.keyDown(input, { key: 'Escape' })

    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
    expect(toSpy).not.toHaveBeenCalled()
    expect(fromToSpy).not.toHaveBeenCalled()
  })

  it('renders responsive triggers for mobile and desktop viewports and opens searchable modal', async () => {
    render(<GlobalSearch />)
    const desktopTrigger = screen.getByRole('button', {
      name: 'Search patients, appointments...',
    })
    const mobileTrigger = screen.getByRole('button', { name: 'Global Search' })

    expect(desktopTrigger.className).toContain('hidden sm:flex')
    expect(mobileTrigger.className).toContain('flex sm:hidden')

    fireEvent.click(mobileTrigger)
    const dialog = screen.getByRole('dialog')
    expect(dialog.className).toContain('w-[calc(100vw-1rem)]')
    expect(dialog.className).toContain('max-h-[85dvh]')
    expect(screen.getByRole('combobox').className).toContain('text-base sm:text-sm')
  })
})

describe('Enhanced /api/search matching', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(requireAuthAndRole).mockResolvedValue({
      error: null,
      user: { id: 'u1', name: 'Admin', role: 'ADMIN' },
      hospitalId: 'h1',
    } as any)
    vi.mocked(prisma.patient.findMany).mockResolvedValue([])
    vi.mocked(prisma.appointment.findMany).mockResolvedValue([])
    vi.mocked(prisma.invoice.findMany).mockResolvedValue([])
    vi.mocked(prisma.staff.findMany).mockResolvedValue([])
    vi.mocked(prisma.treatment.findMany).mockResolvedValue([])
  })

  it('splits multi-word queries into token AND conditions and searches doctor/procedure fields', async () => {
    await searchGET(new NextRequest('http://localhost/api/search?q=Ankur%20Chang'))

    const patientWhere = vi.mocked(prisma.patient.findMany).mock.calls[0]?.[0]?.where as any
    expect(patientWhere.AND).toHaveLength(2)
    expect(patientWhere.AND[0].OR).toEqual(
      expect.arrayContaining([{ firstName: { contains: 'Ankur' } }])
    )
    expect(patientWhere.AND[1].OR).toEqual(
      expect.arrayContaining([{ lastName: { contains: 'Chang' } }])
    )

    const apptWhere = vi.mocked(prisma.appointment.findMany).mock.calls[0]?.[0]?.where as any
    expect(apptWhere.AND[0].OR).toEqual(
      expect.arrayContaining([{ doctor: { firstName: { contains: 'Ankur' } } }])
    )

    const trtWhere = vi.mocked(prisma.treatment.findMany).mock.calls[0]?.[0]?.where as any
    expect(trtWhere.AND[0].OR).toEqual(
      expect.arrayContaining([{ procedure: { name: { contains: 'Ankur' } } }])
    )
  })

  it('returns category records when searching a module keyword like invoice', async () => {
    await searchGET(new NextRequest('http://localhost/api/search?q=invoice'))
    const invoiceWhere = vi.mocked(prisma.invoice.findMany).mock.calls[0]?.[0]?.where as any
    expect(invoiceWhere).toEqual({ hospitalId: 'h1' })
  })
})
