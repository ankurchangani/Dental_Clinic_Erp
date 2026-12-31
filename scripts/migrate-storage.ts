/**
 * Migrate existing local `uploads` files into Supabase Storage (or S3-compatible
 * object storage) safely and idempotently.
 *
 *   npm run storage:migrate -- --dry-run
 *   npm run storage:migrate
 *   npm run storage:migrate -- --target=s3 --dry-run
 *
 * Never deletes or modifies original local files. Updates existing Prisma
 * Document / StaffDocument metadata (`bucketName` and canonical `filePath`) only
 * after an upload has succeeded and been verified.
 */

import 'dotenv/config'
import { readdir, readFile, stat } from 'fs/promises'
import path from 'path'

import {
  contentTypeFor,
  createStorage,
  getMaxFileSize,
  InvalidStorageKeyError,
  matchesMagicBytes,
  resolveBucketForDocumentType,
  resolveBucketForKey,
  SUPABASE_BUCKETS,
  toStorageKey,
  type SupabaseBucket,
  type StorageDriver,
} from '../lib/storage'

interface Options {
  dryRun: boolean
  overwrite: boolean
  targetKind: 'supabase' | 's3'
  root: string
}

interface DiscoveredFile {
  relative: string
  absolute: string
  key: string
  bucket: SupabaseBucket
  size: number
  contentType: string
  ambiguousReason?: string
  invalidReason?: string
  documentId?: string
  staffDocumentId?: string
}

function parseArgs(argv: string[]): Options {
  const targetArg = argv
    .find((a) => a.startsWith('--target='))
    ?.split('=')[1]
    ?.toLowerCase()
  const inferredTarget =
    targetArg === 's3'
      ? 's3'
      : targetArg === 'supabase'
        ? 'supabase'
        : process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY
          ? 'supabase'
          : 's3'

  return {
    dryRun: argv.includes('--dry-run'),
    overwrite: argv.includes('--overwrite'),
    targetKind: inferredTarget,
    root: path.resolve(process.cwd(), process.env.UPLOAD_DIR?.trim() || 'uploads'),
  }
}

/** Walk `dir`, returning relative POSIX paths. Ignores `.gitkeep` and symlinks. */
async function walk(dir: string, prefix = ''): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true })
  const files: string[] = []

  for (const entry of entries) {
    if (entry.name === '.gitkeep') continue
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name

    if (entry.isDirectory()) {
      files.push(...(await walk(path.join(dir, entry.name), relative)))
    } else if (entry.isFile()) {
      files.push(relative)
    }
  }

  return files
}

function humanBytes(bytes: number): string {
  const units = ['B', 'KB', 'MB', 'GB']
  let value = bytes
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit++
  }
  return `${value.toFixed(unit === 0 ? 0 : 1)} ${units[unit]}`
}

async function resolveDatabaseMetadata() {
  if (!process.env.DATABASE_URL) return null
  try {
    const { prisma } = await import('../lib/prisma')
    const [documents, staffDocuments] = await Promise.all([
      prisma.document.findMany({
        select: { id: true, filePath: true, documentType: true, bucketName: true },
      }),
      prisma.staffDocument.findMany({
        select: { id: true, filePath: true, bucketName: true },
      }),
    ])
    const docByKey = new Map<string, (typeof documents)[number]>()
    for (const d of documents) {
      try {
        docByKey.set(toStorageKey(d.filePath), d)
      } catch {
        // Ignore corrupt legacy paths in index map
      }
    }
    const staffByKey = new Map<string, (typeof staffDocuments)[number]>()
    for (const s of staffDocuments) {
      try {
        staffByKey.set(toStorageKey(s.filePath), s)
      } catch {
        // Ignore corrupt legacy paths
      }
    }
    return { prisma, docByKey, staffByKey }
  } catch (err) {
    console.warn(`DB metadata lookup skipped: ${(err as Error).message}`)
    return null
  }
}

function inferBucketWithConfidence(
  key: string,
  docRecord?: { id: string; documentType: string; bucketName: string | null }
): { bucket: SupabaseBucket; ambiguousReason?: string } {
  if (docRecord?.bucketName) {
    return { bucket: docRecord.bucketName as SupabaseBucket }
  }
  if (docRecord?.documentType) {
    return { bucket: resolveBucketForDocumentType(docRecord.documentType) }
  }

  const parts = key.split('/')
  if (parts.length < 2) {
    return {
      bucket: SUPABASE_BUCKETS.PATIENT_DOCUMENTS,
      ambiguousReason: 'Path lacks clinic/category structure; manual mapping required',
    }
  }

  // Known canonical folders: patients/*/triage, documents/*, xrays/*, prescriptions/*, invoices/*, staff/*, imports/*, logo.*
  const second = parts[1].toLowerCase()
  if (
    second === 'documents' ||
    second === 'patients' ||
    second === 'xrays' ||
    second === 'scans' ||
    second === 'prescriptions' ||
    second === 'invoices' ||
    second === 'staff' ||
    second === 'imports' ||
    second.startsWith('logo.')
  ) {
    return { bucket: resolveBucketForKey(key) }
  }

  return {
    bucket: resolveBucketForKey(key),
    ambiguousReason: `Unrecognized folder segment "${parts[1]}"; confirm target bucket before migrating`,
  }
}

async function main() {
  const options = parseArgs(process.argv.slice(2))

  let target: StorageDriver
  try {
    target = createStorage({ ...process.env, STORAGE_DRIVER: options.targetKind })
  } catch (err) {
    console.error(`Cannot initialize ${options.targetKind} driver: ${(err as Error).message}`)
    process.exit(1)
  }

  console.log(`Source : ${options.root}`)
  console.log(
    `Target : ${options.targetKind === 'supabase' ? `Supabase Storage (${process.env.NEXT_PUBLIC_SUPABASE_URL})` : `S3 (${process.env.S3_BUCKET})`}`
  )
  console.log(
    `Mode   : ${options.dryRun ? 'DRY RUN (read-only)' : 'LIVE MIGRATION (non-destructive)'}\n`
  )

  let rawFiles: string[]
  try {
    rawFiles = await walk(options.root)
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      console.log('No uploads directory found — 0 local files to migrate.')
      return
    }
    throw err
  }

  if (rawFiles.length === 0) {
    console.log('Uploads directory is empty (0 files discovered) — nothing to migrate.')
    return
  }

  const db = await resolveDatabaseMetadata()
  const maxBytes = getMaxFileSize()

  const discovered: DiscoveredFile[] = []
  const invalidFiles: Array<{ path: string; reason: string }> = []
  const categoryTotals: Record<string, number> = {}
  let totalBytes = 0

  for (const relative of rawFiles) {
    const absolute = path.join(options.root, ...relative.split('/'))
    const fileStat = await stat(absolute)
    totalBytes += fileStat.size

    let key: string
    try {
      key = toStorageKey(relative)
    } catch (err) {
      if (err instanceof InvalidStorageKeyError) {
        invalidFiles.push({ path: relative, reason: err.message })
        continue
      }
      throw err
    }

    const contentType = contentTypeFor(key)
    if (contentType === 'application/octet-stream') {
      invalidFiles.push({ path: relative, reason: 'Unsupported or unknown file extension' })
      continue
    }

    if (fileStat.size === 0 || fileStat.size > maxBytes) {
      invalidFiles.push({
        path: relative,
        reason:
          fileStat.size === 0
            ? 'File is empty (0 bytes)'
            : `File exceeds MAX_FILE_SIZE (${humanBytes(maxBytes)})`,
      })
      continue
    }

    const headerBuf = await readFile(absolute)
    if (!matchesMagicBytes(headerBuf, contentType)) {
      invalidFiles.push({
        path: relative,
        reason: `File content signature does not match ${contentType}`,
      })
      continue
    }

    const docRecord = db?.docByKey.get(key)
    const staffRecord = db?.staffByKey.get(key)
    const { bucket, ambiguousReason } = staffRecord
      ? { bucket: SUPABASE_BUCKETS.PATIENT_DOCUMENTS, ambiguousReason: undefined }
      : inferBucketWithConfidence(key, docRecord)

    if (ambiguousReason) {
      invalidFiles.push({ path: relative, reason: ambiguousReason })
      continue
    }

    categoryTotals[bucket] = (categoryTotals[bucket] || 0) + 1
    discovered.push({
      relative,
      absolute,
      key,
      bucket,
      size: fileStat.size,
      contentType,
      documentId: docRecord?.id,
      staffDocumentId: staffRecord?.id,
    })
  }

  console.log('--- DISCOVERY REPORT ---')
  console.log(`Total files discovered     : ${rawFiles.length}`)
  console.log(`Total storage size         : ${humanBytes(totalBytes)} (${totalBytes} bytes)`)
  console.log(`Files ready for migration  : ${discovered.length}`)
  console.log(`Invalid / ambiguous files  : ${invalidFiles.length}`)
  console.log('Category breakdown:')
  for (const [bucket, count] of Object.entries(categoryTotals)) {
    console.log(`  - ${bucket}: ${count}`)
  }

  if (invalidFiles.length > 0) {
    console.log('\nSkipped invalid/ambiguous files:')
    for (const item of invalidFiles) {
      console.log(`  - ${item.path}: ${item.reason}`)
    }
  }

  if (options.dryRun) {
    for (const item of discovered) {
      console.log(`would copy [${item.bucket}] ${item.key} (${humanBytes(item.size)})`)
    }
    if (db) await db.prisma.$disconnect()
    return
  }

  let copied = 0
  let skipped = 0
  let failed = 0
  const failures: string[] = []

  for (const item of discovered) {
    try {
      const readOpts = options.targetKind === 'supabase' ? { bucket: item.bucket } : undefined
      if (!options.overwrite && (await target.exists(item.key, readOpts))) {
        skipped++
        continue
      }

      const body = await readFile(item.absolute)
      await target.put(item.key, body, {
        contentType: item.contentType,
        ...(options.targetKind === 'supabase' ? { bucket: item.bucket } : {}),
        metadata: { originalRelativePath: item.relative },
      })

      const verified = await target.get(item.key, readOpts)
      if (verified.size !== body.byteLength) {
        failures.push(
          `size mismatch [${item.bucket}] ${item.key}: local=${body.byteLength}, remote=${verified.size}`
        )
        failed++
        continue
      }

      if (db && item.documentId) {
        await db.prisma.document.update({
          where: { id: item.documentId },
          data: { bucketName: item.bucket, filePath: item.key },
        })
      } else if (db && item.staffDocumentId) {
        await db.prisma.staffDocument.update({
          where: { id: item.staffDocumentId },
          data: { bucketName: item.bucket, filePath: item.key },
        })
      }

      copied++
      console.log(`migrated [${item.bucket}] ${item.key} (${humanBytes(body.byteLength)})`)
    } catch (err) {
      failures.push(`failed [${item.bucket}] ${item.key}: ${(err as Error).message}`)
      failed++
    }
  }

  if (db) await db.prisma.$disconnect()

  console.log('\n--- MIGRATION SUMMARY ---')
  console.log(`Migrated : ${copied}`)
  console.log(`Skipped  : ${skipped} (already uploaded)`)
  console.log(`Failed   : ${failed}`)

  if (failures.length > 0) {
    console.error('\nFailures:')
    for (const f of failures) console.error(`  ${f}`)
    process.exit(1)
  }

  console.log('\nDone. Original local files in uploads/ were NOT deleted or modified.')
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
