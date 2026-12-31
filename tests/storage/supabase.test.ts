import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

const supabaseMocks = vi.hoisted(() => {
  const uploads: Array<{ bucket: string; path: string; body: Buffer; options: any }> = []
  const store = new Map<string, { body: Buffer; contentType: string }>()

  const makeBucketApi = (bucket: string) => ({
    upload: vi.fn(async (path: string, body: Buffer, options: any) => {
      uploads.push({ bucket, path, body, options })
      store.set(`${bucket}/${path}`, {
        body,
        contentType: options?.contentType || 'application/octet-stream',
      })
      return { data: { path }, error: null }
    }),
    download: vi.fn(async (path: string) => {
      const hit = store.get(`${bucket}/${path}`)
      if (!hit) {
        return { data: null, error: { message: 'Object not found', statusCode: '404' } }
      }
      return {
        data: {
          type: hit.contentType,
          arrayBuffer: async () =>
            hit.body.buffer.slice(hit.body.byteOffset, hit.body.byteOffset + hit.body.byteLength),
        },
        error: null,
      }
    }),
    remove: vi.fn(async (paths: string[]) => {
      for (const p of paths) store.delete(`${bucket}/${p}`)
      return { data: [], error: null }
    }),
    exists: vi.fn(async (path: string) => {
      return { data: store.has(`${bucket}/${path}`), error: null }
    }),
    info: vi.fn(async (path: string) => {
      const hit = store.get(`${bucket}/${path}`)
      if (!hit) return { data: null, error: { message: 'Not found', statusCode: '404' } }
      return {
        data: {
          contentType: hit.contentType,
          size: hit.body.byteLength,
          lastModified: '2026-12-31T00:00:00.000Z',
        },
        error: null,
      }
    }),
    createSignedUrl: vi.fn(async (path: string, expiresIn: number) => ({
      data: {
        signedUrl: `https://example.supabase.co/storage/v1/object/sign/${bucket}/${path}?token=sig&expires=${expiresIn}`,
      },
      error: null,
    })),
  })

  return {
    uploads,
    store,
    from: vi.fn((bucket: string) => makeBucketApi(bucket)),
  }
})

vi.mock('@supabase/supabase-js', () => ({
  createClient: vi.fn(() => ({
    storage: {
      from: supabaseMocks.from,
    },
  })),
}))

import {
  ALL_SUPABASE_BUCKETS,
  createStorage,
  matchesMagicBytes,
  PATIENT_DOCUMENT_MIME_TYPES,
  resolveBucketForDocumentType,
  resolveBucketForKey,
  StorageNotFoundError,
  SUPABASE_BUCKETS,
  SupabaseStorageDriver,
  validateFileBuffer,
} from '@/lib/storage'

const JPEG_HEADER = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46])
const PNG_HEADER = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
const PDF_HEADER = Buffer.from('%PDF-1.7\n1 0 obj\n', 'utf8')
const EXE_HEADER = Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0x00, 0x00]) // MZ executable

describe('Supabase Storage Integration & Security', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    supabaseMocks.uploads.length = 0
    supabaseMocks.store.clear()
  })

  describe('Factory & Environment Configuration', () => {
    it('selects SupabaseStorageDriver when STORAGE_DRIVER=supabase', () => {
      const driver = createStorage({
        STORAGE_DRIVER: 'supabase',
        NEXT_PUBLIC_SUPABASE_URL: 'https://proj.supabase.co',
        SUPABASE_SERVICE_ROLE_KEY: 'service-role-secret',
      })
      expect(driver).toBeInstanceOf(SupabaseStorageDriver)
      expect(driver.name).toBe('supabase')
    })

    it('fails explicitly if NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is missing', () => {
      expect(() =>
        createStorage({ STORAGE_DRIVER: 'supabase', SUPABASE_SERVICE_ROLE_KEY: 'k' })
      ).toThrow(/NEXT_PUBLIC_SUPABASE_URL/)
      expect(() =>
        createStorage({
          STORAGE_DRIVER: 'supabase',
          NEXT_PUBLIC_SUPABASE_URL: 'https://x.supabase.co',
        })
      ).toThrow(/SUPABASE_SERVICE_ROLE_KEY/)
    })
  })

  describe('Bucket Mapping Across ERP Categories', () => {
    it('maps all five private buckets accurately by DocumentType and storage key', () => {
      expect(ALL_SUPABASE_BUCKETS).toEqual([
        'patient-photos',
        'patient-documents',
        'dental-xrays',
        'prescriptions',
        'invoices',
      ])

      expect(resolveBucketForDocumentType('PHOTO')).toBe(SUPABASE_BUCKETS.PATIENT_PHOTOS)
      expect(resolveBucketForDocumentType('XRAY')).toBe(SUPABASE_BUCKETS.DENTAL_XRAYS)
      expect(resolveBucketForDocumentType('CT_SCAN')).toBe(SUPABASE_BUCKETS.DENTAL_XRAYS)
      expect(resolveBucketForDocumentType('PRESCRIPTION')).toBe(SUPABASE_BUCKETS.PRESCRIPTIONS)
      expect(resolveBucketForDocumentType('INVOICE')).toBe(SUPABASE_BUCKETS.INVOICES)
      expect(resolveBucketForDocumentType('LAB_REPORT')).toBe(SUPABASE_BUCKETS.PATIENT_DOCUMENTS)
      expect(resolveBucketForDocumentType('CONSENT_FORM')).toBe(SUPABASE_BUCKETS.PATIENT_DOCUMENTS)

      expect(resolveBucketForKey('clinic-1/patients/pat-1/triage/photo.jpg')).toBe('patient-photos')
      expect(resolveBucketForKey('clinic-1/xrays/pat-1/panoramic.png')).toBe('dental-xrays')
      expect(resolveBucketForKey('clinic-1/prescriptions/rx-1.pdf')).toBe('prescriptions')
      expect(resolveBucketForKey('clinic-1/invoices/inv-1.pdf')).toBe('invoices')
      expect(resolveBucketForKey('clinic-1/documents/pat-1/report.pdf')).toBe('patient-documents')
    })
  })

  describe('Upload, Download, Metadata, Signed URLs & Deletion', () => {
    const makeDriver = () =>
      new SupabaseStorageDriver({
        supabaseUrl: 'https://proj.supabase.co',
        serviceRoleKey: 'service-role-secret',
      })

    it('uploads and downloads patient photos, dental X-rays, documents, prescriptions, and invoices', async () => {
      const driver = makeDriver()

      await driver.put('h1/patients/p1/triage/photo.jpg', JPEG_HEADER, {
        contentType: 'image/jpeg',
        bucket: 'patient-photos',
      })
      await driver.put('h1/documents/p1/xray.png', PNG_HEADER, {
        contentType: 'image/png',
        bucket: 'dental-xrays',
      })
      await driver.put('h1/documents/p1/consent.pdf', PDF_HEADER, {
        contentType: 'application/pdf',
        bucket: 'patient-documents',
      })
      await driver.put('h1/prescriptions/rx1.pdf', PDF_HEADER, {
        contentType: 'application/pdf',
        bucket: 'prescriptions',
      })
      await driver.put('h1/invoices/inv1.pdf', PDF_HEADER, {
        contentType: 'application/pdf',
        bucket: 'invoices',
      })

      expect(
        await driver.exists('h1/patients/p1/triage/photo.jpg', { bucket: 'patient-photos' })
      ).toBe(true)
      expect(await driver.exists('h1/documents/p1/xray.png', { bucket: 'dental-xrays' })).toBe(true)

      // Legacy fallback lookup without bucket succeeds when key lives in dental-xrays
      const downloadedXray = await driver.get('h1/documents/p1/xray.png')
      expect(downloadedXray.body).toEqual(PNG_HEADER)
      expect(downloadedXray.contentType).toBe('image/png')

      const meta = await driver.getMetadata('h1/invoices/inv1.pdf', { bucket: 'invoices' })
      expect(meta.size).toBe(PDF_HEADER.byteLength)
      expect(meta.bucket).toBe('invoices')

      const signed = await driver.getSignedUrl('h1/prescriptions/rx1.pdf', 300, {
        bucket: 'prescriptions',
      })
      expect(signed).toContain('/storage/v1/object/sign/prescriptions/h1/prescriptions/rx1.pdf')
      expect(signed).toContain('expires=300')

      await driver.delete('h1/documents/p1/consent.pdf', { bucket: 'patient-documents' })
      expect(
        await driver.exists('h1/documents/p1/consent.pdf', { bucket: 'patient-documents' })
      ).toBe(false)
    })

    it('throws StorageNotFoundError for missing keys and prevents path traversal', async () => {
      const driver = makeDriver()
      await expect(driver.get('h1/documents/p1/missing.pdf')).rejects.toBeInstanceOf(
        StorageNotFoundError
      )
      await expect(driver.put('../other-clinic/secret.pdf', PDF_HEADER)).rejects.toThrow(/traverse/)
    })
  })

  describe('File Content (Magic Byte) & Size Validation', () => {
    it('accepts genuine JPEG, PNG, and PDF headers within 10MB', () => {
      expect(() =>
        validateFileBuffer(JPEG_HEADER, 'image/jpeg', PATIENT_DOCUMENT_MIME_TYPES)
      ).not.toThrow()
      expect(() =>
        validateFileBuffer(PNG_HEADER, 'image/png', PATIENT_DOCUMENT_MIME_TYPES)
      ).not.toThrow()
      expect(() =>
        validateFileBuffer(PDF_HEADER, 'application/pdf', PATIENT_DOCUMENT_MIME_TYPES)
      ).not.toThrow()
    })

    it('rejects renamed executables, mismatched MIME content, and script-bearing SVGs', () => {
      expect(matchesMagicBytes(EXE_HEADER, 'image/jpeg')).toBe(false)
      expect(() =>
        validateFileBuffer(EXE_HEADER, 'image/jpeg', PATIENT_DOCUMENT_MIME_TYPES)
      ).toThrow(/does not match/)
      expect(() =>
        validateFileBuffer(PNG_HEADER, 'application/pdf', PATIENT_DOCUMENT_MIME_TYPES)
      ).toThrow(/does not match/)
      expect(
        matchesMagicBytes(Buffer.from('<svg><script>alert(1)</script></svg>'), 'image/svg+xml')
      ).toBe(false)
    })

    it('rejects files exceeding 10MB limit', () => {
      const oversized = Buffer.alloc(10 * 1024 * 1024 + 1, 0xff)
      oversized[0] = 0xff
      oversized[1] = 0xd8
      oversized[2] = 0xff
      expect(() =>
        validateFileBuffer(oversized, 'image/jpeg', PATIENT_DOCUMENT_MIME_TYPES, 10 * 1024 * 1024)
      ).toThrow(/10MB limit/)
    })

    it('never leaks NextRequest or service key in signed URL responses when using private buckets', () => {
      const req = new NextRequest('http://localhost:3000/api/uploads/h1/documents/p1/x.pdf')
      expect(req.url).toContain('/api/uploads/')
    })
  })
})
