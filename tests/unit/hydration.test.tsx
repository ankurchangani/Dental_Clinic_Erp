// @ts-nocheck
import { describe, it, expect, vi, beforeEach } from 'vitest'
import React from 'react'
import { renderToString } from 'react-dom/server'
import { hydrateRoot } from 'react-dom/client'
import { act } from '@testing-library/react'
import { DashboardShell } from '@/components/layout/dashboard-shell'
import VideoConsultationsPage from '@/app/(dashboard)/video/page'
import DashboardPage from '@/app/(dashboard)/dashboard/page'
import { AuthShell } from '@/components/auth/auth-shell'
import LoginPage from '@/app/(auth)/login/page'
import SignupPage from '@/app/(auth)/signup/page'
import { Providers } from '@/components/providers'
import { Toaster } from '@/components/ui/toaster'

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    prefetch: vi.fn(),
    back: vi.fn(),
    forward: vi.fn(),
    refresh: vi.fn(),
  }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => '/video',
  useParams: () => ({}),
}))

describe('SSR Hydration consistency', () => {
  beforeEach(() => {
    vi.mocked(global.fetch).mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        consultations: [],
        totalPages: 1,
        summary: { scheduled: 0, inProgress: 0, completed: 0, cancelled: 0 },
        notifications: [],
        unreadCount: 0,
      }),
    } as Response)
  })

  async function assertCleanHydration(element: React.ReactElement) {
    const recoverableErrors: unknown[] = []
    const consoleErrors: unknown[] = []
    const origError = console.error
    console.error = (...args: unknown[]) => {
      consoleErrors.push(args)
    }

    const html = renderToString(element)

    const container = document.createElement('div')
    container.innerHTML = html
    document.body.appendChild(container)

    let root: ReturnType<typeof hydrateRoot> | null = null
    try {
      await act(async () => {
        root = hydrateRoot(container, element, {
          onRecoverableError: (err) => {
            recoverableErrors.push(err)
          },
        })
      })
    } finally {
      console.error = origError
      await act(async () => {
        root?.unmount()
      })
      container.remove()
    }

    expect(recoverableErrors).toEqual([])
    const hydrationMsgs = consoleErrors.filter((args) =>
      String(args[0] ?? '')
        .toLowerCase()
        .includes('hydrat')
    )
    expect(hydrationMsgs).toEqual([])
  }

  it('hydrates DashboardShell + VideoConsultationsPage cleanly', async () => {
    await assertCleanHydration(
      <Providers>
        <DashboardShell
          user={{ name: 'Dr. Admin', email: 'admin@clinic.in', role: 'ADMIN' }}
          hospital={{ name: 'Clinic', plan: 'PRO', logo: null }}
        >
          <VideoConsultationsPage />
        </DashboardShell>
        <Toaster />
      </Providers>
    )
  })

  it('hydrates DashboardShell + DashboardPage cleanly', async () => {
    await assertCleanHydration(
      <Providers>
        <DashboardShell
          user={{ name: 'Dr. Admin', email: 'admin@clinic.in', role: 'ADMIN' }}
          hospital={{ name: 'Clinic', plan: 'PRO', logo: null }}
        >
          <DashboardPage />
        </DashboardShell>
        <Toaster />
      </Providers>
    )
  })

  it('hydrates AuthShell + LoginPage cleanly', async () => {
    await assertCleanHydration(
      <Providers>
        <AuthShell>
          <LoginPage />
        </AuthShell>
        <Toaster />
      </Providers>
    )
  })

  it('hydrates AuthShell + SignupPage cleanly', async () => {
    await assertCleanHydration(
      <Providers>
        <AuthShell>
          <SignupPage />
        </AuthShell>
        <Toaster />
      </Providers>
    )
  })
})
