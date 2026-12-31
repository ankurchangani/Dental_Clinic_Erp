import { NextResponse } from 'next/server'
import { requireAuthAndRole } from '@/lib/api-helpers'
import { getProviderName } from '@/lib/ai/provider'
import { protectRoute } from '@/lib/security/arcjet'

/**
 * Reports whether the server has credentials configured for the active AI
 * provider, so the AI settings page can show a real "configured / missing"
 * status instead of "unknown". Secrets are never returned — only presence.
 */
export async function GET(req: Request) {
  const { error, user } = await requireAuthAndRole()
  if (error) return error

  if (user?.id) {
    const blocked = await protectRoute(req, 'ai', { userId: user.id })
    if (blocked) return blocked
  }

  const provider = getProviderName()
  const configured =
    provider === 'gemini'
      ? !!(
          process.env.GEMINI_API_KEY?.trim() ||
          process.env.GEMNI_API_KEY?.trim() ||
          process.env.GOOGLE_API_KEY?.trim()
        )
      : provider === 'anthropic'
        ? !!process.env.ANTHROPIC_API_KEY
        : provider === 'bedrock'
          ? !!(process.env.AWS_REGION || process.env.BEDROCK_AWS_REGION)
          : !!process.env.OPENROUTER_API_KEY

  return NextResponse.json({ provider, configured })
}
