import { NextRequest, NextResponse } from 'next/server'
import { requireAuthAndRole } from '@/lib/api-helpers'
import {
  getStorage,
  keyBelongsToHospital,
  StorageNotFoundError,
  toStorageKey,
} from '@/lib/storage'
import { logger } from '@/lib/logger'
import { translateError } from '@/lib/i18n/api-messages'
import { protectRoute } from '@/lib/security/arcjet'

// GET /api/uploads/[...path] - Serve uploaded files (or return short-lived signed URL with ?signed=true)
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ path: string[] }> }
) {
  const { error, user, hospitalId } = await requireAuthAndRole()

  if (error || !hospitalId) {
    return error || NextResponse.json({ error: await translateError('Unauthorized') }, { status: 401 })
  }

  if (user?.id) {
    const blocked = await protectRoute(req, 'admin', { userId: user.id })
    if (blocked) return blocked
  }

  try {
    const { path: pathSegments } = await params
    const requested = pathSegments.join('/')

    // Multi-tenant isolation: verify the leading tenant prefix matches caller's
    // clinic BEFORE touching storage (prevents cross-clinic existence oracles).
    if (!keyBelongsToHospital(requested, hospitalId)) {
      return NextResponse.json({ error: await translateError('Access denied') }, { status: 403 })
    }

    const key = toStorageKey(requested)
    const storage = getStorage()

    const signed = req?.url ? new URL(req.url, 'http://localhost').searchParams.get('signed') === 'true' : false
    if (signed) {
      const expiresIn = 300
      const url = await storage.getSignedUrl(key, expiresIn)
      return NextResponse.json({ url, expiresIn })
    }

    const object = await storage.get(key)

    return new NextResponse(new Uint8Array(object.body), {
      headers: {
        'Content-Type': object.contentType,
        'Content-Length': String(object.size),
        'Cache-Control': 'private, max-age=3600',
      },
    })
  } catch (error: any) {
    if (error instanceof StorageNotFoundError) {
      return NextResponse.json({ error: await translateError('File not found') }, { status: 404 })
    }
    logger.error({ err: error }, 'Error serving file:')
    return NextResponse.json(
      { error: await translateError(error.message || 'Failed to serve file') },
      { status: 500 }
    )
  }
}
