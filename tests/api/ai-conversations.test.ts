// @ts-nocheck
import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/prisma', () => import('../__mocks__/prisma'))
vi.mock('@/lib/api-helpers', () => ({
  requireAuthAndRole: vi.fn(),
}))

import { prisma } from '@/lib/prisma'
import { requireAuthAndRole } from '@/lib/api-helpers'
import {
  GET as listConversations,
  POST as createConversation,
} from '@/app/api/ai/conversations/route'
import {
  GET as getConversation,
  PATCH as patchConversation,
  DELETE as deleteConversation,
} from '@/app/api/ai/conversations/[id]/route'

const ctx = { params: Promise.resolve({ id: 'conv-1' }) }

describe('AI Conversations API', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(requireAuthAndRole).mockResolvedValue({
      error: null,
      hospitalId: 'h1',
      user: { id: 'u1', role: 'ADMIN', name: 'Dr. Mehta' },
      session: { user: { id: 'u1', role: 'ADMIN', hospitalId: 'h1' } },
    } as any)
  })

  it('GET /api/ai/conversations scopes strictly to authenticated user and hospital', async () => {
    vi.mocked(prisma.aIConversation.findMany).mockResolvedValue([
      { id: 'conv-1', title: 'Daily summary', createdAt: new Date(), updatedAt: new Date() },
    ] as any)

    const res = await listConversations()
    const body = await res.json()

    expect(res.status).toBe(200)
    expect(body.conversations).toHaveLength(1)
    expect(prisma.aIConversation.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { hospitalId: 'h1', userId: 'u1', sessionType: 'CHAT' },
      })
    )
  })

  it('POST /api/ai/conversations creates a new chat owned by user', async () => {
    vi.mocked(prisma.aIConversation.create).mockResolvedValue({
      id: 'conv-new',
      title: 'Clinic Billing Help',
      createdAt: new Date(),
      updatedAt: new Date(),
    } as any)

    const res = await createConversation(
      new Request('http://localhost/api/ai/conversations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'Clinic Billing Help' }),
      })
    )
    const body = await res.json()

    expect(res.status).toBe(201)
    expect(body.conversation.title).toBe('Clinic Billing Help')
  })

  it('GET /api/ai/conversations/[id] returns 404 when owned by another user', async () => {
    vi.mocked(prisma.aIConversation.findFirst).mockResolvedValue(null)

    const res = await getConversation(
      new Request('http://localhost/api/ai/conversations/conv-1'),
      ctx
    )
    expect(res.status).toBe(404)
    expect(prisma.aIConversation.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'conv-1', hospitalId: 'h1', userId: 'u1' },
      })
    )
  })

  it('PATCH /api/ai/conversations/[id] renames owned conversation', async () => {
    vi.mocked(prisma.aIConversation.findFirst).mockResolvedValue({ id: 'conv-1' } as any)
    vi.mocked(prisma.aIConversation.update).mockResolvedValue({
      id: 'conv-1',
      title: 'Renamed Chat',
    } as any)

    const res = await patchConversation(
      new Request('http://localhost/api/ai/conversations/conv-1', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'Renamed Chat' }),
      }),
      ctx
    )
    const body = await res.json()

    expect(res.status).toBe(200)
    expect(body.conversation.title).toBe('Renamed Chat')
  })

  it('DELETE /api/ai/conversations/[id] deletes owned conversation', async () => {
    vi.mocked(prisma.aIConversation.findFirst).mockResolvedValue({ id: 'conv-1' } as any)
    vi.mocked(prisma.aIConversation.delete).mockResolvedValue({ id: 'conv-1' } as any)

    const res = await deleteConversation(
      new Request('http://localhost/api/ai/conversations/conv-1', { method: 'DELETE' }),
      ctx
    )
    const body = await res.json()

    expect(res.status).toBe(200)
    expect(body.success).toBe(true)
  })
})
