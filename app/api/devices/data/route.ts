import { NextRequest, NextResponse } from 'next/server'
import { timingSafeEqual } from 'crypto'
import { prisma } from '@/lib/prisma'
import { requireAuthAndRole } from '@/lib/api-helpers'
import { logger } from '@/lib/logger'
import { translateError } from '@/lib/i18n/api-messages'
import { protectRoute } from '@/lib/security/arcjet'

function extractDeviceToken(request: NextRequest): string | null {
  const authHeader = request.headers.get('authorization')
  if (authHeader?.toLowerCase().startsWith('bearer ')) {
    const token = authHeader.slice(7).trim()
    if (token) return token
  }
  const apiKeyHeader = request.headers.get('x-device-api-key')?.trim()
  return apiKeyHeader || null
}

function safeTokenEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a)
  const bufB = Buffer.from(b)
  if (bufA.length !== bufB.length) return false
  return timingSafeEqual(bufA, bufB)
}

/**
 * POST /api/devices/data — Receive sensor data from a device
 * Requires either an authenticated clinic session (ADMIN/DOCTOR) or a valid
 * machine-to-machine device API key (DEVICE_API_KEY or device.metadata.apiKey).
 */
export async function POST(request: NextRequest) {
  try {
    const token = extractDeviceToken(request)
    const configuredEnvKey = process.env.DEVICE_API_KEY?.trim()
    const envAuthorized = Boolean(
      token && configuredEnvKey && safeTokenEquals(token, configuredEnvKey)
    )

    let sessionHospitalId: string | null = null
    let sessionAuthorized = false
    let sessionError: NextResponse | null = null

    if (!envAuthorized) {
      const authResult = await requireAuthAndRole(['ADMIN', 'DOCTOR'])
      if (!authResult.error && authResult.hospitalId) {
        if (authResult.user?.id) {
          const blocked = await protectRoute(request, 'admin', { userId: authResult.user.id })
          if (blocked) return blocked
        }
        sessionAuthorized = true
        sessionHospitalId = authResult.hospitalId
      } else {
        sessionError =
          authResult.error ||
          NextResponse.json({ error: await translateError('Unauthorized') }, { status: 401 })
      }
    }

    // Reject immediately if neither session nor bearer/header token is present
    if (!envAuthorized && !sessionAuthorized && !token) {
      return (
        sessionError ||
        NextResponse.json({ error: await translateError('Unauthorized') }, { status: 401 })
      )
    }

    const body = await request.json()
    const { deviceId, data, eventType } = body

    if (!deviceId || !data) {
      return NextResponse.json(
        { error: await translateError('deviceId and data are required') },
        { status: 400 }
      )
    }

    // Verify device exists
    const device = await prisma.device.findUnique({
      where: { id: deviceId },
    })
    if (!device) {
      if (!envAuthorized && !sessionAuthorized) {
        return NextResponse.json({ error: await translateError('Unauthorized') }, { status: 401 })
      }
      return NextResponse.json({ error: await translateError('Device not found') }, { status: 404 })
    }

    if (sessionAuthorized && device.hospitalId !== sessionHospitalId) {
      return NextResponse.json({ error: await translateError('Device not found') }, { status: 404 })
    }

    if (!envAuthorized && !sessionAuthorized) {
      const metadata = device.metadata as Record<string, unknown> | null
      const perDeviceKey = typeof metadata?.apiKey === 'string' ? metadata.apiKey.trim() : ''
      if (!token || !perDeviceKey || !safeTokenEquals(token, perDeviceKey)) {
        return NextResponse.json({ error: await translateError('Unauthorized') }, { status: 401 })
      }
    }

    // Record data log
    const log = await prisma.deviceDataLog.create({
      data: {
        deviceId,
        data,
        eventType: eventType || 'READING',
      },
    })

    // Update device last ping and status
    await prisma.device.update({
      where: { id: deviceId },
      data: {
        lastPingAt: new Date(),
        status: eventType === 'ERROR' ? 'ERROR' : 'ONLINE',
      },
    })

    return NextResponse.json({ id: log.id, recorded: true }, { status: 201 })
  } catch (err) {
    logger.error({ err }, 'Device data ingestion error:')
    return NextResponse.json(
      { error: await translateError('Failed to record device data') },
      { status: 500 }
    )
  }
}

/**
 * GET /api/devices/data — Retrieve data logs for a device
 */
export async function GET(request: NextRequest) {
  try {
    const { error, user, hospitalId } = await requireAuthAndRole(['ADMIN', 'DOCTOR'])
    if (error) return error

    if (user?.id) {
      const blocked = await protectRoute(request, 'admin', { userId: user.id })
      if (blocked) return blocked
    }

    const { searchParams } = new URL(request.url)
    const deviceId = searchParams.get('deviceId')
    const limit = parseInt(searchParams.get('limit') || '50')
    const eventType = searchParams.get('eventType')

    if (!deviceId) {
      return NextResponse.json(
        { error: await translateError('deviceId is required') },
        { status: 400 }
      )
    }

    // Verify device belongs to this hospital
    const device = await prisma.device.findFirst({
      where: { id: deviceId, hospitalId: hospitalId! },
    })
    if (!device) {
      return NextResponse.json({ error: await translateError('Device not found') }, { status: 404 })
    }

    const where: Record<string, unknown> = { deviceId }
    if (eventType) where.eventType = eventType

    const logs = await prisma.deviceDataLog.findMany({
      where,
      orderBy: { timestamp: 'desc' },
      take: Math.min(limit, 200),
    })

    return NextResponse.json({ logs, total: logs.length })
  } catch (err) {
    logger.error({ err }, 'Device data fetch error:')
    return NextResponse.json(
      { error: await translateError('Failed to fetch device data') },
      { status: 500 }
    )
  }
}
