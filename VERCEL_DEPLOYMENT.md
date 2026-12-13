# Deploy OMN on Vercel

This repository uses Vercel Services to deploy the SvelteKit site and Hono API together. The public site calls the API through the same-domain `/api` path, so no service binding is required. The design-only `mockup-sandbox` is intentionally not included in production.

## Services and routes

| Service | Root | Runtime | Public route |
| --- | --- | --- | --- |
| `omn-web` | `artifacts/omn-web` | SvelteKit static output in `dist/public` | `/` and other non-API paths |
| `api-server` | `artifacts/api-server` | Hono handler at `src/app.ts` | `/api/*` |

The API service receives the original `/api/...` path, which matches the app's existing routes. The `schedules` entry runs stale-claim cleanup every 15 minutes and calls an API route protected by `CRON_SECRET`.

In Vercel, import the repository at its root and select the **Services** application preset. Vercel Services is currently documented as a beta feature; confirm it is available for the account before relying on this deployment layout.

## Environment variables

Use `vercel.env.example` as a safe name-and-format reference. Enter actual values in Vercel's environment-variable settings for Production (and Preview only if using isolated preview credentials). Do not commit a populated `.env` file.

Required for the production API:

| Variable | What to provide |
| --- | --- |
| `DATABASE_URL` | Your PostgreSQL connection URL. Prefer the provider's pooled/TLS URL for serverless traffic. |
| `SESSION_SECRET` | Random secret of at least 32 characters; generate with `openssl rand -hex 32`. |
| `CRON_SECRET` | Separate random secret for the scheduled cleanup route; generate with `openssl rand -hex 32`. |
| `NODE_ENV` | `production`. |
| `ENABLE_DEMO_SEED` | `false`; never seed demo accounts into production. |
| `S3_ENDPOINT` | `https://<account-id>.r2.cloudflarestorage.com`. |
| `S3_BUCKET` | The private R2 bucket name. |
| `S3_REGION` | `auto` for Cloudflare R2. |
| `S3_ACCESS_KEY` | R2 access key scoped to the bucket. |
| `S3_SECRET_KEY` | Matching R2 secret key. |
| `RESEND_API_KEY` | Resend API key. |
| `EMAIL_FROM` | Sender address on a domain verified in Resend. |
| `DOMAIN` | Canonical HTTPS site origin for verification, password-reset, and volunteer invitation email links. |

Optional:

| Variable | What to provide |
| --- | --- |
| `CORS_ORIGINS` | Leave blank for the same-domain `/api` rewrite. If the API is called from another origin, use the full allowed site origin. |
| `S3_PUBLIC_URL` | Leave blank for the private shared bucket. Do not expose the bucket URL; private verification files and event images use API access checks. |
| `LAUNCHGOOD_CLIENT_ID` | Optional LaunchGood integration client ID. |
| `LAUNCHGOOD_CLIENT_SECRET` | Optional LaunchGood integration secret. |
| `LAUNCHGOOD_API_BASE_URL` | Optional; defaults to `https://api2.launchgood.com`. |
| `LAUNCHGOOD_SCOPES` | Optional read-only scopes; defaults to `campaigns:read`. |

`PORT`, `WEB_PORT`, and the Docker-only `POSTGRES_*` variables are not needed on Vercel. The web app does not need a public API URL because it uses relative `/api` requests.

## Prepare the providers

1. Create a PostgreSQL database and use its serverless-friendly pooled connection URL. Set `DATABASE_URL` securely, then run `pnpm --filter @workspace/db run push` once against that database before sending users to the site. Review schema changes before applying them.
2. Create a private R2 bucket and a key with only the bucket permissions OMN needs. Add the endpoint, bucket, region, and credentials above. Keep `S3_PUBLIC_URL` empty; this bucket also stores private verification documents.
3. Verify a sending domain in Resend, create an API key, and set `RESEND_API_KEY` plus `EMAIL_FROM`.
4. Set `DOMAIN` to the canonical public site origin, currently `https://openmasjidnetwork.ahb.dpdns.org`; use your custom domain here if you replace it.
5. Generate separate values for `SESSION_SECRET` and `CRON_SECRET`. Do not reuse the same value.
6. If the LaunchGood integration is enabled, add its two credentials as server-side Vercel environment variables. Never use public `VITE_`-prefixed names for secrets.

The app caps each uploaded file at 3 MiB. API request limits include a small multipart allowance, keeping uploads below Vercel Functions' default 4.5 MB request limit.

## Before inviting users

- Confirm the database schema was applied and the health endpoint responds at `/api/healthz`.
- Test registration, sign-in, event creation, image upload, private verification-document access, email delivery, and the scheduled claim cleanup.
- Production intentionally disables demo seeding and does not create a staff administrator account. Arrange a secure initial-admin bootstrap before relying on the admin console; do not enable demo seeding in production.
- Set the production domain in Vercel and verify that cookies, `/api` rewrites, and email links use that domain.

This guide configures the repository; it does not create your external database, R2 bucket, Resend account, or Vercel environment-variable values.
