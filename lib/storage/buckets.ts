/**
 * Supabase Storage bucket names and deterministic category mapping.
 *
 * All five buckets are private and tenant-isolated by key prefix:
 *   {hospitalId}/{...rest}
 *
 * Kept free of Node built-ins so client components and migration scripts can
 * share the exact same bucket routing.
 */
export const SUPABASE_BUCKETS = {
  PATIENT_PHOTOS: 'patient-photos',
  PATIENT_DOCUMENTS: 'patient-documents',
  DENTAL_XRAYS: 'dental-xrays',
  PRESCRIPTIONS: 'prescriptions',
  INVOICES: 'invoices',
} as const

export type SupabaseBucket = (typeof SUPABASE_BUCKETS)[keyof typeof SUPABASE_BUCKETS]

export const ALL_SUPABASE_BUCKETS: readonly SupabaseBucket[] = [
  SUPABASE_BUCKETS.PATIENT_PHOTOS,
  SUPABASE_BUCKETS.PATIENT_DOCUMENTS,
  SUPABASE_BUCKETS.DENTAL_XRAYS,
  SUPABASE_BUCKETS.PRESCRIPTIONS,
  SUPABASE_BUCKETS.INVOICES,
]

const BUCKET_SET = new Set<string>(ALL_SUPABASE_BUCKETS)

export function isValidSupabaseBucket(value: string | null | undefined): value is SupabaseBucket {
  return Boolean(value && BUCKET_SET.has(value))
}

/**
 * Map a Prisma `DocumentType` (or upload category) to its dedicated Supabase bucket.
 */
export function resolveBucketForDocumentType(documentType?: string | null): SupabaseBucket {
  const normalized = (documentType || '').trim().toUpperCase()
  switch (normalized) {
    case 'PHOTO':
      return SUPABASE_BUCKETS.PATIENT_PHOTOS
    case 'XRAY':
    case 'CT_SCAN':
      return SUPABASE_BUCKETS.DENTAL_XRAYS
    case 'PRESCRIPTION':
      return SUPABASE_BUCKETS.PRESCRIPTIONS
    case 'INVOICE':
      return SUPABASE_BUCKETS.INVOICES
    case 'CONSENT_FORM':
    case 'LAB_REPORT':
    case 'INSURANCE':
    case 'ID_PROOF':
    case 'OTHER':
    default:
      return SUPABASE_BUCKETS.PATIENT_DOCUMENTS
  }
}

/**
 * Derive a bucket from a canonical storage key when an explicit bucket was not
 * stored alongside the row (e.g., triage photos, legacy local paths, or direct
 * key lookups).
 */
export function resolveBucketForKey(key: string): SupabaseBucket {
  const normalized = key
    .replace(/\\/g, '/')
    .replace(/^\/+/, '')
    .replace(/^uploads\//, '')
    .toLowerCase()
  const segments = normalized.split('/')

  if (
    segments.includes('triage') ||
    segments.includes('photos') ||
    segments.includes('patient-photos')
  ) {
    return SUPABASE_BUCKETS.PATIENT_PHOTOS
  }

  if (
    segments.includes('xrays') ||
    segments.includes('xray') ||
    segments.includes('scans') ||
    segments.includes('ct-scans') ||
    segments.includes('dental-xrays')
  ) {
    return SUPABASE_BUCKETS.DENTAL_XRAYS
  }

  if (segments.includes('prescriptions') || segments.includes('prescription')) {
    return SUPABASE_BUCKETS.PRESCRIPTIONS
  }

  if (segments.includes('invoices') || segments.includes('invoice')) {
    return SUPABASE_BUCKETS.INVOICES
  }

  return SUPABASE_BUCKETS.PATIENT_DOCUMENTS
}
