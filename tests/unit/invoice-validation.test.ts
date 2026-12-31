import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

vi.mock('@/lib/billing-utils', () => ({
  generateInvoiceNo: vi.fn().mockResolvedValue('INV202612310001'),
  calculateInvoiceTotals: vi.fn().mockReturnValue({
    subtotal: 1500,
    discountAmount: 0,
    taxableAmount: 1500,
    cgstAmount: 135,
    sgstAmount: 135,
    taxComponents: [],
    taxAmount: 270,
    totalAmount: 1770,
  }),
  gstConfig: { cgstRate: 9, sgstRate: 9 },
}))

vi.mock('@/lib/prisma', () => ({
  prisma: {
    invoice: {
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    invoiceItem: {
      deleteMany: vi.fn(),
      createMany: vi.fn(),
    },
    patient: {
      findUnique: vi.fn(),
    },
    hospital: {
      findUnique: vi.fn(),
    },
  },
}))

vi.mock('@/lib/api-helpers', () => ({
  requireAuthAndRole: vi.fn(),
}))

import { prisma } from '@/lib/prisma'
import { requireAuthAndRole } from '@/lib/api-helpers'
import { POST } from '@/app/api/invoices/route'
import { PUT } from '@/app/api/invoices/[id]/route'
import { resolveTreatmentDescription, validateInvoiceItems } from '@/lib/invoice-validation'

describe('invoice-validation utilities', () => {
  it('resolves description using procedure name and code when treatment.description is missing', () => {
    expect(
      resolveTreatmentDescription({
        treatmentNo: 'TRT001',
        description: '',
        procedure: { name: 'Root Canal', code: 'RCT01' },
      })
    ).toBe('Root Canal (RCT01)')
  })

  it('prefers explicit procedure name over generic "Treatment" placeholder', () => {
    expect(
      resolveTreatmentDescription({
        treatmentNo: 'TRT002',
        description: 'Treatment',
        procedure: { name: 'Scaling & Polishing', code: '' },
      })
    ).toBe('Scaling & Polishing')
  })

  it('falls back to treatmentNo when procedure details are absent', () => {
    expect(
      resolveTreatmentDescription({
        treatmentNo: 'TRT009',
        description: null,
        procedure: null,
      })
    ).toBe('Treatment (TRT009)')
  })

  it('rejects empty, undefined, and whitespace-only descriptions with consistent field errors', () => {
    const result = validateInvoiceItems([
      { id: 'row-1', description: '   ', quantity: 1, unitPrice: 500 },
      { id: 'row-2', description: undefined, quantity: 2, unitPrice: 250 },
      { id: 'row-3', description: '  Filling  ', quantity: 1, unitPrice: 1000 },
    ])

    expect(result.valid).toBe(false)
    expect(result.errors).toEqual([
      expect.objectContaining({
        index: 0,
        id: 'row-1',
        field: 'description',
        code: 'errDescription',
        message: 'All items must have a description',
      }),
      expect.objectContaining({
        index: 1,
        id: 'row-2',
        field: 'description',
        code: 'errDescription',
        message: 'All items must have a description',
      }),
    ])
    expect(result.itemErrorsById).toEqual({
      'row-1': { description: 'errDescription' },
      'row-2': { description: 'errDescription' },
    })
  })

  it('normalizes trimmed descriptions and numeric fields for valid items', () => {
    const result = validateInvoiceItems([
      {
        id: 'row-1',
        treatmentId: 't1',
        description: '  Consultation  ',
        quantity: '2',
        unitPrice: '500',
      },
    ])

    expect(result.valid).toBe(true)
    expect(result.items).toEqual([
      {
        treatmentId: 't1',
        description: 'Consultation',
        quantity: 2,
        unitPrice: 500,
        taxable: true,
      },
    ])
  })
})

describe('Invoice API description validation (POST & PUT)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(requireAuthAndRole).mockResolvedValue({
      error: null,
      hospitalId: 'h1',
      user: { id: 'u1', role: 'ADMIN' },
      session: { user: { id: 'u1', role: 'ADMIN', hospitalId: 'h1' } },
    } as any)
    vi.mocked(prisma.patient.findUnique).mockResolvedValue({ id: 'p1', hospitalId: 'h1' } as any)
    vi.mocked(prisma.hospital.findUnique).mockResolvedValue({ country: 'IN', state: 'GJ' } as any)
  })

  it('POST /api/invoices rejects whitespace-only description and does not write to database', async () => {
    const req = new NextRequest('http://localhost/api/invoices', {
      method: 'POST',
      body: JSON.stringify({
        patientId: 'p1',
        items: [{ description: '   ', quantity: 1, unitPrice: 500 }],
      }),
    })

    const res = await POST(req)
    const body = await res.json()

    expect(res.status).toBe(400)
    expect(body.error).toContain('All items must have a description')
    expect(prisma.invoice.create).not.toHaveBeenCalled()
  })

  it('POST /api/invoices trims item descriptions before persisting', async () => {
    vi.mocked(prisma.invoice.create).mockResolvedValue({ id: 'inv-1' } as any)

    const req = new NextRequest('http://localhost/api/invoices', {
      method: 'POST',
      body: JSON.stringify({
        patientId: 'p1',
        items: [
          { treatmentId: 't1', description: '  Root Canal (RCT)  ', quantity: 1, unitPrice: 1500 },
        ],
      }),
    })

    const res = await POST(req)
    expect(res.status).toBe(201)
    expect(prisma.invoice.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          items: {
            create: [
              expect.objectContaining({
                treatmentId: 't1',
                description: 'Root Canal (RCT)',
                quantity: 1,
                unitPrice: 1500,
              }),
            ],
          },
        }),
      })
    )
  })

  it('PUT /api/invoices/[id] rejects empty description before deleting existing invoice items', async () => {
    vi.mocked(prisma.invoice.findUnique).mockResolvedValue({
      id: 'inv-1',
      hospitalId: 'h1',
      status: 'DRAFT',
      cgstRate: 9,
      sgstRate: 9,
      discountType: 'FIXED',
      discountValue: 0,
      paidAmount: 0,
      payments: [],
      patient: { state: 'GJ' },
    } as any)

    const req = new NextRequest('http://localhost/api/invoices/inv-1', {
      method: 'PUT',
      body: JSON.stringify({
        items: [{ description: '', quantity: 1, unitPrice: 500 }],
      }),
    })

    const res = await PUT(req, { params: Promise.resolve({ id: 'inv-1' }) })
    const body = await res.json()

    expect(res.status).toBe(400)
    expect(body.error).toContain('All items must have a description')
    expect(prisma.invoiceItem.deleteMany).not.toHaveBeenCalled()
    expect(prisma.invoiceItem.createMany).not.toHaveBeenCalled()
  })
})
