import { NextResponse } from 'next/server'
import { z } from 'zod'
import { requireAuthAndRole } from '@/lib/api-helpers'
import { prisma } from '@/lib/prisma'
import { logger } from '@/lib/logger'
import { translateError } from '@/lib/i18n/api-messages'
import { protectRoute } from '@/lib/security/arcjet'

const updateConversationSchema = z.object({
  title: z.string().trim().min(1, 'Title cannot be empty').max(120).optional(),
  resolved: z.boolean().optional(),
})

type RouteContext = { params: Promise<{ id: string }> }

export async function GET(req: Request, { params }: RouteContext) {
  const { error, user, hospitalId } = await requireAuthAndRole()
  if (error || !user || !hospitalId) {
    return (
      error || NextResponse.json({ error: await translateError('Unauthorized') }, { status: 401 })
    )
  }

  const blocked = await protectRoute(req, 'ai', { userId: user.id })
  if (blocked) return blocked

  try {
    const { id } = await params
    const conversation = await prisma.aIConversation.findFirst({
      where: { id, hospitalId, userId: user.id },
      select: {
        id: true,
        title: true,
        messages: true,
        createdAt: true,
        updatedAt: true,
        aiMessages: {
          orderBy: { createdAt: 'asc' },
          select: {
            id: true,
            role: true,
            content: true,
            createdAt: true,
          },
        },
      },
    })

    if (!conversation) {
      return NextResponse.json(
        { error: await translateError('Conversation not found') },
        { status: 404 }
      )
    }

    // Fall back to legacy JSON `messages` if normalized rows don't exist yet.
    const fallbackMessages = Array.isArray(conversation.messages)
      ? (conversation.messages as Array<{ role?: string; content?: string }>)
          .filter(
            (m) => (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string'
          )
          .map((m, idx) => ({
            id: `legacy_${idx}`,
            role: m.role as 'user' | 'assistant',
            content: m.content as string,
            createdAt: conversation.createdAt,
          }))
      : []

    return NextResponse.json({
      conversation: {
        id: conversation.id,
        title: conversation.title,
        createdAt: conversation.createdAt,
        updatedAt: conversation.updatedAt,
        messages: conversation.aiMessages.length > 0 ? conversation.aiMessages : fallbackMessages,
      },
    })
  } catch (err) {
    logger.error({ err }, 'Get AI conversation error:')
    return NextResponse.json(
      { error: await translateError('Failed to load conversation') },
      { status: 500 }
    )
  }
}

export async function PATCH(req: Request, { params }: RouteContext) {
  const { error, user, hospitalId } = await requireAuthAndRole()
  if (error || !user || !hospitalId) {
    return (
      error || NextResponse.json({ error: await translateError('Unauthorized') }, { status: 401 })
    )
  }

  const blocked = await protectRoute(req, 'ai', { userId: user.id })
  if (blocked) return blocked

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: await translateError('Invalid JSON') }, { status: 400 })
  }

  const parsed = updateConversationSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json(
      { error: await translateError('Invalid update data'), details: parsed.error.flatten() },
      { status: 400 }
    )
  }

  try {
    const { id } = await params
    const existing = await prisma.aIConversation.findFirst({
      where: { id, hospitalId, userId: user.id },
      select: { id: true },
    })
    if (!existing) {
      return NextResponse.json(
        { error: await translateError('Conversation not found') },
        { status: 404 }
      )
    }

    const updated = await prisma.aIConversation.update({
      where: { id: existing.id },
      data: {
        ...(parsed.data.title !== undefined && { title: parsed.data.title }),
        ...(parsed.data.resolved !== undefined && { resolved: parsed.data.resolved }),
      },
      select: {
        id: true,
        title: true,
        createdAt: true,
        updatedAt: true,
      },
    })

    return NextResponse.json({ conversation: updated })
  } catch (err) {
    logger.error({ err }, 'Update AI conversation error:')
    return NextResponse.json(
      { error: await translateError('Failed to update conversation') },
      { status: 500 }
    )
  }
}

export async function DELETE(req: Request, { params }: RouteContext) {
  const { error, user, hospitalId } = await requireAuthAndRole()
  if (error || !user || !hospitalId) {
    return (
      error || NextResponse.json({ error: await translateError('Unauthorized') }, { status: 401 })
    )
  }

  const blocked = await protectRoute(req, 'ai', { userId: user.id })
  if (blocked) return blocked

  try {
    const { id } = await params
    const existing = await prisma.aIConversation.findFirst({
      where: { id, hospitalId, userId: user.id },
      select: { id: true },
    })
    if (!existing) {
      return NextResponse.json(
        { error: await translateError('Conversation not found') },
        { status: 404 }
      )
    }

    await prisma.aIConversation.delete({
      where: { id: existing.id },
    })

    return NextResponse.json({ success: true })
  } catch (err) {
    logger.error({ err }, 'Delete AI conversation error:')
    return NextResponse.json(
      { error: await translateError('Failed to delete conversation') },
      { status: 500 }
    )
  }
}
