import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { NextRequest, NextResponse } from 'next/server'

const mocks = vi.hoisted(() => ({
  getAuthenticatedHospital: vi.fn(),
  authHandlerGET: vi.fn(async () => NextResponse.json({ ok: true }, { status: 200 })),
  authHandlerPOST: vi.fn(async () => NextResponse.json({ ok: true }, { status: 200 })),
  userFindUnique: vi.fn(),
  patientFindMany: vi.fn(),
  patientCount: vi.fn(),
  patientFindFirst: vi.fn(),
  hospitalFindUnique: vi.fn(),
  hospitalFindFirst: vi.fn(),
  bcryptCompare: vi.fn(),
}))

vi.mock('@/lib/prisma', () => {
  const prisma = {
    user: { findUnique: mocks.userFindUnique },
    patient: {
      findMany: mocks.patientFindMany,
      count: mocks.patientCount,
      findFirst: mocks.patientFindFirst,
    },
    hospital: {
      findUnique: mocks.hospitalFindUnique,
      findFirst: mocks.hospitalFindFirst,
    },
    staff: { findFirst: vi.fn().mockResolvedValue(null) },
    setting: { findMany: vi.fn().mockResolvedValue([]) },
  }
  return { prisma, default: prisma }
})

vi.mock('bcryptjs', () => ({
  default: {
    compare: mocks.bcryptCompare,
    hash: vi.fn(async (pw: string) => `$2b$10$${pw}`),
  },
}))

vi.mock('jose', () => ({
  jwtVerify: vi.fn(),
  SignJWT: class {
    setProtectedHeader() {
      return this
    }
    setIssuedAt() {
      return this
    }
    setExpirationTime() {
      return this
    }
    async sign() {
      return 'signed.mobile.jwt'
    }
  },
}))

vi.mock('better-auth/next-js', () => ({
  toNextJsHandler: () => ({
    GET: mocks.authHandlerGET,
    POST: mocks.authHandlerPOST,
  }),
  nextCookies: () => ({ id: 'next-cookies' }),
}))

vi.mock('@/lib/api-helpers', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api-helpers')>()
  return {
    ...actual,
    getAuthenticatedHospital: mocks.getAuthenticatedHospital,
    requireAuthAndRole: async (allowedRoles?: string[]) => {
      const { error, user, hospitalId } = await mocks.getAuthenticatedHospital()
      if (error || !user || !hospitalId) {
        return {
          error: error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
          user: null,
          hospitalId: null,
          session: null,
        }
      }
      if (allowedRoles && actual.requireRole(user.role, allowedRoles)) {
        return {
          error: NextResponse.json({ error: 'Forbidden' }, { status: 403 }),
          user: null,
          hospitalId: null,
          session: null,
        }
      }
      return { error: null, user, hospitalId, session: { user } }
    },
  }
})

vi.mock('@/lib/email-helpers', () => ({
  sendVerificationEmail: vi.fn().mockResolvedValue(true),
}))

vi.mock('@/lib/audit-log', () => ({
  recordSignIn: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('@/lib/ai/openrouter', () => ({
  complete: vi.fn().mockResolvedValue({ content: '{"action":"none","complexity":"simple"}' }),
  streamResponse: vi.fn(),
  extractJSON: vi.fn((s: string) => s),
}))

vi.mock('@/lib/ai/context-builder', () => ({
  buildContext: vi.fn().mockResolvedValue({
    hospital: { id: 'h1', name: 'Clinic A', plan: 'PROFESSIONAL' },
    user: { id: 'user-1', name: 'Dr. Test', role: 'DOCTOR' },
  }),
  serializeContext: vi.fn().mockReturnValue('Context'),
}))

import {
  POLICY_DEFINITIONS,
  protectRoute,
  resolveBetterAuthPolicy,
  _setArcjetClientForTesting,
  _resetArcjetForTesting,
  type ArcjetPolicy,
} from '@/lib/security/arcjet'
import { POST as authCatchAllPOST, GET as authCatchAllGET } from '@/app/api/auth/[...all]/route'
import { POST as mobileTokenPOST } from '@/app/api/auth/mobile-token/route'
import { POST as signupPOST } from '@/app/api/public/signup/route'
import { POST as resendPOST } from '@/app/api/public/verify-email/resend/route'
import { GET as patientsGET } from '@/app/api/patients/route'
import { GET as patientDetailGET } from '@/app/api/patients/[id]/route'
import { POST as invoicesPOST } from '@/app/api/invoices/route'
import { POST as aiChatPOST } from '@/app/api/ai/chat/route'

function makeAllowDecision() {
  return {
    id: 'lreq_allow',
    conclusion: 'ALLOW',
    ttl: 0,
    isAllowed: () => true,
    isDenied: () => false,
    isChallenged: () => false,
    isErrored: () => false,
    reason: {
      type: 'RATE_LIMIT',
      isRateLimit: () => false,
      isBot: () => false,
      isShield: () => false,
      isEmail: () => false,
      isError: () => false,
    },
    results: [],
  }
}

function makeRateLimitDenyDecision(resetInSeconds = 45) {
  const resetTime = new Date(Date.now() + resetInSeconds * 1000)
  return {
    id: 'req_rl_deny',
    conclusion: 'DENY',
    ttl: resetInSeconds,
    isAllowed: () => false,
    isDenied: () => true,
    isChallenged: () => false,
    isErrored: () => false,
    reason: {
      type: 'RATE_LIMIT',
      resetTime,
      isRateLimit: () => true,
      isBot: () => false,
      isShield: () => false,
      isEmail: () => false,
      isError: () => false,
    },
    results: [],
  }
}

function makeShieldDenyDecision() {
  return {
    id: 'req_shield_deny',
    conclusion: 'DENY',
    ttl: 0,
    isAllowed: () => false,
    isDenied: () => true,
    isChallenged: () => false,
    isErrored: () => false,
    reason: {
      type: 'SHIELD',
      isRateLimit: () => false,
      isBot: () => false,
      isShield: () => true,
      isEmail: () => false,
      isError: () => false,
    },
    results: [],
  }
}

function makeErrorDecision(message = 'Decide API unreachable') {
  return {
    id: 'lreq_error',
    conclusion: 'ERROR',
    ttl: 0,
    isAllowed: () => true,
    isDenied: () => false,
    isChallenged: () => false,
    isErrored: () => true,
    reason: {
      type: 'ERROR',
      message,
      isRateLimit: () => false,
      isBot: () => false,
      isShield: () => false,
      isEmail: () => false,
      isError: () => true,
    },
    results: [],
  }
}

describe('Arcjet Security Integration', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    _resetArcjetForTesting()
  })

  afterEach(() => {
    _resetArcjetForTesting()
  })

  describe('Policy thresholds and route classification', () => {
    it('defines required rate limits for auth and ERP modules', () => {
      expect(POLICY_DEFINITIONS.authLogin).toEqual({ keyType: 'ip', limit: 5, window: '1m' })
      expect(POLICY_DEFINITIONS.authSignup).toEqual({ keyType: 'ip', limit: 3, window: '10m' })
      expect(POLICY_DEFINITIONS.authPasswordReset).toEqual({
        keyType: 'ip',
        limit: 3,
        window: '15m',
      })
      expect(POLICY_DEFINITIONS.authEmailVerify).toEqual({ keyType: 'ip', limit: 5, window: '10m' })
      expect(POLICY_DEFINITIONS.patients).toEqual({ keyType: 'userId', limit: 60, window: '1m' })
      expect(POLICY_DEFINITIONS.appointments).toEqual({
        keyType: 'userId',
        limit: 40,
        window: '1m',
      })
      expect(POLICY_DEFINITIONS.billing).toEqual({ keyType: 'userId', limit: 30, window: '1m' })
      expect(POLICY_DEFINITIONS.ai).toEqual({ keyType: 'userId', limit: 10, window: '1m' })
    })

    it('maps Better Auth endpoints to login, password reset, and general policies', () => {
      expect(
        resolveBetterAuthPolicy(
          new Request('http://localhost:3000/api/auth/sign-in/email', { method: 'POST' })
        )
      ).toBe('authLogin')
      expect(
        resolveBetterAuthPolicy(
          new Request('http://localhost:3000/api/auth/request-password-reset', { method: 'POST' })
        )
      ).toBe('authPasswordReset')
      expect(
        resolveBetterAuthPolicy(
          new Request('http://localhost:3000/api/auth/reset-password', { method: 'POST' })
        )
      ).toBe('authPasswordReset')
      expect(
        resolveBetterAuthPolicy(
          new Request('http://localhost:3000/api/auth/get-session', { method: 'GET' })
        )
      ).toBe('authGeneral')
    })
  })

  describe('Authentication & Public Endpoints', () => {
    it('allows normal login and blocks repeated brute-force login with 429', async () => {
      let attempts = 0
      const capturedPolicies: ArcjetPolicy[] = []
      const protectSpy = vi.fn(async () => {
        attempts++
        return attempts <= 5 ? makeAllowDecision() : makeRateLimitDenyDecision(60)
      })
      _setArcjetClientForTesting((policy) => {
        capturedPolicies.push(policy)
        return { protect: protectSpy } as any
      })

      for (let i = 0; i < 5; i++) {
        const res = await authCatchAllPOST(
          new Request('http://localhost:3000/api/auth/sign-in/email', {
            method: 'POST',
            body: JSON.stringify({ email: 'doctor@clinic.test', password: 'Password1!' }),
          })
        )
        expect(res.status).toBe(200)
      }

      const blocked = await authCatchAllPOST(
        new Request('http://localhost:3000/api/auth/sign-in/email', {
          method: 'POST',
          body: JSON.stringify({ email: 'doctor@clinic.test', password: 'Password1!' }),
        })
      )
      expect(blocked.status).toBe(429)
      expect(blocked.headers.get('Retry-After')).toBeTruthy()
      expect(capturedPolicies.every((p) => p === 'authLogin')).toBe(true)
      expect(mocks.authHandlerPOST).toHaveBeenCalledTimes(5)
    })

    it('protects mobile-token login by IP without passing email or password to Arcjet', async () => {
      const protectSpy = vi.fn().mockResolvedValue(makeAllowDecision())
      _setArcjetClientForTesting(() => ({ protect: protectSpy }) as any)

      mocks.userFindUnique.mockResolvedValue({
        id: 'u1',
        email: 'doc@clinic.test',
        password: 'hashed-password',
        name: 'Dr. Doc',
        role: 'DOCTOR',
        hospitalId: 'h1',
        isActive: true,
        mustChangePassword: false,
        hospital: { id: 'h1', name: 'Clinic A', slug: 'clinic-a', isActive: true },
        staff: { id: 's1' },
      })
      mocks.bcryptCompare.mockResolvedValue(true)

      const res = await mobileTokenPOST(
        new NextRequest('http://localhost:3000/api/auth/mobile-token', {
          method: 'POST',
          body: JSON.stringify({ email: 'doc@clinic.test', password: 'Password1!' }),
        })
      )

      expect(res.status).toBe(200)
      const data = await res.json()
      expect(data.token).toBeTruthy()
      // IP-based auth limiter must receive only request (no email/PHI props object)
      expect(protectSpy).toHaveBeenCalledTimes(1)
      expect(protectSpy.mock.calls[0]).toHaveLength(1)
    })

    it('blocks excessive signup requests with 429', async () => {
      let count = 0
      _setArcjetClientForTesting((policy) => {
        expect(policy).toBe('authSignup')
        return {
          protect: vi.fn(async () =>
            ++count <= 3 ? makeAllowDecision() : makeRateLimitDenyDecision(600)
          ),
        } as any
      })

      for (let i = 0; i < 3; i++) {
        // Validation short-circuit won't happen before Arcjet; invalid JSON or valid body is after protectRoute
        mocks.userFindUnique.mockResolvedValueOnce({ id: 'existing' })
        const res = await signupPOST(
          new Request('http://localhost:3000/api/public/signup', {
            method: 'POST',
            body: JSON.stringify({
              hospitalName: 'Smile Care',
              adminName: 'Admin User',
              email: 'admin@smile.test',
              phone: '9876543210',
              password: 'Password123!',
            }),
          })
        )
        expect(res.status).toBe(409)
      }

      const rateLimited = await signupPOST(
        new Request('http://localhost:3000/api/public/signup', {
          method: 'POST',
          body: JSON.stringify({
            hospitalName: 'Smile Care',
            adminName: 'Admin User',
            email: 'admin@smile.test',
            phone: '9876543210',
            password: 'Password123!',
          }),
        })
      )
      expect(rateLimited.status).toBe(429)
    })

    it('blocks password reset abuse with 429', async () => {
      _setArcjetClientForTesting((policy) => {
        expect(policy).toBe('authPasswordReset')
        return { protect: vi.fn(async () => makeRateLimitDenyDecision(900)) } as any
      })

      const res = await authCatchAllPOST(
        new Request('http://localhost:3000/api/auth/request-password-reset', {
          method: 'POST',
          body: JSON.stringify({ email: 'user@clinic.test' }),
        })
      )
      expect(res.status).toBe(429)
      expect(mocks.authHandlerPOST).not.toHaveBeenCalled()
    })

    it('protects email verification resend by IP without sending email PII to Arcjet', async () => {
      const protectSpy = vi.fn().mockResolvedValue(makeRateLimitDenyDecision(300))
      _setArcjetClientForTesting((policy) => {
        expect(policy).toBe('authVerifyResend')
        return { protect: protectSpy } as any
      })

      const res = await resendPOST(
        new NextRequest('http://localhost:3000/api/public/verify-email/resend', {
          method: 'POST',
          body: JSON.stringify({ email: 'patient-pii@example.com' }),
        })
      )
      expect(res.status).toBe(429)
      expect(protectSpy.mock.calls[0]).toHaveLength(1)
    })

    it('keeps Better Auth built-in rateLimit disabled so limits are not duplicated', async () => {
      const { auth } = await import('@/lib/auth')
      expect(auth.options.rateLimit?.enabled).toBe(false)
      expect(auth.options.emailAndPassword?.disableSignUp).toBe(true)
    })
  })

  describe('ERP Module Authorization, Isolation & Rate Limits', () => {
    it('denies unauthenticated access to patient APIs (401) even with spoofed user headers', async () => {
      const protectSpy = vi.fn().mockResolvedValue(makeAllowDecision())
      _setArcjetClientForTesting(() => ({ protect: protectSpy }) as any)
      mocks.getAuthenticatedHospital.mockResolvedValue({
        error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
        user: null,
        hospitalId: null,
      })

      const res = await patientsGET(
        new NextRequest('http://localhost:3000/api/patients', {
          headers: { 'x-user-id': 'spoofed-client-id' },
        })
      )
      expect(res.status).toBe(401)
      // Must never invoke user-keyed Arcjet tracking with client-supplied user IDs
      expect(protectSpy).not.toHaveBeenCalled()
    })

    it('prevents cross-clinic patient record access (404 scoped by hospitalId)', async () => {
      _setArcjetClientForTesting(
        () => ({ protect: vi.fn().mockResolvedValue(makeAllowDecision()) }) as any
      )
      mocks.getAuthenticatedHospital.mockResolvedValue({
        error: null,
        user: { id: 'doc-clinic-a', role: 'DOCTOR', hospitalId: 'clinic-a' },
        hospitalId: 'clinic-a',
      })
      mocks.patientFindFirst.mockResolvedValue(null)

      const res = await patientDetailGET(
        new NextRequest('http://localhost:3000/api/patients/pat-from-clinic-b'),
        { params: Promise.resolve({ id: 'pat-from-clinic-b' }) }
      )
      expect(res.status).toBe(404)
      expect(mocks.patientFindFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'pat-from-clinic-b', hospitalId: 'clinic-a' },
        })
      )
    })

    it('blocks excessive AI requests (429) keyed by verified session user.id', async () => {
      const protectSpy = vi.fn().mockResolvedValue(makeRateLimitDenyDecision(30))
      _setArcjetClientForTesting((policy) => {
        expect(policy).toBe('ai')
        return { protect: protectSpy } as any
      })
      mocks.getAuthenticatedHospital.mockResolvedValue({
        error: null,
        user: { id: 'verified-user-42', role: 'DOCTOR', hospitalId: 'clinic-a' },
        hospitalId: 'clinic-a',
      })

      const res = await aiChatPOST(
        new Request('http://localhost:3000/api/ai/chat', {
          method: 'POST',
          headers: { 'x-user-id': 'attacker-spoofed-id' },
          body: JSON.stringify({ messages: [{ role: 'user', content: 'Summarize today' }] }),
        })
      )
      expect(res.status).toBe(429)
      expect(protectSpy).toHaveBeenCalledWith(expect.anything(), { userId: 'verified-user-42' })
    })

    it('denies billing mutation with 403 for unauthorized role and enforces billing 429 limit', async () => {
      _setArcjetClientForTesting(
        () => ({ protect: vi.fn().mockResolvedValue(makeAllowDecision()) }) as any
      )
      mocks.getAuthenticatedHospital.mockResolvedValue({
        error: null,
        user: { id: 'lab-1', role: 'LAB_TECH', hospitalId: 'clinic-a' },
        hospitalId: 'clinic-a',
      })

      const roleDenied = await invoicesPOST(
        new NextRequest('http://localhost:3000/api/invoices', {
          method: 'POST',
          body: JSON.stringify({ patientId: 'p1', items: [] }),
        })
      )
      expect(roleDenied.status).toBe(403)

      _setArcjetClientForTesting((policy) => {
        expect(policy).toBe('billing')
        return { protect: vi.fn().mockResolvedValue(makeRateLimitDenyDecision(60)) } as any
      })
      mocks.getAuthenticatedHospital.mockResolvedValue({
        error: null,
        user: { id: 'acc-1', role: 'ACCOUNTANT', hospitalId: 'clinic-a' },
        hospitalId: 'clinic-a',
      })

      const rateLimited = await invoicesPOST(
        new NextRequest('http://localhost:3000/api/invoices', {
          method: 'POST',
          body: JSON.stringify({ patientId: 'p1', items: [] }),
        })
      )
      expect(rateLimited.status).toBe(429)
    })
  })

  describe('Shield Blocking & Fail-Open Error Handling', () => {
    it('returns 403 Forbidden when Shield or Bot rules deny a request', async () => {
      _setArcjetClientForTesting(
        () => ({ protect: vi.fn().mockResolvedValue(makeShieldDenyDecision()) }) as any
      )

      const res = await authCatchAllGET(new Request('http://localhost:3000/api/auth/get-session'))
      expect(res.status).toBe(403)
      expect(mocks.authHandlerGET).not.toHaveBeenCalled()
    })

    it('fails open when Arcjet returns an ERROR decision', async () => {
      _setArcjetClientForTesting(
        () => ({ protect: vi.fn().mockResolvedValue(makeErrorDecision()) }) as any
      )

      const blocked = await protectRoute(
        new Request('http://localhost:3000/api/patients'),
        'patients',
        { userId: 'u1' }
      )
      expect(blocked).toBeNull()
    })

    it('fails open when Arcjet protect() throws a network exception', async () => {
      _setArcjetClientForTesting(
        () => ({ protect: vi.fn().mockRejectedValue(new Error('Network timeout')) }) as any
      )

      const blocked = await protectRoute(
        new Request('http://localhost:3000/api/public/signup', { method: 'POST' }),
        'authSignup'
      )
      expect(blocked).toBeNull()
    })
  })
})
