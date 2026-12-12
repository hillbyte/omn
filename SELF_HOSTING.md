# Self-hosting OMN

The API uses standard PostgreSQL, S3-compatible object storage, and Resend's HTTP API. No service credential belongs in source control or in browser code.

## Environment

Set these values in the environment that runs the API server:

| Variable | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | Yes | PostgreSQL connection string. The same URL format works with managed PostgreSQL providers and self-hosted PostgreSQL. |
| `SESSION_SECRET` | Yes in production | Secret used to sign and verify session tokens. Production startup rejects missing values and values shorter than 32 characters. |
| `S3_ENDPOINT` | Yes for uploads | S3-compatible endpoint, such as the account endpoint for Cloudflare R2. |
| `S3_BUCKET` | Yes for uploads | Bucket name. |
| `S3_REGION` | Yes for uploads | S3 region; Cloudflare R2 uses `auto`. |
| `S3_ACCESS_KEY` | Yes for uploads | S3-compatible access key. |
| `S3_SECRET_KEY` | Yes for uploads | S3-compatible secret key. |
| `S3_PUBLIC_URL` | Optional | Public base URL for public assets only. Never use it to serve verification documents. |
| `RESEND_API_KEY` | Yes for email | Resend API key. |
| `EMAIL_FROM` | Yes for email | Verified sender address in Resend. |
| `PORT` | No | API listen port; defaults to `8080`. |
| `NODE_ENV` | No | Runtime mode; defaults to `development`. |

The S3 client uses the configured endpoint and credentials directly. Keep the R2 bucket private. Verification documents and event images are stored under private object keys; the database keeps the object key and file metadata, not the bytes. Authorized manager and MFA-verified admin sessions retrieve verification files through the API, which checks access before reading from storage. Public event images are served through an event-specific API route that only reads the image currently attached to an active event; do not expose the bucket's public URL for this bucket.

The manager document upload can still succeed when Resend is not configured. In that case the receipt email is not sent and the API logs the missing configuration. The email sender reports exactly which environment variable names are missing when a caller attempts delivery.

## Database setup

Configure `DATABASE_URL` for the PostgreSQL provider on the target infrastructure, then run the Drizzle schema push from the project root:

```sh
pnpm --filter @workspace/db run push
```

For deployment outside Replit, start the API with `PORT` set by the host and run the web artifact as a static SvelteKit build. The app's database driver and S3 client do not require Replit-specific services.

## Credential handling

Store environment variables in the hosting provider's secret manager. Rotate credentials that have been pasted into chat, source code, logs, or issue trackers before deploying. Do not commit `.env` files.
