// @ts-nocheck
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor, fireEvent } from '@testing-library/react'
import React from 'react'
import VideoConsultationsPage from '@/app/(dashboard)/video/page'
import { ChatWidget } from '@/components/ai/chat-widget'
import { AIProvider } from '@/components/ai/ai-provider'
import { gsap } from '@/lib/gsap'

const sampleConsultations = [
  {
    id: 'c1',
    status: 'IN_PROGRESS',
    scheduledAt: '2026-12-08T10:00:00.000Z',
    startedAt: '2026-12-08T10:01:00.000Z',
    endedAt: null,
    duration: 20,
    patient: {
      id: 'p1',
      patientId: 'PAT-001',
      firstName: 'Aarav',
      lastName: 'Sharma',
      phone: '9876543210',
    },
    doctor: {
      id: 'd1',
      firstName: 'Meera',
      lastName: 'Patel',
      specialization: 'Endodontics',
    },
    appointment: {
      id: 'a1',
      appointmentNo: 'APT-101',
    },
  },
  {
    id: 'c2',
    status: 'SCHEDULED',
    scheduledAt: '2026-12-08T11:30:00.000Z',
    startedAt: null,
    endedAt: null,
    duration: null,
    patient: {
      id: 'p2',
      patientId: 'PAT-002',
      firstName: 'Diya',
      lastName: 'Nair',
      phone: '9876543211',
    },
    doctor: {
      id: 'd1',
      firstName: 'Meera',
      lastName: 'Patel',
      specialization: 'Endodontics',
    },
    appointment: null,
  },
]

const sampleSummary = {
  scheduled: 4,
  inProgress: 1,
  completed: 9,
  cancelled: 2,
}

function mockFetchConsultations(consultations = sampleConsultations, summary = sampleSummary) {
  vi.mocked(global.fetch).mockImplementation(async () => {
    return {
      ok: true,
      status: 200,
      json: async () => ({
        consultations,
        totalPages: 1,
        summary,
      }),
    } as Response
  })
}

describe('Video Consultations GSAP animations', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    vi.mocked(global.fetch).mockReset()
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

  it('runs the coordinated page entrance GSAP timeline once and animates populated rows', async () => {
    mockFetchConsultations()
    const timelineSpy = vi.spyOn(gsap, 'timeline')
    const fromToSpy = vi.spyOn(gsap, 'fromTo')
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})

    const { unmount } = render(<VideoConsultationsPage />)

    expect(timelineSpy).toHaveBeenCalledTimes(1)

    await waitFor(() => {
      expect(screen.getByText('Aarav Sharma')).toBeInTheDocument()
      expect(screen.getByText('Diya Nair')).toBeInTheDocument()
    })

    const rowCall = fromToSpy.mock.calls.find(([target]) => target === '.vc-row')
    expect(rowCall).toBeDefined()
    expect(rowCall?.[1]).toEqual({ y: 10, opacity: 0 })
    expect(rowCall?.[2]).toMatchObject({
      y: 0,
      opacity: 1,
      duration: 0.35,
      stagger: 0.05,
      ease: 'power2.out',
    })

    expect(screen.getByRole('link', { name: 'APT-101' })).toHaveAttribute(
      'href',
      '/appointments/a1'
    )
    expect(errorSpy).not.toHaveBeenCalled()
    expect(warnSpy).not.toHaveBeenCalled()

    unmount()
  })

  it('animates the empty consultation state smoothly when no consultations are returned', async () => {
    mockFetchConsultations([], { scheduled: 0, inProgress: 0, completed: 0, cancelled: 0 })
    const fromToSpy = vi.spyOn(gsap, 'fromTo')

    render(<VideoConsultationsPage />)

    await waitFor(() => {
      expect(screen.getByText('No video consultations found')).toBeInTheDocument()
    })

    const emptyCall = fromToSpy.mock.calls.find(([target]) => target === '.vc-empty-state')
    expect(emptyCall).toBeDefined()
    expect(emptyCall?.[2]).toMatchObject({
      y: 0,
      opacity: 1,
      duration: 0.45,
      ease: 'power2.out',
    })
  })

  it('switches consultation filters smoothly without re-running the page entrance timeline', async () => {
    mockFetchConsultations()
    const timelineSpy = vi.spyOn(gsap, 'timeline')
    const fromToSpy = vi.spyOn(gsap, 'fromTo')

    render(<VideoConsultationsPage />)

    await waitFor(() => {
      expect(screen.getByText('Aarav Sharma')).toBeInTheDocument()
    })
    expect(timelineSpy).toHaveBeenCalledTimes(1)

    const scheduledBtn = screen.getByRole('button', { name: 'Scheduled' })
    fireEvent.click(scheduledBtn)

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith(expect.stringContaining('status=SCHEDULED'))
    })

    // Full page entrance timeline must NOT re-run when changing filters
    expect(timelineSpy).toHaveBeenCalledTimes(1)

    // Filter active transition ran on the newly selected button
    const filterCall = fromToSpy.mock.calls.find(
      ([target, , vars]) =>
        target instanceof Element &&
        target.getAttribute('data-filter-value') === 'SCHEDULED' &&
        (vars as Record<string, unknown>)?.duration === 0.25
    )
    expect(filterCall).toBeDefined()
  })

  it('animates summary card hover elevation and floating chat button hover scale', async () => {
    mockFetchConsultations()
    const toSpy = vi.spyOn(gsap, 'to')

    const { container } = render(
      <AIProvider>
        <VideoConsultationsPage />
        <ChatWidget />
      </AIProvider>
    )

    await waitFor(() => {
      expect(screen.getByText('Aarav Sharma')).toBeInTheDocument()
    })

    const firstCard = container.querySelector('.vc-stat-card') as HTMLElement
    expect(firstCard).toBeTruthy()

    fireEvent.mouseEnter(firstCard)
    expect(toSpy).toHaveBeenCalledWith(
      firstCard,
      expect.objectContaining({
        y: -4,
        duration: 0.25,
        ease: 'power2.out',
      })
    )

    fireEvent.mouseLeave(firstCard)
    expect(toSpy).toHaveBeenCalledWith(
      firstCard,
      expect.objectContaining({
        y: 0,
        duration: 0.25,
        ease: 'power2.out',
      })
    )

    const chatButton = screen.getByRole('button', { name: 'Open AI chat' })
    fireEvent.mouseEnter(chatButton)
    expect(toSpy).toHaveBeenCalledWith(
      chatButton,
      expect.objectContaining({
        scale: 1.04,
        duration: 0.2,
        ease: 'power2.out',
      })
    )

    fireEvent.mouseLeave(chatButton)
    expect(toSpy).toHaveBeenCalledWith(
      chatButton,
      expect.objectContaining({
        scale: 1,
        duration: 0.2,
        ease: 'power2.out',
      })
    )
  })

  it('skips GSAP animations when prefers-reduced-motion is reduce', async () => {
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
    mockFetchConsultations()

    const timelineSpy = vi.spyOn(gsap, 'timeline')
    const fromToSpy = vi.spyOn(gsap, 'fromTo')
    const toSpy = vi.spyOn(gsap, 'to')

    const { container } = render(
      <AIProvider>
        <VideoConsultationsPage />
        <ChatWidget />
      </AIProvider>
    )

    await waitFor(() => {
      expect(screen.getByText('Aarav Sharma')).toBeInTheDocument()
    })

    const firstCard = container.querySelector('.vc-stat-card') as HTMLElement
    fireEvent.mouseEnter(firstCard)
    const chatButton = screen.getByRole('button', { name: 'Open AI chat' })
    fireEvent.mouseEnter(chatButton)

    expect(timelineSpy).not.toHaveBeenCalled()
    expect(fromToSpy).not.toHaveBeenCalled()
    expect(toSpy).not.toHaveBeenCalled()
  })
})
