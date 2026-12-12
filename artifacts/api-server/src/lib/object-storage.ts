import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3'
import { config } from '../config'

export class ObjectStorageConfigurationError extends Error {
  constructor(missing: string[]) {
    super(`Private file storage is not configured. Missing: ${missing.join(', ')}.`)
    this.name = 'ObjectStorageConfigurationError'
  }
}

let client: S3Client | undefined

function getStorageConfig() {
  const missing = [
    !config.S3_ENDPOINT && 'S3_ENDPOINT',
    !config.S3_BUCKET && 'S3_BUCKET',
    !config.S3_ACCESS_KEY && 'S3_ACCESS_KEY',
    !config.S3_SECRET_KEY && 'S3_SECRET_KEY',
  ].filter((name): name is string => Boolean(name))

  if (missing.length > 0) throw new ObjectStorageConfigurationError(missing)

  return {
    endpoint: config.S3_ENDPOINT!,
    bucket: config.S3_BUCKET!,
    region: config.S3_REGION,
    accessKeyId: config.S3_ACCESS_KEY!,
    secretAccessKey: config.S3_SECRET_KEY!,
  }
}

function getClient(): S3Client {
  const storage = getStorageConfig()
  if (!client) {
    client = new S3Client({
      endpoint: storage.endpoint,
      region: storage.region,
      forcePathStyle: true,
      credentials: {
        accessKeyId: storage.accessKeyId,
        secretAccessKey: storage.secretAccessKey,
      },
    })
  }
  return client
}

export async function putPrivateObject(input: {
  key: string
  body: Uint8Array
  contentType: string
}): Promise<void> {
  const storage = getStorageConfig()
  await getClient().send(
    new PutObjectCommand({
      Bucket: storage.bucket,
      Key: input.key,
      Body: input.body,
      ContentType: input.contentType,
      CacheControl: 'private, no-store',
    }),
  )
}

export async function getPrivateObject(key: string): Promise<Uint8Array> {
  const storage = getStorageConfig()
  const result = await getClient().send(
    new GetObjectCommand({
      Bucket: storage.bucket,
      Key: key,
    }),
  )

  if (!result.Body) throw new Error('Stored document has no file body.')
  return result.Body.transformToByteArray()
}

export async function deletePrivateObject(key: string): Promise<void> {
  const storage = getStorageConfig()
  await getClient().send(
    new DeleteObjectCommand({
      Bucket: storage.bucket,
      Key: key,
    }),
  )
}
