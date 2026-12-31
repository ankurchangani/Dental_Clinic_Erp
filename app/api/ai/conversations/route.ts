import { NextResponse } from 'next/server'
import { z } from 'zod'
import { requireAuthAndRole } from '@/lib/api-helpers'
import { prisma } from '@/lib/prisma'
import { logger } from '@/lib/logger'
import { translateError } from '@/lib/i18n/api-messages'
import { protectRoute } from '@/lib/security/arcjet'

const createConversationSchema = z.object({
  title: z.string().trim().min(1).max(120).optional(),
})

export async function GET(req: Request) {
  const { error, user, hospitalId } = await requireAuthAndRole()
  if (error || !user || !hospitalId) {
    return (
      error || NextResponse.json({ error: await translateError('Unauthorized') }, { status: 401 })
    )
  }

  const blocked = await protectRoute(req, 'ai', { userId: user.id })
  if (blocked) return blocked

  try {
    const conversations = await prisma.aIConversation.findMany({
      where: {
        hospitalId,
        userId: user.id,
        sessionType: 'CHAT',
      },
      orderBy: { updatedAt: 'desc' },
      take: 50,
      select: {
        id: true,
        title: true,
        createdAt: true,
        updatedAt: true,
        _count: {
          select: { aiMessages: true },
        },
      },
    })

    return NextResponse.json({ conversations })
  } catch (err) {
    logger.error({ err }, 'List AI conversations error:')
    return NextResponse.json(
      { error: await translateError('Failed to load conversations') },
      { status: 500 }
    )
  }
}

export async function POST(req: Request) {
  const { error, user, hospitalId } = await requireAuthAndRole()
  if (error || !user || !hospitalId) {
    return (
      error || NextResponse.json({ error: await translateError('Unauthorized') }, { status: 401 })
    )
  }

  const blocked = await protectRoute(req, 'ai', { userId: user.id })
  if (blocked) return blocked

  let body: unknown = {}
  try {
    const raw = await req.text()
    if (raw) body = JSON.parse(raw)
  } catch {
    return NextResponse.json({ error: await translateError('Invalid JSON') }, { status: 400 })
  }

  const parsed = createConversationSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json(
      { error: await translateError('Invalid conversation payload') },
      { status: 400 }
    )
  }

  try {
    const conversation = await prisma.aIConversation.create({
      data: {
        hospitalId,
        userId: user.id,
        title: parsed.data.title || 'New Chat',
        sessionType: 'CHAT',
        messages: [],
        context: {},
      },
      select: {
        id: true,
        title: true,
        createdAt: true,
        updatedAt: true,
      },
    })

    return NextResponse.json({ conversation }, { status: 201 })
  } catch (err) {
    logger.error({ err }, 'Create AI conversation error:')
    return NextResponse.json(
      { error: await translateError('Failed to create conversation') },
      { status: 500 }
    )
  }
}
