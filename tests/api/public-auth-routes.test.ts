// @ts-nocheck
import { describe, it, expect, vi, beforeEach } from 'vitest'

// ── Mocks ────────────────────────────────────────────────────────────────────

vi.mock('@/lib/prisma', () => import('../__mocks__/prisma'))

vi.mock('bcryptjs', () => ({
  default: {
    hash: vi.fn().mockResolvedValue('$2a$10$hashedpassword'),
  },
}))

vi.mock('@/lib/api-helpers', () => ({
  generateUniqueSlug: vi.fn().mockResolvedValue('test-dental-clinic'),
  generateToken: vi.fn().mockReturnValue('mock-verification-token-abc123'),
  PLAN_LIMITS: {
    FREE: { patientLimit: 100, staffLimit: 5, storageLimitMb: 500 },
    PROFESSIONAL: { patientLimit: 1000, staffLimit: 25, storageLimitMb: 5000 },
    SELF_HOSTED: { patientLimit: -1, staffLimit: -1, storageLimitMb: -1 },
  },
}))

vi.mock('@/lib/email-helpers', () => ({
  sendVerificationEmail: vi.fn().mockResolvedValue(true),
}))

// ── Imports (after mocks) ────────────────────────────────────────────────────

import { POST as signupPOST } from '@/app/api/public/signup/route'
import { POST as verifyPOST, GET as verifyGET } from '@/app/api/public/verify-email/route'
import { POST as resendPOST } from '@/app/api/public/verify-email/resend/route'
import { prisma } from '@/lib/prisma'
import { sendVerificationEmail } from '@/lib/email-helpers'

// ── Helpers ──────────────────────────────────────────────────────────────────

function makeReq(path: string, method = 'POST', body?: any): Request {
  const url = `http://localhost${path}`
  const init: any = { method }
  if (body) {
    init.body = JSON.stringify(body)
    init.headers = { 'Content-Type': 'application/json' }
  }
  return new Request(url, init)
}

const validSignup = {
  hospitalName: 'Test Dental Clinic',
  adminName: 'John Doe',
  email: 'admin@testdental.com',
  phone: '9876543210',
  password: 'secureP@ss123',
}

// ═════════════════════════════════════════════════════════════════════════════
// 1. POST /api/public/signup
// ═════════════════════════════════════════════════════════════════════════════

describe('POST /api/public/signup', () => {
  beforeEach(() => vi.clearAllMocks())

  it('returns 400 for validation errors', async () => {
    const res = await signupPOST(
      makeReq('/api/public/signup', 'POST', {
        hospitalName: 'A', // too short
        adminName: '',
        email: 'invalid',
        phone: '123',
        password: 'short',
      })
    )
    const body = await res.json()

    expect(res.status).toBe(400)
    expect(body.error).toBe('Validation failed')
    expect(body.details).toBeDefined()
  })

  it('returns 400 for missing fields', async () => {
    const res = await signupPOST(
      makeReq('/api/public/signup', 'POST', {
        hospitalName: 'Test',
      })
    )
    expect(res.status).toBe(400)
  })

  it('returns 409 when email already exists', async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue({
      id: 'u1',
      email: 'admin@testdental.com',
    } as any)

    const res = await signupPOST(makeReq('/api/public/signup', 'POST', validSignup))
    const body = await res.json()

    expect(res.status).toBe(409)
    expect(body.error).toContain('already exists')
  })

  it('creates hospital and user immediately without email verification when disabled (default)', async () => {
    vi.stubEnv('EMAIL_VERIFICATION_REQUIRED', 'false')
    vi.mocked(prisma.user.findUnique).mockResolvedValue(null)

    const mockTx = {
      hospital: {
        create: vi.fn().mockResolvedValue({ id: 'h1', slug: 'test-dental-clinic' }),
      },
      user: {
        create: vi.fn().mockResolvedValue({ id: 'u1', email: 'admin@testdental.com' }),
      },
      baAccount: {
        updateMany: vi.fn().mockResolvedValue({ count: 0 }),
        create: vi.fn().mockResolvedValue({}),
      },
    }
    vi.mocked(prisma.$transaction).mockImplementation(async (fn) => fn(mockTx as any))

    const res = await signupPOST(makeReq('/api/public/signup', 'POST', validSignup))
    const body = await res.json()

    expect(res.status).toBe(200)
    expect(body.success).toBe(true)
    expect(body.verificationRequired).toBe(false)
    expect(body.hospitalId).toBe('h1')
    expect(body.emailSent).toBe(false)
    expect(body.message).not.toContain('SMTP')

    expect(sendVerificationEmail).not.toHaveBeenCalled()
    expect(mockTx.hospital.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          emailVerificationToken: null,
          emailVerificationExpiry: null,
        }),
      })
    )
    expect(mockTx.user.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          email: 'admin@testdental.com',
          role: 'ADMIN',
          isHospitalAdmin: true,
          emailVerified: expect.any(Date),
          emailVerifiedBa: true,
        }),
      })
    )
    vi.unstubAllEnvs()
  })

  it('creates hospital, user, and staff in transaction and sends email when EMAIL_VERIFICATION_REQUIRED=true', async () => {
    vi.stubEnv('EMAIL_VERIFICATION_REQUIRED', 'true')
    vi.mocked(prisma.user.findUnique).mockResolvedValue(null)
    vi.mocked(sendVerificationEmail).mockResolvedValue(true)

    const mockTx = {
      hospital: {
        create: vi.fn().mockResolvedValue({ id: 'h1', slug: 'test-dental-clinic' }),
      },
      user: {
        create: vi.fn().mockResolvedValue({ id: 'u1', email: 'admin@testdental.com' }),
      },
      baAccount: {
        updateMany: vi.fn().mockResolvedValue({ count: 0 }),
        create: vi.fn().mockResolvedValue({}),
      },
    }
    vi.mocked(prisma.$transaction).mockImplementation(async (fn) => fn(mockTx as any))

    const res = await signupPOST(makeReq('/api/public/signup', 'POST', validSignup))
    const body = await res.json()

    expect(res.status).toBe(200)
    expect(body.success).toBe(true)
    expect(body.verificationRequired).toBe(true)
    expect(body.hospitalId).toBe('h1')
    expect(body.emailSent).toBe(true)

    // The verification email is logged against the new clinic.
    expect(sendVerificationEmail).toHaveBeenCalledWith(
      expect.objectContaining({ hospitalId: 'h1' })
    )

    // Self-hosted clinics are created unlimited (no 3-staff / 100-patient cap)
    expect(mockTx.hospital.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          name: 'Test Dental Clinic',
          plan: 'SELF_HOSTED',
          patientLimit: -1,
          staffLimit: -1,
          storageLimitMb: -1,
          isActive: true,
        }),
      })
    )

    // Verify user created with ADMIN role and staff record
    expect(mockTx.user.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          email: 'admin@testdental.com',
          role: 'ADMIN',
          isHospitalAdmin: true,
          staff: {
            create: expect.objectContaining({
              employeeId: 'EMP001',
              firstName: 'John',
            }),
          },
        }),
      })
    )

    // Better Auth web sign-in reads the credential BaAccount, so the new admin
    // gets one with the same hash as User.password, in the same transaction.
    expect(mockTx.baAccount.create).toHaveBeenCalledWith({
      data: {
        id: 'bacred_u1',
        accountId: 'u1',
        providerId: 'credential',
        userId: 'u1',
        password: '$2a$10$hashedpassword',
      },
    })
    vi.unstubAllEnvs()
  })

  it('normalizes mixed-case signup email to lowercase for PostgreSQL + Better Auth login compatibility', async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue(null)

    const mockTx = {
      hospital: {
        create: vi.fn().mockResolvedValue({ id: 'h1', slug: 'test-dental-clinic' }),
      },
      user: {
        create: vi.fn().mockResolvedValue({ id: 'u1', email: 'mehta@example.com' }),
      },
      baAccount: {
        updateMany: vi.fn().mockResolvedValue({ count: 0 }),
        create: vi.fn().mockResolvedValue({}),
      },
    }
    vi.mocked(prisma.$transaction).mockImplementation(async (fn) => fn(mockTx as any))

    const res = await signupPOST(
      makeReq('/api/public/signup', 'POST', {
        ...validSignup,
        email: 'Mehta@Example.COM',
      })
    )

    expect(res.status).toBe(200)
    expect(prisma.user.findUnique).toHaveBeenCalledWith({
      where: { email: 'mehta@example.com' },
    })
    expect(mockTx.user.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          email: 'mehta@example.com',
        }),
      })
    )
  })

  it('handles email sending failure gracefully when EMAIL_VERIFICATION_REQUIRED=true', async () => {
    vi.stubEnv('EMAIL_VERIFICATION_REQUIRED', 'true')
    vi.mocked(prisma.user.findUnique).mockResolvedValue(null)
    vi.mocked(sendVerificationEmail).mockResolvedValue(false)

    const mockTx = {
      hospital: { create: vi.fn().mockResolvedValue({ id: 'h1' }) },
      user: { create: vi.fn().mockResolvedValue({ id: 'u1' }) },
      baAccount: {
        updateMany: vi.fn().mockResolvedValue({ count: 0 }),
        create: vi.fn().mockResolvedValue({}),
      },
    }
    vi.mocked(prisma.$transaction).mockImplementation(async (fn) => fn(mockTx as any))

    const res = await signupPOST(makeReq('/api/public/signup', 'POST', validSignup))
    const body = await res.json()

    expect(res.status).toBe(200)
    expect(body.success).toBe(true)
    expect(body.verificationRequired).toBe(true)
    expect(body.emailSent).toBe(false)
    vi.unstubAllEnvs()
  })

  it('returns 500 on unexpected error', async () => {
    vi.mocked(prisma.user.findUnique).mockRejectedValue(new Error('DB down'))

    const res = await signupPOST(makeReq('/api/public/signup', 'POST', validSignup))
    const body = await res.json()

    expect(res.status).toBe(500)
    expect(body.error).toContain('error occurred during signup')
  })
})

// ═════════════════════════════════════════════════════════════════════════════
// 2. POST /api/public/verify-email
// ═════════════════════════════════════════════════════════════════════════════

describe('POST /api/public/verify-email', () => {
  beforeEach(() => vi.clearAllMocks())

  it('returns 400 for missing token', async () => {
    const res = await verifyPOST(makeReq('/api/public/verify-email', 'POST', {}))
    const body = await res.json()

    expect(res.status).toBe(400)
    expect(body.error).toBe('Invalid token')
  })

  it('returns 400 for invalid/expired token', async () => {
    vi.mocked(prisma.hospital.findFirst).mockResolvedValue(null)

    const res = await verifyPOST(
      makeReq('/api/public/verify-email', 'POST', {
        token: 'expired-token-xyz',
      })
    )
    const body = await res.json()

    expect(res.status).toBe(400)
    expect(body.error).toContain('Invalid or expired')
  })

  it('verifies email and clears token', async () => {
    vi.mocked(prisma.hospital.findFirst).mockResolvedValue({
      id: 'h1',
      slug: 'test-dental',
      emailVerificationToken: 'valid-token',
    } as any)
    vi.mocked(prisma.hospital.update).mockResolvedValue({} as any)

    const res = await verifyPOST(
      makeReq('/api/public/verify-email', 'POST', {
        token: 'valid-token',
      })
    )
    const body = await res.json()

    expect(res.status).toBe(200)
    expect(body.success).toBe(true)
    expect(body.hospitalSlug).toBe('test-dental')
    expect(prisma.hospital.update).toHaveBeenCalledWith({
      where: { id: 'h1' },
      data: {
        emailVerificationToken: null,
        emailVerificationExpiry: null,
      },
    })
  })
})

// ═════════════════════════════════════════════════════════════════════════════
// 3. GET /api/public/verify-email
// ═════════════════════════════════════════════════════════════════════════════

describe('GET /api/public/verify-email', () => {
  beforeEach(() => vi.clearAllMocks())

  it('returns 400 when token is missing', async () => {
    const res = await verifyGET(new Request('http://localhost/api/public/verify-email'))
    const body = await res.json()

    expect(res.status).toBe(400)
    expect(body.error).toBe('Token is required')
  })

  it('returns valid=false for invalid token', async () => {
    vi.mocked(prisma.hospital.findFirst).mockResolvedValue(null)

    const res = await verifyGET(new Request('http://localhost/api/public/verify-email?token=bad'))
    const body = await res.json()

    expect(res.status).toBe(400)
    expect(body.valid).toBe(false)
  })

  it('returns hospital info for valid token', async () => {
    vi.mocked(prisma.hospital.findFirst).mockResolvedValue({
      id: 'h1',
      name: 'Test Dental',
      email: 'admin@test.com',
    } as any)

    const res = await verifyGET(
      new Request('http://localhost/api/public/verify-email?token=valid-token')
    )
    const body = await res.json()

    expect(res.status).toBe(200)
    expect(body.valid).toBe(true)
    expect(body.hospitalName).toBe('Test Dental')
    expect(body.email).toBe('admin@test.com')
  })
})

// ═════════════════════════════════════════════════════════════════════════════
// 4. POST /api/public/verify-email/resend
// ═════════════════════════════════════════════════════════════════════════════

describe('POST /api/public/verify-email/resend', () => {
  beforeEach(() => vi.clearAllMocks())

  it('returns 400 for invalid email', async () => {
    const res = await resendPOST(
      makeReq('/api/public/verify-email/resend', 'POST', { email: 'not-an-email' })
    )
    expect(res.status).toBe(400)
  })

  it('returns disabled message without sending email when EMAIL_VERIFICATION_REQUIRED is false', async () => {
    vi.stubEnv('EMAIL_VERIFICATION_REQUIRED', 'false')
    const res = await resendPOST(
      makeReq('/api/public/verify-email/resend', 'POST', { email: 'Mehta@Example.COM' })
    )
    const body = await res.json()

    expect(res.status).toBe(200)
    expect(body.success).toBe(true)
    expect(body.verificationRequired).toBe(false)
    expect(sendVerificationEmail).not.toHaveBeenCalled()
    vi.unstubAllEnvs()
  })

  it('generates fresh token and sends verification email for unverified hospital when EMAIL_VERIFICATION_REQUIRED=true', async () => {
    vi.stubEnv('EMAIL_VERIFICATION_REQUIRED', 'true')
    vi.mocked(prisma.hospital.findFirst).mockResolvedValue({
      id: 'h1',
      name: 'Test Dental',
      email: 'mehta@example.com',
      emailVerificationToken: 'old-token',
    } as any)
    vi.mocked(prisma.hospital.update).mockResolvedValue({} as any)
    vi.mocked(prisma.user.findFirst).mockResolvedValue({ name: 'Dr. Mehta' } as any)
    vi.mocked(sendVerificationEmail).mockResolvedValue(true)

    const res = await resendPOST(
      makeReq('/api/public/verify-email/resend', 'POST', { email: 'Mehta@Example.COM' })
    )
    const body = await res.json()

    expect(res.status).toBe(200)
    expect(body.success).toBe(true)
    expect(body.emailSent).toBe(true)
    expect(prisma.hospital.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'h1' },
        data: expect.objectContaining({
          emailVerificationToken: 'mock-verification-token-abc123',
        }),
      })
    )
    expect(sendVerificationEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        hospitalId: 'h1',
        to: 'mehta@example.com',
        token: 'mock-verification-token-abc123',
      })
    )
    vi.unstubAllEnvs()
  })
})
