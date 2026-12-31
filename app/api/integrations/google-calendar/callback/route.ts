import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { requireAuthAndRole } from '@/lib/api-helpers'
import { exchangeCodeForTokens, listCalendars } from '@/lib/services/google-calendar'
import { getOAuthCookieName, verifySignedOAuthState } from '@/lib/services/oauth-state'
import { logger } from '@/lib/logger'

// GET /api/integrations/google-calendar/callback — OAuth callback
export async function GET(req: NextRequest) {
  const cookieName = getOAuthCookieName('GOOGLE')
  const redirectWithCleanup = (url: string) => {
    const res = NextResponse.redirect(new URL(url, req.url))
    res.cookies.delete(cookieName)
    return res
  }

  try {
    const { error, session } = await requireAuthAndRole()
    if (error || !session || !session.user.hospitalId) {
      return redirectWithCleanup('/settings/integrations?error=unauthorized')
    }

    const code = req.nextUrl.searchParams.get('code')
    const state = req.nextUrl.searchParams.get('state')
    const errorParam = req.nextUrl.searchParams.get('error')

    if (errorParam) {
      // User denied access
      return redirectWithCleanup('/settings/integrations?error=denied')
    }

    if (!code || !state) {
      return redirectWithCleanup('/settings/integrations?error=missing_params')
    }

    const cookieNonce = req.cookies.get(cookieName)?.value
    const verified = verifySignedOAuthState(state, 'GOOGLE', cookieNonce)
    if (
      !verified ||
      verified.userId !== session.user.id ||
      verified.hospitalId !== session.user.hospitalId
    ) {
      return redirectWithCleanup('/settings/integrations?error=invalid_state')
    }

    const { userId, hospitalId } = verified

    // Exchange code for tokens
    const tokens = await exchangeCodeForTokens(code)

    // Get user's primary calendar ID
    let calendarId = 'primary'
    try {
      const calendars = await listCalendars(tokens.access_token)
      const primary = calendars.find((c: any) => c.primary)
      if (primary) calendarId = primary.id
    } catch {
      // Default to "primary"
    }

    // Upsert the integration record
    await prisma.calendarIntegration.upsert({
      where: {
        userId_provider: {
          userId,
          provider: 'GOOGLE',
        },
      },
      update: {
        accessToken: tokens.access_token,
        refreshToken: tokens.refresh_token,
        calendarId,
        syncEnabled: true,
      },
      create: {
        hospitalId,
        userId,
        provider: 'GOOGLE',
        accessToken: tokens.access_token,
        refreshToken: tokens.refresh_token,
        calendarId,
        syncEnabled: true,
      },
    })

    return redirectWithCleanup('/settings/integrations?success=connected')
  } catch (err) {
    logger.error({ err }, 'Google Calendar callback error:')
    return redirectWithCleanup('/settings/integrations?error=token_exchange')
  }
}
