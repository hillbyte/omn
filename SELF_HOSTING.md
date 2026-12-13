# Self-hosting OMN

The API uses standard PostgreSQL, S3-compatible object storage, and Resend's HTTP API. No service credential belongs in source control or in browser code. New accounts require a country-aware phone number and email verification before sign-in; password recovery and volunteer invitations also send email links.

## Environment

Set these values in the environment that runs the API server:

| Variable                   | Required          | Purpose                                                                                                                         |
| -------------------------- | ----------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`             | Yes               | PostgreSQL connection string. The same URL format works with managed PostgreSQL providers and self-hosted PostgreSQL.           |
| `SESSION_SECRET`           | Yes in production | Secret used to sign and verify session tokens. Production startup rejects missing values and values shorter than 32 characters. |
| `S3_ENDPOINT`              | Yes for uploads   | S3-compatible endpoint, such as the account endpoint for Cloudflare R2.                                                         |
| `S3_BUCKET`                | Yes for uploads   | Bucket name.                                                                                                                    |
| `S3_REGION`                | Yes for uploads   | S3 region; Cloudflare R2 uses `auto`.                                                                                           |
| `S3_ACCESS_KEY`            | Yes for uploads   | S3-compatible access key.                                                                                                       |
| `S3_SECRET_KEY`            | Yes for uploads   | S3-compatible secret key.                                                                                                       |
| `S3_PUBLIC_URL`            | Leave blank       | OMN keeps this shared bucket private and serves images through the API.                                                         |
| `RESEND_API_KEY`           | Yes for email     | Resend API key.                                                                                                                 |
| `EMAIL_FROM`               | Yes for email     | Verified sender address in Resend.                                                                                              |
| `DOMAIN`                   | Yes for auth email | Canonical HTTPS site origin used for verification, password-reset, and volunteer invitation links.                              |
| `PORT`                     | No                | API listen port; defaults to `8080`.                                                                                            |
| `NODE_ENV`                 | No                | Runtime mode; defaults to `development`.                                                                                        |
| `CORS_ORIGINS`             | No                | Comma-separated browser origins allowed to call the API cross-origin. Same-origin proxy deployments can leave it empty.         |
| `ENABLE_DEMO_SEED`         | No                | Defaults to `false` in every environment. Set to `true` only for a dedicated demo database.                                     |
| `VITE_DEMO_MODE`           | No                | Frontend build flag that exposes public demo sign-in shortcuts; defaults to `false`.                                            |
| `LAUNCHGOOD_CLIENT_ID`     | Optional          | LaunchGood OAuth client ID for the server-side campaign integration.                                                            |
| `LAUNCHGOOD_CLIENT_SECRET` | Optional          | LaunchGood OAuth client secret. Keep it server-side.                                                                            |
| `LAUNCHGOOD_API_BASE_URL`  | No                | LaunchGood API URL; defaults to `https://api2.launchgood.com`.                                                                  |
| `LAUNCHGOOD_SCOPES`        | No                | Optional read-only LaunchGood scopes.                                                                                           |

The S3 client uses the configured endpoint and credentials directly. Keep the R2 bucket private. Verification documents and event images are stored under private object keys; the database keeps the object key and file metadata, not the bytes. Authorized manager and MFA-verified admin sessions retrieve verification files through the API, which checks access before reading from storage. Public event images are served through an event-specific API route that only reads the image currently attached to an active event; do not expose the bucket's public URL for this bucket.

Account verification, password reset, and volunteer invitations use Resend and absolute links based on `DOMAIN`. Set `DOMAIN` to the canonical public site origin (currently `https://openmasjidnetwork.ahbdesk.space`), with no path. The manager document upload can still succeed when Resend is not configured; its receipt email is skipped and the API logs the missing configuration.

## Database setup

Configure `DATABASE_URL` for the PostgreSQL provider on the target infrastructure, then run the Drizzle schema push from the project root:

```sh
pnpm --filter @workspace/db run push
```

## Docker Compose and Dokploy

The Compose setup runs the static SvelteKit site behind Nginx and the Hono API. PostgreSQL is external: Compose does not create a database container or volume. The API stays on the private Compose network; Nginx forwards `/api/*` requests to it. The web app remains a static build, so the existing Vercel and other static-hosting paths are unchanged.

1. Copy `.env.example` to `.env`.
2. Set `DATABASE_URL` to the connection string from your PostgreSQL provider. Keep its SSL parameters and URL-encode special characters in credentials when required. Generate the session secret with `openssl rand -hex 32`.
3. Set `CORS_ORIGINS` to the public site origin, or leave it empty when all browser requests go through the same-origin Nginx proxy.
4. Configure the S3-compatible variables before relying on image and document uploads. Leave `S3_PUBLIC_URL` blank so verification documents and event images remain in the private bucket. Configure `RESEND_API_KEY`, `EMAIL_FROM`, and `DOMAIN` before enabling account registration, recovery, or volunteer invitations.
5. Apply the schema once before serving traffic:

   ```sh
   docker compose --profile tools run --rm migrate
   ```

6. Build and start the app:

   ```sh
   docker compose up -d --build
   docker compose ps
   ```

For Dokploy, deploy the repository as a Docker Compose project, add the `.env` values through Dokploy's environment settings (or use a private `.env` file), and route the public domain to the `web` service on container port `80`. Run the one-time migration command from the project's server terminal before normal traffic. Do not expose the `api` service directly. Replit Secrets do not automatically transfer to Dokploy; add the same variable names and values in Dokploy's environment settings.

`docker-compose.yml` publishes the web container on host port `8080` by default; change `WEB_PORT` if that port is already in use. Back up the external PostgreSQL database independently before schema changes. Review schema changes before applying them to a production database.

The Compose file sets `NODE_ENV=production` and disables demo seeding and demo-admin login by default. The seed adds one clearly labeled sample masjid, eight events, three demo accounts, private sample images, and synthetic fundraising activity. It never clears or edits existing records. If a demo slug or login email already exists, it skips rather than overwrite that record. These public demo records and login shortcuts are intended for a judge/demo deployment, not a normal production site.

Demo sign-in shortcuts appear only when `VITE_DEMO_MODE=true`:

| Demo role | Email | Password | Additional step |
| --- | --- | --- | --- |
| Admin | `admin0@openmasjidnetwork.org` | `OmnJudgeAdmin2026!` | MFA code `482910` |
| Masjid owner | `masjid0@openmasjidnetwork.org` | `OmnJudgeOwner2026!` | None |
| Volunteer | `volunteer0@openmasjidnetwork.org` | `OmnJudgeVolunteer2026!` | None |

The demo credentials are public by design. The judge admin account has global admin permissions, so it is blocked unless `DEMO_ADMIN_LOGIN_ENABLED=true`; only set that on an isolated judge/demo deployment. Keep it false on a normal production site. The sample UPI details are intentionally invalid and marked not payable; do not use them to receive real funds.

For an existing database, run the seed once from the project shell after setting `DATABASE_URL` and the R2 variables. Leave `ENABLE_DEMO_SEED=false` in the running service afterward. For normal production, keep `DEMO_ADMIN_LOGIN_ENABLED=false` and `VITE_DEMO_MODE=false`. On an isolated judge deployment only, set `VITE_DEMO_MODE=true` and `DEMO_ADMIN_LOGIN_ENABLED=true`:

```sh
ENABLE_DEMO_SEED=true pnpm --filter @workspace/api-server run seed:demo
```

The seed command never deletes or edits existing records. It adds the judge fixture alongside current data only when its dedicated slug and login emails are unused; otherwise it skips without changing the database.

For a combined Vercel deployment using Vercel Services, follow [VERCEL_DEPLOYMENT.md](./VERCEL_DEPLOYMENT.md). For another static host, build `@workspace/omn-web` as a static SvelteKit artifact and deploy the API separately; route the browser's `/api` requests to the API through the host's rewrite or proxy configuration.

## Credential handling

Store environment variables in the hosting provider's secret manager. Rotate credentials that have been pasted into chat, source code, logs, or issue trackers before deploying. Do not commit `.env` files.
