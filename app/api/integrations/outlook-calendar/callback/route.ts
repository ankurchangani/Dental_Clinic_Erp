import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { requireAuthAndRole } from '@/lib/api-helpers'
import { exchangeCodeForTokens, listCalendars } from '@/lib/services/outlook-calendar'
import { getOAuthCookieName, verifySignedOAuthState } from '@/lib/services/oauth-state'
import { logger } from '@/lib/logger'

// GET /api/integrations/outlook-calendar/callback — OAuth callback
export async function GET(req: NextRequest) {
  const cookieName = getOAuthCookieName('OUTLOOK')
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
    const verified = verifySignedOAuthState(state, 'OUTLOOK', cookieNonce)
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

    // Get the user's default calendar ID (Graph has no "primary" literal).
    let calendarId: string | null = null
    try {
      const calendars = await listCalendars(tokens.access_token)
      const primary = calendars.find((c: any) => c.isDefaultCalendar)
      if (primary) calendarId = primary.id
    } catch {
      // Fall back to the default calendar (/me/events) when listing fails.
    }

    // Upsert the integration record
    await prisma.calendarIntegration.upsert({
      where: {
        userId_provider: {
          userId,
          provider: 'OUTLOOK',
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
        provider: 'OUTLOOK',
        accessToken: tokens.access_token,
        refreshToken: tokens.refresh_token,
        calendarId,
        syncEnabled: true,
      },
    })

    return redirectWithCleanup('/settings/integrations?success=connected')
  } catch (err) {
    logger.error({ err }, 'Outlook Calendar callback error:')
    return redirectWithCleanup('/settings/integrations?error=token_exchange')
  }
}
