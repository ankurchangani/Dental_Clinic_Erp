import { createClient, type SupabaseClient } from '@supabase/supabase-js'

import {
  ALL_SUPABASE_BUCKETS,
  isValidSupabaseBucket,
  resolveBucketForKey,
  type SupabaseBucket,
} from './buckets'
import { contentTypeFor, toStorageKey } from './keys'
import {
  StorageNotFoundError,
  type PutOptions,
  type StorageDriver,
  type StorageMetadata,
  type StorageReadOptions,
  type StoredObject,
} from './types'

export interface SupabaseStorageOptions {
  supabaseUrl: string
  serviceRoleKey: string
  defaultBucket?: SupabaseBucket
}

function isSupabaseNotFound(
  err: { statusCode?: string | number; message?: string } | null | undefined
): boolean {
  if (!err) return false
  if (err.statusCode === '404' || err.statusCode === 404) return true
  const msg = (err.message || '').toLowerCase()
  return msg.includes('not found') || msg.includes('object not found') || msg.includes('nosuchkey')
}

/**
 * Supabase Storage driver using private buckets and server-side service role credentials.
 * Never exposed to client components.
 */
export class SupabaseStorageDriver implements StorageDriver {
  readonly name = 'supabase' as const

  private readonly supabaseUrl: string
  private readonly serviceRoleKey: string
  private readonly defaultBucket?: SupabaseBucket
  private client: SupabaseClient | null = null

  constructor(options: SupabaseStorageOptions) {
    if (!options.supabaseUrl) {
      throw new Error('NEXT_PUBLIC_SUPABASE_URL is required when STORAGE_DRIVER=supabase')
    }
    if (!options.serviceRoleKey) {
      throw new Error('SUPABASE_SERVICE_ROLE_KEY is required when STORAGE_DRIVER=supabase')
    }

    this.supabaseUrl = options.supabaseUrl.trim()
    this.serviceRoleKey = options.serviceRoleKey.trim()
    this.defaultBucket = options.defaultBucket
  }

  private getClient(): SupabaseClient {
    if (!this.client) {
      this.client = createClient(this.supabaseUrl, this.serviceRoleKey, {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
      })
    }
    return this.client
  }

  private resolveBucket(key: string, explicit?: string): SupabaseBucket {
    if (isValidSupabaseBucket(explicit)) {
      return explicit
    }
    return resolveBucketForKey(key) || this.defaultBucket || 'patient-documents'
  }

  private candidateBuckets(key: string, explicit?: string): SupabaseBucket[] {
    if (isValidSupabaseBucket(explicit)) {
      return [explicit]
    }
    const primary = resolveBucketForKey(key)
    // Legacy paths written as `{hospitalId}/documents/{patientId}/{file}` may
    // live in a category-specific bucket (e.g. dental-xrays or patient-photos),
    // so check primary first and fall back cleanly if absent.
    return [primary, ...ALL_SUPABASE_BUCKETS.filter((b) => b !== primary)]
  }

  async put(key: string, body: Buffer, options: PutOptions = {}): Promise<void> {
    const safeKey = toStorageKey(key)
    const bucket = this.resolveBucket(safeKey, options.bucket)
    const contentType = options.contentType || contentTypeFor(safeKey)

    const { error } = await this.getClient()
      .storage.from(bucket)
      .upload(safeKey, body, {
        contentType,
        upsert: true,
        ...(options.metadata ? { metadata: options.metadata } : {}),
      })

    if (error) {
      throw new Error(`Supabase upload failed (${bucket}/${safeKey}): ${error.message}`)
    }
  }

  async get(key: string, options: StorageReadOptions = {}): Promise<StoredObject> {
    const safeKey = toStorageKey(key)
    const buckets = this.candidateBuckets(safeKey, options.bucket)

    for (const bucket of buckets) {
      const { data, error } = await this.getClient().storage.from(bucket).download(safeKey)
      if (data && !error) {
        const arrayBuf = await data.arrayBuffer()
        const body = Buffer.from(arrayBuf)
        return {
          body,
          contentType:
            data.type && data.type !== 'application/octet-stream'
              ? data.type
              : contentTypeFor(safeKey),
          size: body.byteLength,
        }
      }

      if (error && !isSupabaseNotFound(error as any)) {
        // When an explicit bucket was provided, surface real storage errors immediately.
        if (options.bucket) {
          throw new Error(`Supabase download failed (${bucket}/${safeKey}): ${error.message}`)
        }
      }
    }

    throw new StorageNotFoundError(key)
  }

  async delete(key: string, options: StorageReadOptions = {}): Promise<void> {
    const safeKey = toStorageKey(key)
    const buckets = options.bucket
      ? [this.resolveBucket(safeKey, options.bucket)]
      : this.candidateBuckets(safeKey)

    for (const bucket of buckets) {
      const { error } = await this.getClient().storage.from(bucket).remove([safeKey])
      if (error && !isSupabaseNotFound(error as any)) {
        throw new Error(`Supabase delete failed (${bucket}/${safeKey}): ${error.message}`)
      }
    }
  }

  async exists(key: string, options: StorageReadOptions = {}): Promise<boolean> {
    const safeKey = toStorageKey(key)
    const buckets = options.bucket
      ? [this.resolveBucket(safeKey, options.bucket)]
      : this.candidateBuckets(safeKey)

    for (const bucket of buckets) {
      const { data, error } = await this.getClient().storage.from(bucket).exists(safeKey)
      if (!error && data) return true
      if (error && !isSupabaseNotFound(error as any)) {
        throw new Error(`Supabase exists check failed (${bucket}/${safeKey}): ${error.message}`)
      }
    }
    return false
  }

  async getMetadata(key: string, options: StorageReadOptions = {}): Promise<StorageMetadata> {
    const safeKey = toStorageKey(key)
    const buckets = this.candidateBuckets(safeKey, options.bucket)

    for (const bucket of buckets) {
      const { data, error } = await this.getClient().storage.from(bucket).info(safeKey)
      if (!error && data) {
        return {
          contentType: data.contentType || contentTypeFor(safeKey),
          size: typeof data.size === 'number' ? data.size : 0,
          lastModified: data.lastModified || data.updatedAt || data.createdAt,
          bucket,
        }
      }
    }

    throw new StorageNotFoundError(key)
  }

  async getSignedUrl(
    key: string,
    expiresInSeconds = 300,
    options: StorageReadOptions = {}
  ): Promise<string> {
    const safeKey = toStorageKey(key)
    let bucket = this.resolveBucket(safeKey, options.bucket)

    // If no explicit bucket was given and primary doesn't hold the object, locate it.
    if (!options.bucket) {
      for (const candidate of this.candidateBuckets(safeKey)) {
        const { data } = await this.getClient().storage.from(candidate).exists(safeKey)
        if (data) {
          bucket = candidate
          break
        }
      }
    }

    const { data, error } = await this.getClient()
      .storage.from(bucket)
      .createSignedUrl(safeKey, expiresInSeconds)

    if (error || !data?.signedUrl) {
      throw new Error(
        `Supabase signed URL failed (${bucket}/${safeKey}): ${error?.message || 'empty URL'}`
      )
    }

    return data.signedUrl
  }
}
