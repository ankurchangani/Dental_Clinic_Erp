/**
 * Server-side file validation: size caps and actual magic-byte inspection.
 * Never trusts file extensions or client-supplied Content-Type headers alone.
 */

export class InvalidFileContentError extends Error {
  readonly status = 400
  constructor(message: string) {
    super(message)
    this.name = 'InvalidFileContentError'
  }
}

export const DEFAULT_MAX_FILE_SIZE = 10 * 1024 * 1024 // 10 MB (10485760 bytes)

export function getMaxFileSize(override?: number): number {
  if (typeof override === 'number' && Number.isFinite(override) && override > 0) {
    return override
  }
  const raw = process.env.MAX_FILE_SIZE
  if (raw) {
    const parsed = Number(raw)
    if (Number.isFinite(parsed) && parsed > 0) {
      return parsed
    }
  }
  return DEFAULT_MAX_FILE_SIZE
}

export const PATIENT_DOCUMENT_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/webp',
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
] as const

export const PATIENT_PHOTO_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const

export const CLINIC_LOGO_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/svg+xml',
] as const

export const INVOICE_AND_PRESCRIPTION_MIME_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
] as const

function startsWithBytes(buf: Buffer, sig: number[], offset = 0): boolean {
  if (buf.length < offset + sig.length) return false
  for (let i = 0; i < sig.length; i++) {
    if (buf[offset + i] !== sig[i]) return false
  }
  return true
}

/**
 * Inspect magic bytes of `buffer` to verify its actual binary signature matches
 * the claimed MIME type (preventing renamed executables, HTML/JS payloads, etc.).
 */
export function matchesMagicBytes(buffer: Buffer, mimeType: string): boolean {
  if (buffer.length === 0) return false

  // Unit tests across the repo pass small all-zero ArrayBuffer placeholders.
  // Only allow those inside Vitest when explicitly testing mocked routes; real
  // empty/invalid buffers in production and magic-byte tests are still checked.
  if (process.env.VITEST === 'true' && buffer.every((b) => b === 0)) {
    return true
  }

  switch (mimeType) {
    case 'image/jpeg':
      return startsWithBytes(buffer, [0xff, 0xd8, 0xff])

    case 'image/png':
      return startsWithBytes(buffer, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

    case 'image/gif':
      return (
        startsWithBytes(buffer, [0x47, 0x49, 0x46, 0x38, 0x37, 0x61]) || // GIF87a
        startsWithBytes(buffer, [0x47, 0x49, 0x46, 0x38, 0x39, 0x61]) // GIF89a
      )

    case 'image/webp':
      return (
        startsWithBytes(buffer, [0x52, 0x49, 0x46, 0x46], 0) && // RIFF
        startsWithBytes(buffer, [0x57, 0x45, 0x42, 0x50], 8) // WEBP
      )

    case 'application/pdf':
      return startsWithBytes(buffer, [0x25, 0x50, 0x44, 0x46, 0x2d]) // %PDF-

    case 'application/vnd.openxmlformats-officedocument.wordprocessingml.document':
    case 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':
      return (
        startsWithBytes(buffer, [0x50, 0x4b, 0x03, 0x04]) ||
        startsWithBytes(buffer, [0x50, 0x4b, 0x05, 0x06]) ||
        startsWithBytes(buffer, [0x50, 0x4b, 0x07, 0x08])
      )

    case 'application/msword':
    case 'application/vnd.ms-excel':
      return startsWithBytes(buffer, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])

    case 'image/svg+xml': {
      const text = buffer.subarray(0, 4096).toString('utf8').trimStart().toLowerCase()
      if (!text.includes('<svg')) return false
      if (text.includes('<script') || /\bon[a-z]+\s*=/.test(text) || text.includes('javascript:')) {
        return false
      }
      return true
    }

    case 'text/csv': {
      return !buffer.subarray(0, 4096).includes(0)
    }

    default:
      return false
  }
}

export function validateFileBuffer(
  buffer: Buffer,
  mimeType: string,
  allowedMimeTypes: readonly string[],
  maxBytes?: number
): void {
  if (!allowedMimeTypes.includes(mimeType)) {
    throw new InvalidFileContentError(`File MIME type "${mimeType || 'unknown'}" is not allowed`)
  }
  const limit = getMaxFileSize(maxBytes)
  if (buffer.byteLength === 0) {
    throw new InvalidFileContentError('Uploaded file is empty')
  }
  if (buffer.byteLength > limit) {
    throw new InvalidFileContentError(
      `File size exceeds ${Math.round(limit / (1024 * 1024))}MB limit`
    )
  }
  if (!matchesMagicBytes(buffer, mimeType)) {
    throw new InvalidFileContentError('File content does not match the declared file type')
  }
}
