import { randomUUID } from 'node:crypto'
import { putPrivateObject } from './object-storage'

export const MAX_MASJID_IMAGE_BYTES = 5 * 1024 * 1024

export type MasjidImageMime = 'image/jpeg' | 'image/png' | 'image/webp'

export interface StoredMasjidImage {
  key: string
  mimeType: MasjidImageMime
  sizeBytes: number
  updatedAt: Date
}

export class MasjidImageValidationError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 413 | 415,
  ) {
    super(message)
    this.name = 'MasjidImageValidationError'
  }
}

function detectImageMime(bytes: Uint8Array): MasjidImageMime | null {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg'

  const pngSignature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
  if (pngSignature.every((value, index) => bytes[index] === value)) return 'image/png'

  if (
    bytes.length >= 12 &&
    Buffer.from(bytes.subarray(0, 4)).toString('ascii') === 'RIFF' &&
    Buffer.from(bytes.subarray(8, 12)).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp'
  }

  return null
}

function extensionMatchesMime(fileName: string, mimeType: MasjidImageMime): boolean {
  const extension = fileName.toLowerCase().split('.').pop()
  if (mimeType === 'image/jpeg') return extension === 'jpg' || extension === 'jpeg'
  if (mimeType === 'image/png') return extension === 'png'
  return extension === 'webp'
}

export async function storeMasjidImage(masjidId: string, file: File): Promise<StoredMasjidImage> {
  if (file.size < 1) throw new MasjidImageValidationError('Choose a non-empty image file.', 400)
  if (file.size > MAX_MASJID_IMAGE_BYTES) {
    throw new MasjidImageValidationError('Profile images must be 5 MB or smaller.', 413)
  }

  const bytes = new Uint8Array(await file.arrayBuffer())
  const mimeType = detectImageMime(bytes)
  if (!mimeType || !extensionMatchesMime(file.name, mimeType) || (file.type && file.type !== mimeType)) {
    throw new MasjidImageValidationError('Choose a valid JPEG, PNG, or WebP image.', 415)
  }

  const extension = mimeType === 'image/jpeg' ? 'jpg' : mimeType.split('/')[1]
  const key = `masjid-images/${masjidId}/${randomUUID()}.${extension}`
  await putPrivateObject({ key, body: bytes, contentType: mimeType })

  return {
    key,
    mimeType,
    sizeBytes: bytes.byteLength,
    updatedAt: new Date(),
  }
}
