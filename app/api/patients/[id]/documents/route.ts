import { NextRequest, NextResponse } from 'next/server'
import { requireAuthAndRole } from '@/lib/api-helpers'
import prisma from '@/lib/prisma'
import path from 'path'
import { randomUUID } from 'crypto'
import {
  buildStorageKey,
  getMaxFileSize,
  getStorage,
  matchesMagicBytes,
  PATIENT_DOCUMENT_MIME_TYPES,
  resolveBucketForDocumentType,
} from '@/lib/storage'
import { logger } from '@/lib/logger'
import { translateError } from '@/lib/i18n/api-messages'
import { protectRoute } from '@/lib/security/arcjet'

// GET /api/patients/[id]/documents - Get all documents for a patient
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, hospitalId, user } = await requireAuthAndRole()

  if (error || !hospitalId) {
    return (
      error || NextResponse.json({ error: await translateError('Unauthorized') }, { status: 401 })
    )
  }

  if (user?.id) {
    const blocked = await protectRoute(req, 'patients', { userId: user.id })
    if (blocked) return blocked
  }

  try {
    const { id } = await params

    // Verify patient exists and belongs to this hospital
    const patient = await prisma.patient.findFirst({
      where: { id, hospitalId },
    })

    if (!patient) {
      return NextResponse.json(
        { error: await translateError('Patient not found') },
        { status: 404 }
      )
    }

    const { searchParams } = new URL(req.url)
    const documentType = searchParams.get('type')
    const treatmentId = searchParams.get('treatmentId')

    const where: any = {
      patientId: id,
      hospitalId,
      isArchived: false,
    }

    if (documentType) {
      where.documentType = documentType
    }

    if (treatmentId) {
      where.treatmentId = treatmentId
    }

    const documents = await prisma.document.findMany({
      where,
      orderBy: {
        createdAt: 'desc',
      },
      include: {
        treatment: {
          select: {
            id: true,
            procedureNotes: true,
            procedure: {
              select: {
                name: true,
              },
            },
          },
        },
      },
    })

    return NextResponse.json({
      success: true,
      documents,
    })
  } catch (error: any) {
    logger.error({ err: error }, 'Error fetching documents:')
    return NextResponse.json(
      { error: await translateError(error.message || 'Failed to fetch documents') },
      { status: 500 }
    )
  }
}

// POST /api/patients/[id]/documents - Upload a document
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, hospitalId, user } = await requireAuthAndRole()

  if (error || !hospitalId) {
    return (
      error || NextResponse.json({ error: await translateError('Unauthorized') }, { status: 401 })
    )
  }

  if (user?.id) {
    const blocked = await protectRoute(req, 'patients', { userId: user.id })
    if (blocked) return blocked
  }

  try {
    const { id } = await params

    // Verify patient exists and belongs to this hospital
    const patient = await prisma.patient.findFirst({
      where: { id, hospitalId },
    })

    if (!patient) {
      return NextResponse.json(
        { error: await translateError('Patient not found') },
        { status: 404 }
      )
    }

    const formData = await req.formData()
    const file = formData.get('file') as File | null
    const documentType = formData.get('documentType') as string
    const description = formData.get('description') as string | null
    const treatmentId = formData.get('treatmentId') as string | null

    if (!file) {
      return NextResponse.json({ error: await translateError('No file provided') }, { status: 400 })
    }

    if (!documentType) {
      return NextResponse.json(
        { error: await translateError('Document type is required') },
        { status: 400 }
      )
    }

    // Validate file type
    const allowedTypes: readonly string[] = PATIENT_DOCUMENT_MIME_TYPES

    if (!allowedTypes.includes(file.type)) {
      return NextResponse.json(
        {
          error: await translateError(
            'File type not allowed. Allowed types: JPEG, PNG, GIF, WebP, PDF, DOC, DOCX'
          ),
        },
        { status: 400 }
      )
    }

    // Validate file size (max 10MB / MAX_FILE_SIZE)
    const maxSize = getMaxFileSize()
    if (file.size > maxSize) {
      return NextResponse.json(
        { error: await translateError('File size exceeds 10MB limit') },
        { status: 400 }
      )
    }

    const bytes = await file.arrayBuffer()
    const buffer = Buffer.from(bytes)
    if (!matchesMagicBytes(buffer, file.type)) {
      return NextResponse.json(
        { error: await translateError('File content does not match the declared file type') },
        { status: 400 }
      )
    }

    // Stored name is a UUID, so nothing attacker-controlled reaches the key.
    // The extension is kept for content-type sniffing on the way back out and
    // is reduced to a safe character set first.
    const ext = path
      .extname(file.name)
      .toLowerCase()
      .replace(/[^.a-z0-9]/g, '')
    const fileName = `${randomUUID()}${ext}`

    // Tenant-prefixed storage key. Whether this lands on local disk or in a
    // bucket is the driver's business, not this route's.
    const key = buildStorageKey(hospitalId, 'documents', id, fileName)
    const storage = getStorage()
    const bucket = resolveBucketForDocumentType(documentType)
    const isSupabase = storage.name === 'supabase'

    await storage.put(
      key,
      buffer,
      isSupabase ? { contentType: file.type, bucket } : { contentType: file.type }
    )

    // Create document record. If this fails the bytes are already stored, so
    // drop them again — otherwise the file survives with no row pointing at
    // it: invisible in the UI, impossible to delete through it, and still
    // occupying storage. An invalid documentType is enough to trigger it.
    let document
    try {
      document = await prisma.document.create({
        data: {
          patientId: id,
          hospitalId,
          treatmentId: treatmentId || null,
          fileName,
          originalName: file.name,
          fileType: file.type,
          fileSize: file.size,
          ...(isSupabase ? { bucketName: bucket } : {}),
          filePath: key,
          documentType: documentType as any,
          description: description || null,
          uploadedBy: user?.id,
        },
      })
    } catch (err) {
      // Swallow a failure here: the original error is what the caller needs.
      await (isSupabase ? storage.delete(key, { bucket }) : storage.delete(key)).catch(() => {})
      throw err
    }

    return NextResponse.json({
      success: true,
      document,
    })
  } catch (error: any) {
    logger.error({ err: error }, 'Error uploading document:')
    return NextResponse.json(
      { error: await translateError(error.message || 'Failed to upload document') },
      { status: 500 }
    )
  }
}
