import { NextRequest, NextResponse } from 'next/server'
import { requireAuthAndRole } from '@/lib/api-helpers'
import { getAuthUrl } from '@/lib/services/outlook-calendar'
import { createSignedOAuthState, getOAuthCookieName } from '@/lib/services/oauth-state'
import { translateError } from '@/lib/i18n/api-messages'

// GET /api/integrations/outlook-calendar/auth — Redirect to Microsoft OAuth
export async function GET(_req: NextRequest) {
  const { error, session } = await requireAuthAndRole()
  if (error || !session || !session.user.hospitalId) {
    return (
      error || NextResponse.json({ error: await translateError('Unauthorized') }, { status: 401 })
    )
  }

  if (!process.env.OUTLOOK_CALENDAR_CLIENT_ID) {
    return NextResponse.json(
      { error: await translateError('Outlook Calendar integration is not configured') },
      { status: 400 }
    )
  }

  const { state, nonce } = createSignedOAuthState({
    userId: session.user.id,
    hospitalId: session.user.hospitalId,
    provider: 'OUTLOOK',
  })

  const authUrl = getAuthUrl(state)
  const response = NextResponse.json({ authUrl })
  response.cookies.set(getOAuthCookieName('OUTLOOK'), nonce, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 600,
  })

  return response
}
