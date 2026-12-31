import { NextRequest, NextResponse } from 'next/server'
import { requireAuthAndRole } from '@/lib/api-helpers'
import prisma from '@/lib/prisma'
import {
  getStorage,
  resolveBucketForDocumentType,
  StorageNotFoundError,
  toStorageKey,
} from '@/lib/storage'
import { logger } from '@/lib/logger'
import { translateError } from '@/lib/i18n/api-messages'
import { protectRoute } from '@/lib/security/arcjet'

// GET /api/patients/[id]/documents/[documentId] - Get/download a specific document
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; documentId: string }> }
) {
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
    const { id, documentId } = await params

    const document = await prisma.document.findFirst({
      where: {
        id: documentId,
        patientId: id,
        hospitalId,
      },
    })

    if (!document) {
      return NextResponse.json(
        { error: await translateError('Document not found') },
        { status: 404 }
      )
    }

    const { searchParams } = new URL(req.url)
    const download = searchParams.get('download') === 'true'
    const signed = searchParams.get('signed') === 'true'
    const storage = getStorage()
    const isSupabase = storage.name === 'supabase'
    const bucket = document.bucketName || resolveBucketForDocumentType(document.documentType)
    const readOpts = isSupabase ? { bucket } : undefined

    if (signed) {
      const expiresIn = 300
      const signedUrl = await storage.getSignedUrl(
        toStorageKey(document.filePath),
        expiresIn,
        readOpts
      )
      return NextResponse.json({
        success: true,
        signedUrl,
        expiresIn,
      })
    }

    // If just requesting metadata, return the document info
    if (!download) {
      return NextResponse.json({
        success: true,
        document,
      })
    }

    // If download requested, serve the file.
    let object
    try {
      object = await storage.get(toStorageKey(document.filePath), readOpts)
    } catch (err) {
      if (err instanceof StorageNotFoundError) {
        return NextResponse.json(
          { error: await translateError('File not found in storage') },
          { status: 404 }
        )
      }
      throw err
    }

    return new NextResponse(new Uint8Array(object.body), {
      headers: {
        'Content-Type': document.fileType,
        'Content-Disposition': `attachment; filename="${document.originalName}"`,
        // The stored size, not the recorded one — they disagree if a file was
        // ever replaced out of band, and a wrong Content-Length truncates.
        'Content-Length': object.size.toString(),
        'Cache-Control': 'private, no-store',
      },
    })
  } catch (error: any) {
    logger.error({ err: error }, 'Error fetching document:')
    return NextResponse.json(
      { error: await translateError(error.message || 'Failed to fetch document') },
      { status: 500 }
    )
  }
}

// PATCH /api/patients/[id]/documents/[documentId] - Update document metadata
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; documentId: string }> }
) {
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
    const { id, documentId } = await params

    const document = await prisma.document.findFirst({
      where: {
        id: documentId,
        patientId: id,
        hospitalId,
      },
    })

    if (!document) {
      return NextResponse.json(
        { error: await translateError('Document not found') },
        { status: 404 }
      )
    }

    const body = await req.json()
    const { description, documentType, treatmentId } = body

    const updateData: any = {}

    if (description !== undefined) {
      updateData.description = description
    }

    if (documentType) {
      updateData.documentType = documentType
    }

    if (treatmentId !== undefined) {
      updateData.treatmentId = treatmentId || null
    }

    const updatedDocument = await prisma.document.update({
      where: { id: documentId },
      data: updateData,
    })

    return NextResponse.json({
      success: true,
      document: updatedDocument,
    })
  } catch (error: any) {
    logger.error({ err: error }, 'Error updating document:')
    return NextResponse.json(
      { error: await translateError(error.message || 'Failed to update document') },
      { status: 500 }
    )
  }
}

// DELETE /api/patients/[id]/documents/[documentId] - Delete a document
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; documentId: string }> }
) {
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
    const { id, documentId } = await params

    const document = await prisma.document.findFirst({
      where: {
        id: documentId,
        patientId: id,
        hospitalId,
      },
    })

    if (!document) {
      return NextResponse.json(
        { error: await translateError('Document not found') },
        { status: 404 }
      )
    }

    const { searchParams } = new URL(req.url)
    const permanent = searchParams.get('permanent') === 'true'

    if (permanent) {
      const storage = getStorage()
      const deleteOpts =
        storage.name === 'supabase'
          ? { bucket: document.bucketName || resolveBucketForDocumentType(document.documentType) }
          : undefined
      await storage.delete(toStorageKey(document.filePath), deleteOpts)

      // Delete from database
      await prisma.document.delete({
        where: { id: documentId },
      })

      return NextResponse.json({
        success: true,
        message: 'Document permanently deleted',
      })
    } else {
      // Soft delete (archive)
      await prisma.document.update({
        where: { id: documentId },
        data: { isArchived: true },
      })

      return NextResponse.json({
        success: true,
        message: 'Document archived',
      })
    }
  } catch (error: any) {
    logger.error({ err: error }, 'Error deleting document:')
    return NextResponse.json(
      { error: await translateError(error.message || 'Failed to delete document') },
      { status: 500 }
    )
  }
}
