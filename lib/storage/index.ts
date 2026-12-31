import { LocalStorageDriver } from './local'
import { S3StorageDriver } from './s3'
import { SupabaseStorageDriver } from './supabase'
import type { StorageDriver } from './types'

export {
  buildStorageKey,
  contentTypeFor,
  InvalidStorageKeyError,
  keyBelongsToHospital,
  toStorageKey,
  uploadUrl,
} from './keys'
export {
  ALL_SUPABASE_BUCKETS,
  isValidSupabaseBucket,
  resolveBucketForDocumentType,
  resolveBucketForKey,
  SUPABASE_BUCKETS,
  type SupabaseBucket,
} from './buckets'
export {
  CLINIC_LOGO_MIME_TYPES,
  DEFAULT_MAX_FILE_SIZE,
  getMaxFileSize,
  InvalidFileContentError,
  INVOICE_AND_PRESCRIPTION_MIME_TYPES,
  matchesMagicBytes,
  PATIENT_DOCUMENT_MIME_TYPES,
  PATIENT_PHOTO_MIME_TYPES,
  validateFileBuffer,
} from './validation'
export { StorageNotFoundError } from './types'
export type {
  PutOptions,
  StorageDriver,
  StorageMetadata,
  StorageReadOptions,
  StoredObject,
} from './types'
export { LocalStorageDriver } from './local'
export { S3StorageDriver } from './s3'
export { SupabaseStorageDriver } from './supabase'

type Env = Record<string, string | undefined>

function isTruthy(value: string | undefined): boolean {
  if (!value) return false
  const v = value.trim().toLowerCase()
  return v === 'true' || v === '1' || v === 'yes'
}

/**
 * Build a driver from environment configuration.
 *
 * `STORAGE_DRIVER` defaults to `local`. Set `STORAGE_DRIVER="supabase"` to
 * route uploads/downloads to private Supabase Storage buckets, or `"s3"` for
 * S3-compatible object storage.
 */
export function createStorage(env: Env = process.env): StorageDriver {
  const driver = (env.STORAGE_DRIVER || 'local').trim().toLowerCase()

  switch (driver) {
    case 'local':
      return new LocalStorageDriver({ root: env.UPLOAD_DIR })

    case 's3':
      if (!env.S3_BUCKET) {
        // Fail at startup with the name of the missing variable rather than on
        // the first patient X-ray upload with a stack trace from the SDK.
        throw new Error('STORAGE_DRIVER=s3 requires S3_BUCKET to be set')
      }
      return new S3StorageDriver({
        bucket: env.S3_BUCKET,
        region: env.S3_REGION,
        endpoint: env.S3_ENDPOINT,
        accessKeyId: env.S3_ACCESS_KEY,
        secretAccessKey: env.S3_SECRET_KEY,
        forcePathStyle: isTruthy(env.S3_FORCE_PATH_STYLE),
      })

    case 'supabase':
      if (!env.NEXT_PUBLIC_SUPABASE_URL && !env.SUPABASE_URL) {
        throw new Error('STORAGE_DRIVER=supabase requires NEXT_PUBLIC_SUPABASE_URL to be set')
      }
      if (!env.SUPABASE_SERVICE_ROLE_KEY) {
        throw new Error('STORAGE_DRIVER=supabase requires SUPABASE_SERVICE_ROLE_KEY to be set')
      }
      return new SupabaseStorageDriver({
        supabaseUrl: (env.NEXT_PUBLIC_SUPABASE_URL || env.SUPABASE_URL)!,
        serviceRoleKey: env.SUPABASE_SERVICE_ROLE_KEY,
      })

    default:
      throw new Error(`Unknown STORAGE_DRIVER "${driver}" — expected "local", "s3", or "supabase"`)
  }
}

let cached: StorageDriver | null = null

/**
 * The driver for this process. Cached because constructing an S3 client per
 * request would throw away its connection pool, and because reading the
 * environment on every upload buys nothing.
 */
export function getStorage(): StorageDriver {
  if (!cached) {
    cached = createStorage()
  }
  return cached
}

/** Test seam. Nothing in the application should need this. */
export function resetStorage(): void {
  cached = null
}
