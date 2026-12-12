import { randomUUID } from 'node:crypto'
import { putPrivateObject } from './object-storage'

export const MAX_EVENT_IMAGE_BYTES = 5 * 1024 * 1024

export type EventImageMime = 'image/jpeg' | 'image/png' | 'image/webp'

export interface StoredEventImage {
  key: string
  mimeType: EventImageMime
  sizeBytes: number
  updatedAt: Date
}

export class EventImageValidationError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 413 | 415,
  ) {
    super(message)
    this.name = 'EventImageValidationError'
  }
}

function detectImageMime(bytes: Uint8Array): EventImageMime | null {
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

function extensionMatchesMime(fileName: string, mimeType: EventImageMime): boolean {
  const extension = fileName.toLowerCase().split('.').pop()
  if (mimeType === 'image/jpeg') return extension === 'jpg' || extension === 'jpeg'
  if (mimeType === 'image/png') return extension === 'png'
  return extension === 'webp'
}

export async function storeEventImage(masjidId: string, file: File): Promise<StoredEventImage> {
  if (file.size < 1) throw new EventImageValidationError('Choose a non-empty image file.', 400)
  if (file.size > MAX_EVENT_IMAGE_BYTES) {
    throw new EventImageValidationError('Event images must be 5 MB or smaller.', 413)
  }

  const bytes = new Uint8Array(await file.arrayBuffer())
  const mimeType = detectImageMime(bytes)
  if (!mimeType || !extensionMatchesMime(file.name, mimeType) || (file.type && file.type !== mimeType)) {
    throw new EventImageValidationError('Choose a valid JPEG, PNG, or WebP image.', 415)
  }

  const extension = mimeType === 'image/jpeg' ? 'jpg' : mimeType.split('/')[1]
  const key = `events/${masjidId}/${randomUUID()}.${extension}`
  await putPrivateObject({ key, body: bytes, contentType: mimeType })

  return {
    key,
    mimeType,
    sizeBytes: bytes.byteLength,
    updatedAt: new Date(),
  }
}

export function toPublicEvent<T extends {
  id: string
  imageKey: string | null
  imageMimeType: string | null
  imageSizeBytes: number | null
  imageUpdatedAt: Date | null
}>(event: T) {
  const { imageKey, imageMimeType: _imageMimeType, imageSizeBytes: _imageSizeBytes, imageUpdatedAt, ...publicEvent } = event
  return {
    ...publicEvent,
    imageUrl: imageKey ? `/api/v1/events/${event.id}/image?v=${imageUpdatedAt?.getTime() ?? 0}` : null,
  }
}
