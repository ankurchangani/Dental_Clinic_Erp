// @ts-nocheck
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest, NextResponse } from 'next/server'

vi.mock('@/lib/prisma', () => import('../__mocks__/prisma'))

vi.mock('@/lib/api-helpers', () => ({
  requireAuthAndRole: vi.fn(),
  generateToken: vi.fn(() => 'tok'),
}))

vi.mock('@/lib/services/email.service', () => ({
  emailService: {
    sendEmail: vi.fn(),
    sendWithTemplate: vi.fn(),
    getEmailHistory: vi.fn(),
  },
}))

vi.mock('@/lib/services/google-calendar', () => ({
  getAuthUrl: vi.fn(
    (state: string) => `https://accounts.google.com/o/oauth2/v2/auth?state=${state}`
  ),
  exchangeCodeForTokens: vi.fn(async () => ({
    access_token: 'at',
    refresh_token: 'rt',
    expires_in: 3600,
  })),
  listCalendars: vi.fn(async () => [{ id: 'primary', primary: true }]),
}))

vi.mock('@/lib/services/outlook-calendar', () => ({
  getAuthUrl: vi.fn(
    (state: string) => `https://login.microsoftonline.com/common/oauth2/v2/authorize?state=${state}`
  ),
  exchangeCodeForTokens: vi.fn(async () => ({
    access_token: 'at',
    refresh_token: 'rt',
    expires_in: 3600,
  })),
  listCalendars: vi.fn(async () => [{ id: 'cal-1', isDefaultCalendar: true }]),
}))

vi.mock('@/lib/ai/openrouter', () => ({
  complete: vi.fn(),
  extractJSON: vi.fn((s: string) => s),
}))

import { requireAuthAndRole } from '@/lib/api-helpers'
import { prisma } from '@/lib/prisma'
import { emailService } from '@/lib/services/email.service'
import { complete } from '@/lib/ai/openrouter'
import { POST as emailPOST } from '@/app/api/communications/email/route'
import { GET as googleAuthGET } from '@/app/api/integrations/google-calendar/auth/route'
import { GET as googleCallbackGET } from '@/app/api/integrations/google-calendar/callback/route'
import { GET as outlookAuthGET } from '@/app/api/integrations/outlook-calendar/auth/route'
import { GET as outlookCallbackGET } from '@/app/api/integrations/outlook-calendar/callback/route'
import { POST as inventoryTxPOST } from '@/app/api/inventory/transactions/route'
import { POST as paymentPlanPOST } from '@/app/api/payment-plans/route'
import { POST as paymentPlanPayPOST } from '@/app/api/payment-plans/[id]/pay/route'
import { POST as aiCommandPOST } from '@/app/api/ai/command/route'
import { POST as aiClinicalPOST } from '@/app/api/ai/clinical/route'
import { canRoleExecuteIntent, executeIntent } from '@/lib/ai/command-executors'

function mockAuth(role = 'ADMIN', userId = 'u1', hospitalId = 'h1') {
  vi.mocked(requireAuthAndRole).mockResolvedValue({
    error: null,
    user: { id: userId, name: 'Test User', role },
    hospitalId,
    session: { user: { id: userId, name: 'Test User', role, hospitalId } },
  } as any)
}

function makeReq(path: string, method = 'GET', body?: any, headers: Record<string, string> = {}) {
  const init: any = { method }
  const h = { ...headers }
  if (body !== undefined) {
    init.body = JSON.stringify(body)
    h['Content-Type'] = 'application/json'
  }
  if (Object.keys(h).length > 0) init.headers = h
  return new NextRequest(`http://localhost${path}`, init)
}

beforeEach(() => {
  vi.clearAllMocks()
  process.env.GOOGLE_CALENDAR_CLIENT_ID = 'google-client-id'
  process.env.OUTLOOK_CALENDAR_CLIENT_ID = 'outlook-client-id'
  ;(prisma as any).calendarIntegration = { upsert: vi.fn() }
})

describe('P0-1: Email attachment path restriction', () => {
  it('rejects client-supplied filesystem path in attachments with 400', async () => {
    mockAuth('ADMIN')
    const res = await emailPOST(
      makeReq('/api/communications/email', 'POST', {
        to: 'patient@example.com',
        subject: 'Invoice',
        body: 'Attached',
        attachments: [{ filename: 'secret.env', path: '/etc/passwd' }],
      })
    )
    expect(res.status).toBe(400)
    expect(emailService.sendEmail).not.toHaveBeenCalled()
  })

  it('rejects filesystem path on template emails as well', async () => {
    mockAuth('ADMIN')
    const res = await emailPOST(
      makeReq('/api/communications/email', 'POST', {
        to: 'patient@example.com',
        templateId: 'tpl-1',
        variables: { patientName: 'John' },
        attachments: [{ filename: 'db.env', path: './.env', content: 'abc' }],
      })
    )
    expect(res.status).toBe(400)
    expect(emailService.sendWithTemplate).not.toHaveBeenCalled()
  })
})

describe('P0-2: OAuth state CSRF & session verification', () => {
  it('Google OAuth rejects unsigned/forged state without upserting tokens', async () => {
    mockAuth('ADMIN', 'attacker', 'h-attacker')
    const forgedState = Buffer.from(
      JSON.stringify({ userId: 'victim', hospitalId: 'h-victim' })
    ).toString('base64url')

    const res = await googleCallbackGET(
      makeReq(`/api/integrations/google-calendar/callback?code=abc&state=${forgedState}`)
    )
    expect(res.status).toBe(307)
    expect(res.headers.get('location')).toContain('error=invalid_state')
    expect(prisma.calendarIntegration.upsert).not.toHaveBeenCalled()
  })

  it('Google OAuth succeeds only with signed state + matching cookie nonce + matching session', async () => {
    mockAuth('ADMIN', 'u1', 'h1')
    const authRes = await googleAuthGET(makeReq('/api/integrations/google-calendar/auth'))
    const { authUrl } = await authRes.json()
    const state = new URL(authUrl).searchParams.get('state')!
    const nonceCookie = authRes.cookies.get('oauth_nonce_google')?.value
    expect(nonceCookie).toBeTruthy()

    const cbReq = makeReq(
      `/api/integrations/google-calendar/callback?code=ok&state=${encodeURIComponent(state)}`,
      'GET',
      undefined,
      { Cookie: `oauth_nonce_google=${nonceCookie}` }
    )
    const cbRes = await googleCallbackGET(cbReq)
    expect(cbRes.headers.get('location')).toContain('success=connected')
    expect(prisma.calendarIntegration.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId_provider: { userId: 'u1', provider: 'GOOGLE' } },
      })
    )
  })

  it('Outlook OAuth rejects tampered cookie nonce or mismatched session user', async () => {
    mockAuth('ADMIN', 'u1', 'h1')
    const authRes = await outlookAuthGET(makeReq('/api/integrations/outlook-calendar/auth'))
    const { authUrl } = await authRes.json()
    const state = new URL(authUrl).searchParams.get('state')!

    // Another user replays state with missing/wrong cookie
    mockAuth('ADMIN', 'other-user', 'h2')
    const cbReq = makeReq(
      `/api/integrations/outlook-calendar/callback?code=ok&state=${encodeURIComponent(state)}`,
      'GET',
      undefined,
      { Cookie: 'oauth_nonce_outlook=wrong' }
    )
    const cbRes = await outlookCallbackGET(cbReq)
    expect(cbRes.headers.get('location')).toContain('error=invalid_state')
    expect(prisma.calendarIntegration.upsert).not.toHaveBeenCalled()
  })
})

describe('P0-3: Inventory batch & supplier cross-clinic IDOR prevention', () => {
  it('returns 404 when batchId does not belong to hospital/item', async () => {
    mockAuth('ADMIN', 'u1', 'h1')
    vi.mocked(prisma.$transaction).mockImplementation(async (fn: any) => fn(prisma))
    vi.mocked(prisma.inventoryItem.findFirst).mockResolvedValue({
      id: 'item1',
      currentStock: 10,
      minimumStock: 2,
      purchasePrice: 50,
    } as any)
    vi.mocked(prisma.inventoryBatch.findFirst).mockResolvedValue(null)

    const res = await inventoryTxPOST(
      makeReq('/api/inventory/transactions', 'POST', {
        itemId: 'item1',
        batchId: 'other-hospital-batch',
        type: 'CONSUMPTION',
        quantity: 2,
        transactionDate: '2026-12-30',
      })
    )
    expect(res.status).toBe(404)
    expect(prisma.inventoryBatch.updateMany).not.toHaveBeenCalled()
  })

  it('returns 404 when supplierId belongs to another hospital', async () => {
    mockAuth('ADMIN', 'u1', 'h1')
    vi.mocked(prisma.$transaction).mockImplementation(async (fn: any) => fn(prisma))
    vi.mocked(prisma.inventoryItem.findFirst).mockResolvedValue({
      id: 'item1',
      currentStock: 10,
      minimumStock: 2,
      purchasePrice: 50,
    } as any)
    vi.mocked(prisma.supplier.findFirst).mockResolvedValue(null)

    const res = await inventoryTxPOST(
      makeReq('/api/inventory/transactions', 'POST', {
        itemId: 'item1',
        supplierId: 'other-hospital-sup',
        type: 'ADJUSTMENT_IN',
        quantity: 5,
        transactionDate: '2026-12-30',
      })
    )
    expect(res.status).toBe(404)
    expect(prisma.stockTransaction.create).not.toHaveBeenCalled()
  })
})

describe('P0-4: CORS header safety in next.config.js', () => {
  it('never pairs Access-Control-Allow-Origin: * with Access-Control-Allow-Credentials: true', async () => {
    const { execFileSync } = await import('child_process')
    const out = execFileSync(
      process.execPath,
      [
        '-e',
        'require("./next.config.js").headers().then((r) => process.stdout.write(JSON.stringify(r)))',
      ],
      { encoding: 'utf8' }
    )
    const headerRules = JSON.parse(out)
    const apiRule = headerRules.find((r: any) => r.source === '/api/:path*')
    const origin = apiRule.headers.find((h: any) => h.key === 'Access-Control-Allow-Origin')?.value
    const creds = apiRule.headers.find(
      (h: any) => h.key === 'Access-Control-Allow-Credentials'
    )?.value
    expect(origin).not.toBe('*')
    expect(creds).toBe('true')
  })
})

describe('P0-5: Payment Plan downPayment & interest invoice accounting', () => {
  it('creates Payment and reduces Invoice.balanceAmount when downPayment > 0', async () => {
    mockAuth('ADMIN', 'u1', 'h1')
    vi.mocked(prisma.invoice.findFirst).mockResolvedValue({
      id: 'inv1',
      patientId: 'p1',
      status: 'PENDING',
      totalAmount: 10000,
      paidAmount: 0,
      balanceAmount: 10000,
    } as any)
    vi.mocked(prisma.paymentPlan.findFirst).mockResolvedValue(null)
    vi.mocked(prisma.$transaction).mockImplementation(async (fn: any) => fn(prisma))
    vi.mocked(prisma.payment.findFirst).mockResolvedValue(null)
    vi.mocked(prisma.payment.create).mockResolvedValue({ id: 'pay-dp' } as any)
    vi.mocked(prisma.invoice.update).mockResolvedValue({} as any)
    vi.mocked(prisma.paymentPlan.create).mockResolvedValue({
      id: 'pp1',
      downPayment: 2000,
      schedules: [],
    } as any)

    const res = await paymentPlanPOST(
      makeReq('/api/payment-plans', 'POST', {
        invoiceId: 'inv1',
        installments: 2,
        downPayment: 2000,
        startDate: '2026-12-31',
      })
    )
    expect(res.status).toBe(201)
    expect(prisma.payment.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ amount: 2000, invoiceId: 'inv1', status: 'COMPLETED' }),
      })
    )
    expect(prisma.invoice.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'inv1' },
        data: expect.objectContaining({
          paidAmount: 2000,
          balanceAmount: 8000,
          status: 'PARTIALLY_PAID',
        }),
      })
    )
  })

  it('caps Invoice.paidAmount at totalAmount when paying final interest-bearing installment', async () => {
    mockAuth('ADMIN', 'u1', 'h1')
    vi.mocked(prisma.paymentPlan.findFirst).mockResolvedValue({
      id: 'pp1',
      status: 'ACTIVE',
      invoiceId: 'inv1',
      invoice: { id: 'inv1', paidAmount: 5000, totalAmount: 10000, status: 'PARTIALLY_PAID' },
    } as any)
    vi.mocked(prisma.paymentPlanSchedule.findFirst)
      .mockResolvedValueOnce({
        id: 'sch2',
        planId: 'pp1',
        status: 'PENDING',
        amount: 5500,
        installmentNo: 2,
      } as any)
      .mockResolvedValueOnce(null)
    vi.mocked(prisma.$transaction).mockImplementation(async (fn: any) => fn(prisma))
    vi.mocked(prisma.payment.findFirst).mockResolvedValue({ paymentNo: 'PAY00001' } as any)
    vi.mocked(prisma.payment.create).mockResolvedValue({ id: 'pay2', amount: 5500 } as any)
    vi.mocked(prisma.paymentPlanSchedule.update).mockResolvedValue({} as any)
    vi.mocked(prisma.paymentPlanSchedule.count).mockResolvedValue(0)
    vi.mocked(prisma.invoice.findUnique).mockResolvedValue({
      id: 'inv1',
      paidAmount: 5000,
      totalAmount: 10000,
      status: 'PARTIALLY_PAID',
    } as any)
    vi.mocked(prisma.invoice.update).mockResolvedValue({} as any)
    vi.mocked(prisma.paymentPlan.update).mockResolvedValue({} as any)

    const res = await paymentPlanPayPOST(
      makeReq('/api/payment-plans/pp1/pay', 'POST', { scheduleId: 'sch2' }),
      { params: Promise.resolve({ id: 'pp1' }) }
    )
    expect(res.status).toBe(200)
    expect(prisma.invoice.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ paidAmount: 10000, balanceAmount: 0, status: 'PAID' }),
      })
    )
  })
})

describe('P0-7: AI Command & Clinical RBAC enforcement', () => {
  it('blocks unauthorized role from executing billing/prescription intents', async () => {
    expect(canRoleExecuteIntent('LAB_TECH', 'create_invoice')).toBe(false)
    expect(canRoleExecuteIntent('RECEPTIONIST', 'create_prescription')).toBe(false)
    expect(canRoleExecuteIntent('DOCTOR', 'show_revenue')).toBe(false)
    expect(canRoleExecuteIntent('ADMIN', 'create_invoice')).toBe(true)

    const res = await executeIntent('create_invoice', { patient: 'John' }, 'h1', 'LAB_TECH')
    expect(res.forbidden).toBe(true)
    expect(prisma.invoice.create).not.toHaveBeenCalled()
  })

  it('/api/ai/command returns 403 when LAB_TECH requests create_invoice', async () => {
    mockAuth('LAB_TECH', 'u-lab', 'h1')
    vi.mocked(prisma.hospital.findUnique).mockResolvedValue({
      name: 'Clinic',
      plan: 'SELF_HOSTED',
    } as any)
    vi.mocked(complete).mockResolvedValue({
      content: JSON.stringify({ intent: 'create_invoice', params: { patient: 'John' } }),
    } as any)

    const res = await aiCommandPOST(
      makeReq('/api/ai/command', 'POST', { command: 'create invoice for John' })
    )
    expect(res.status).toBe(403)
  })

  it('/api/ai/clinical returns 403 for non-ADMIN on audit_analysis and non-clinical roles on drug_check', async () => {
    mockAuth('DOCTOR', 'u-doc', 'h1')
    const auditRes = await aiClinicalPOST(
      makeReq('/api/ai/clinical', 'POST', { type: 'audit_analysis' })
    )
    expect(auditRes.status).toBe(403)

    mockAuth('RECEPTIONIST', 'u-rec', 'h1')
    const drugRes = await aiClinicalPOST(
      makeReq('/api/ai/clinical', 'POST', { type: 'drug_check', medications: ['Ibuprofen'] })
    )
    expect(drugRes.status).toBe(403)
  })
})
