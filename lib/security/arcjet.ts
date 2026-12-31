import type { ArcjetDecision, ArcjetMode, ArcjetNext, ArcjetNextRequest } from '@arcjet/next'
import { NextResponse } from 'next/server'
import { logger } from '@/lib/logger'
import { translateError } from '@/lib/i18n/api-messages'
import { trustedProxies } from '@/lib/trusted-proxies'

/**
 * Security policy identifiers mapped to Arcjet rule sets.
 *
 * Authentication & public policies track by client IP (`ip.src`) unless
 * authenticated; ERP module policies track by verified `userId` so clinic staff
 * behind a shared clinic NAT IP do not collide.
 */
export type ArcjetPolicy =
  | 'authLogin'
  | 'authSignup'
  | 'authPasswordReset'
  | 'authEmailVerify'
  | 'authVerifyResend'
  | 'authGeneral'
  | 'patients'
  | 'appointments'
  | 'billing'
  | 'ai'
  | 'clinical'
  | 'admin'
  | 'publicBooking'
  | 'publicPayment'
  | 'patientPortalAuth'
  | 'patientPortal'

export interface ProtectRouteOptions {
  /** Verified server-side user identifier (`user.id` or `patient.id`). Never pass client-supplied IDs or emails. */
  userId?: string
}

type AnyArcjetClient = ArcjetNext<Record<string, unknown>>

export interface PolicyMetadata {
  keyType: 'ip' | 'userId'
  limit: number
  window: string
  mode: ArcjetMode
}

function resolveModes(): {
  shieldMode: ArcjetMode
  reviewedRateLimitMode: ArcjetMode
  extendedRuleMode: ArcjetMode
  botMode: ArcjetMode
} {
  const globalDryRun = process.env.ARCJET_MODE === 'DRY_RUN'
  return {
    shieldMode: globalDryRun ? 'DRY_RUN' : 'LIVE',
    reviewedRateLimitMode: globalDryRun ? 'DRY_RUN' : 'LIVE',
    extendedRuleMode:
      !globalDryRun && process.env.ARCJET_EXTENDED_MODE === 'LIVE' ? 'LIVE' : 'DRY_RUN',
    botMode: !globalDryRun && process.env.ARCJET_BOT_MODE === 'LIVE' ? 'LIVE' : 'DRY_RUN',
  }
}

export const POLICY_DEFINITIONS: Record<ArcjetPolicy, Omit<PolicyMetadata, 'mode'>> = {
  authLogin: { keyType: 'ip', limit: 5, window: '1m' },
  authSignup: { keyType: 'ip', limit: 3, window: '10m' },
  authPasswordReset: { keyType: 'ip', limit: 3, window: '15m' },
  authEmailVerify: { keyType: 'ip', limit: 5, window: '10m' },
  authVerifyResend: { keyType: 'ip', limit: 3, window: '5m' },
  authGeneral: { keyType: 'ip', limit: 60, window: '1m' },
  patients: { keyType: 'userId', limit: 60, window: '1m' },
  appointments: { keyType: 'userId', limit: 40, window: '1m' },
  billing: { keyType: 'userId', limit: 30, window: '1m' },
  ai: { keyType: 'userId', limit: 10, window: '1m' },
  clinical: { keyType: 'userId', limit: 60, window: '1m' },
  admin: { keyType: 'userId', limit: 60, window: '1m' },
  publicBooking: { keyType: 'ip', limit: 20, window: '10m' },
  publicPayment: { keyType: 'ip', limit: 30, window: '10m' },
  patientPortalAuth: { keyType: 'ip', limit: 10, window: '10m' },
  patientPortal: { keyType: 'userId', limit: 60, window: '1m' },
}

const REVIEWED_LIVE_POLICIES = new Set<ArcjetPolicy>([
  'authLogin',
  'authSignup',
  'authPasswordReset',
  'authEmailVerify',
  'authVerifyResend',
  'patients',
  'appointments',
  'billing',
  'ai',
])

const clientCache = new Map<ArcjetPolicy, AnyArcjetClient>()
let warnedMissingKey = false
let testClientOverride: ((policy: ArcjetPolicy) => AnyArcjetClient | null) | null = null

async function createPolicyClient(policy: ArcjetPolicy, key: string): Promise<AnyArcjetClient> {
  const { default: arcjet, detectBot, shield, slidingWindow } = await import('@arcjet/next')
  const { shieldMode, reviewedRateLimitMode, extendedRuleMode, botMode } = resolveModes()
  const def = POLICY_DEFINITIONS[policy]
  const rateLimitMode: ArcjetMode = REVIEWED_LIVE_POLICIES.has(policy)
    ? reviewedRateLimitMode
    : extendedRuleMode

  const proxies = trustedProxies()
  const baseOptions = proxies.length > 0 ? { proxies } : {}

  // Allow common search engines, health monitors, link previews, and API tools
  // while flagging automated scraper/headless abuse via selective bot rules.
  const selectiveBotRule = detectBot({
    mode: botMode,
    allow: ['CATEGORY:SEARCH_ENGINE', 'CATEGORY:MONITOR', 'CATEGORY:PREVIEW', 'CURL'],
  })

  if (def.keyType === 'userId') {
    return arcjet({
      key,
      ...baseOptions,
      characteristics: ['userId'],
      rules: [
        shield({ mode: shieldMode }),
        selectiveBotRule,
        slidingWindow({
          mode: rateLimitMode,
          interval: def.window,
          max: def.limit,
        }),
      ],
    }) as unknown as AnyArcjetClient
  }

  return arcjet({
    key,
    ...baseOptions,
    rules: [
      shield({ mode: shieldMode }),
      selectiveBotRule,
      slidingWindow({
        mode: rateLimitMode,
        interval: def.window,
        max: def.limit,
      }),
    ],
  }) as unknown as AnyArcjetClient
}

async function getPolicyClient(policy: ArcjetPolicy): Promise<AnyArcjetClient | null> {
  if (testClientOverride) {
    return testClientOverride(policy)
  }

  // Skip external Decide API calls in Vitest unless explicitly enabled or mocked.
  if (process.env.VITEST === 'true' && process.env.ARCJET_ENABLE_IN_TESTS !== 'true') {
    return null
  }

  const key = process.env.ARCJET_KEY
  if (!key) {
    if (!warnedMissingKey) {
      warnedMissingKey = true
      logger.warn('ARCJET_KEY is not configured; Arcjet request protection is inactive')
    }
    return null
  }

  let client = clientCache.get(policy)
  if (!client) {
    client = await createPolicyClient(policy, key)
    clientCache.set(policy, client)
  }
  return client
}

async function resolveArcjetRequest(
  req?: Request | ArcjetNextRequest
): Promise<ArcjetNextRequest | null> {
  if (req) {
    return req as ArcjetNextRequest
  }
  try {
    const { headers } = await import('next/headers')
    const hdrs = await headers()
    return { headers: hdrs }
  } catch {
    return null
  }
}

function computeRetryAfterSeconds(decision: ArcjetDecision): number {
  if (decision.reason.isRateLimit() && decision.reason.resetTime) {
    const diffSec = Math.ceil((decision.reason.resetTime.getTime() - Date.now()) / 1000)
    if (diffSec > 0) return diffSec
  }
  if (typeof decision.ttl === 'number' && decision.ttl > 0) {
    return decision.ttl
  }
  return 60
}

/**
 * Translate an Arcjet decision into a NextResponse when blocked, or null when allowed.
 * Fails open on Arcjet service errors while logging structured diagnostics without secrets/PHI.
 */
export async function evaluateArcjetDecision(
  decision: ArcjetDecision,
  policy: ArcjetPolicy
): Promise<NextResponse | null> {
  if (decision.isErrored()) {
    logger.warn(
      { policy, decisionId: decision.id, reason: decision.reason.message },
      'Arcjet evaluation errored; failing open'
    )
    return null
  }

  if (!decision.isDenied()) {
    return null
  }

  if (decision.reason.isRateLimit()) {
    const retryAfter = computeRetryAfterSeconds(decision)
    logger.warn({ policy, decisionId: decision.id, retryAfter }, 'Arcjet rate limit exceeded')
    return NextResponse.json(
      { error: await translateError('Too many requests. Please try again later.') },
      {
        status: 429,
        headers: { 'Retry-After': String(retryAfter) },
      }
    )
  }

  logger.warn(
    {
      policy,
      decisionId: decision.id,
      reasonType: decision.reason.type,
    },
    'Arcjet security rule denied request'
  )
  return NextResponse.json({ error: await translateError('Forbidden') }, { status: 403 })
}

/**
 * Enforce an Arcjet policy on a Next.js Route Handler request.
 * Returns a blocking NextResponse (429 or 403) when denied, or null when allowed.
 * Never throws: service/network errors fail open cleanly.
 */
export async function protectRoute(
  req: Request | ArcjetNextRequest | undefined,
  policy: ArcjetPolicy,
  options?: ProtectRouteOptions
): Promise<NextResponse | null> {
  const def = POLICY_DEFINITIONS[policy]
  if (def.keyType === 'userId' && !options?.userId) {
    // Verified userId is required for user-keyed rules; do not invent or use
    // client-supplied identifiers. Route auth helpers enforce 401 beforehand.
    return null
  }

  try {
    const client = await getPolicyClient(policy)
    if (!client) return null

    const arcjetReq = await resolveArcjetRequest(req)
    if (!arcjetReq) return null

    const decision =
      def.keyType === 'userId'
        ? await client.protect(arcjetReq, { userId: options!.userId! })
        : await client.protect(arcjetReq)

    return await evaluateArcjetDecision(decision, policy)
  } catch (err) {
    logger.error({ err, policy }, 'Arcjet protect failed unexpectedly; failing open')
    return null
  }
}

/**
 * Resolve Better Auth catch-all endpoint path to the matching Arcjet auth policy
 * so login, password reset, and general session endpoints get appropriate limits
 * without double-applying rules.
 */
export function resolveBetterAuthPolicy(request: Request): ArcjetPolicy {
  let pathname = ''
  try {
    pathname = new URL(request.url).pathname.toLowerCase()
  } catch {
    pathname = ''
  }

  const method = request.method.toUpperCase()
  if (method === 'POST') {
    if (pathname.endsWith('/sign-in/email') || pathname.endsWith('/sign-in/oauth2')) {
      return 'authLogin'
    }
    if (
      pathname.endsWith('/request-password-reset') ||
      pathname.endsWith('/forget-password') ||
      pathname.endsWith('/reset-password') ||
      pathname.endsWith('/change-password')
    ) {
      return 'authPasswordReset'
    }
  }

  return 'authGeneral'
}

/**
 * Test-only hook to inject a mock Arcjet client factory and clear cached clients.
 */
export function _setArcjetClientForTesting(
  resolver: ((policy: ArcjetPolicy) => AnyArcjetClient | null) | null
): void {
  testClientOverride = resolver
  clientCache.clear()
  warnedMissingKey = false
}

export function _resetArcjetForTesting(): void {
  testClientOverride = null
  clientCache.clear()
  warnedMissingKey = false
}
