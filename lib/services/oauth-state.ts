import { createHmac, randomBytes, timingSafeEqual } from 'crypto'

export type CalendarOAuthProvider = 'GOOGLE' | 'OUTLOOK'

interface SignedOAuthStatePayload {
  userId: string
  hospitalId: string
  provider: CalendarOAuthProvider
  nonce: string
  exp: number
}

const STATE_TTL_MS = 10 * 60 * 1000

export function getOAuthCookieName(provider: CalendarOAuthProvider): string {
  return `oauth_nonce_${provider.toLowerCase()}`
}

function getSigningSecret(): string {
  const secret =
    process.env.NEXTAUTH_SECRET || process.env.BETTER_AUTH_SECRET || process.env.ENCRYPTION_KEY
  if (secret) return secret
  if (process.env.NODE_ENV === 'production') {
    throw new Error('OAuth state signing secret is not configured')
  }
  return 'dev-only-oauth-state-secret'
}

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a)
  const bufB = Buffer.from(b)
  if (bufA.length !== bufB.length) return false
  return timingSafeEqual(bufA, bufB)
}

function sign(encodedPayload: string): string {
  return createHmac('sha256', getSigningSecret()).update(encodedPayload).digest('base64url')
}

export function createSignedOAuthState(params: {
  userId: string
  hospitalId: string
  provider: CalendarOAuthProvider
}): { state: string; nonce: string } {
  const nonce = randomBytes(16).toString('hex')
  const payload: SignedOAuthStatePayload = {
    userId: params.userId,
    hospitalId: params.hospitalId,
    provider: params.provider,
    nonce,
    exp: Date.now() + STATE_TTL_MS,
  }
  const encodedPayload = Buffer.from(JSON.stringify(payload)).toString('base64url')
  const sig = sign(encodedPayload)
  return {
    state: `${encodedPayload}.${sig}`,
    nonce,
  }
}

export function verifySignedOAuthState(
  state: string,
  expectedProvider: CalendarOAuthProvider,
  cookieNonce: string | undefined
): SignedOAuthStatePayload | null {
  if (!state || !cookieNonce) return null
  const parts = state.split('.')
  if (parts.length !== 2) return null

  const [encodedPayload, providedSig] = parts
  if (!encodedPayload || !providedSig) return null

  const expectedSig = sign(encodedPayload)
  if (!safeEqual(providedSig, expectedSig)) return null

  let payload: SignedOAuthStatePayload
  try {
    payload = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString())
  } catch {
    return null
  }

  if (
    !payload ||
    typeof payload.userId !== 'string' ||
    typeof payload.hospitalId !== 'string' ||
    payload.provider !== expectedProvider ||
    typeof payload.nonce !== 'string' ||
    typeof payload.exp !== 'number'
  ) {
    return null
  }

  if (payload.exp <= Date.now()) return null
  if (!safeEqual(payload.nonce, cookieNonce)) return null

  return payload
}
