// @ts-nocheck
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, waitFor } from '@testing-library/react'
import React from 'react'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
}))

vi.mock('next-intl', () => ({
  useTranslations: () => Object.assign((k: string) => k, { has: () => true }),
}))

vi.mock('@/components/i18n/clinic-locale-provider', () => ({
  useClinicFormatters: () => ({
    formatDate: (d: string) => d,
    formatCurrency: (v: number) => `₹${v}`,
  }),
}))

vi.mock('@/components/billing/refund-dialog', () => ({
  RefundDialog: () => null,
}))

vi.mock('@/components/export-menu', () => ({
  ExportMenu: () => null,
}))

vi.mock('@/components/motion/motion-primitives', () => ({
  StaggerItem: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  AnimatedNumber: ({ value }: { value: number }) => <span>{value}</span>,
}))

import PaymentsPage from '@/app/(dashboard)/billing/payments/page'

beforeEach(() => {
  vi.clearAllMocks()
  global.fetch = vi.fn().mockResolvedValue({
    ok: true,
    json: async () => ({
      payments: [],
      summary: { totalReceived: 0, totalRefunded: 0 },
      pagination: { page: 1, limit: 10, total: 0, totalPages: 0 },
    }),
  } as any)
})

describe('P0-6: PaymentsPage date filter initialization', () => {
  it('initializes dateFrom and dateTo inputs to empty string instead of "all"', async () => {
    const { container } = render(<PaymentsPage />)

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalled()
    })

    const dateInputs = Array.from(
      container.querySelectorAll('input[type="date"]')
    ) as HTMLInputElement[]
    expect(dateInputs).toHaveLength(2)
    expect(dateInputs[0].value).toBe('')
    expect(dateInputs[1].value).toBe('')

    const fetchUrl = String(vi.mocked(global.fetch).mock.calls[0][0])
    expect(fetchUrl).not.toContain('dateFrom=all')
    expect(fetchUrl).not.toContain('dateTo=all')
  })
})
