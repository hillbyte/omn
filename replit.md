# Open Masjid Network (OMN)

Verified masjid profiles, prayer times, community events, and Ramadan iftar funds with atomic claims, direct payments, Night Strip tracker, manager dashboard, and MFA-gated admin verification console.

## Run & Operate

- Managed workflows: `artifacts/api-server: API Server` (Hono API on `/api`, port 8080) and `artifacts/omn-web: web` (SvelteKit on `/`, port 23598)
- `pnpm --filter @workspace/api-server run typecheck && pnpm --filter @workspace/api-server run build` — verify & bundle Hono API
- `pnpm --filter @workspace/omn-web run typecheck && pnpm --filter @workspace/omn-web run build` — verify & build SvelteKit static SPA (`dist/public`)
- `pnpm --filter @workspace/db run push` — push Drizzle schema to PostgreSQL
- API Docs: `/api/docs` (Scalar) and `/api/openapi.json`

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9 (strict)
- API: Hono + `@hono/node-server` + Zod + Pino (`artifacts/api-server`)
- Web & Admin: SvelteKit 2 (Svelte 5, `@sveltejs/adapter-static`) + Leaflet / OpenStreetMap + QRCode (`artifacts/omn-web`)
- DB: PostgreSQL + Drizzle ORM (`lib/db`)

## Where things live

- `lib/db/src/schema/omn.ts` — Drizzle schema (UUID PKs, minor-unit integer money + currency, UTC timestamps)
- `artifacts/api-server/src/app.ts` & `modules/*` — Hono API (`/api/v1/*`, `/api/docs`, `/api/openapi.json`)
- `artifacts/api-server/src/lib/seed.ts` — opt-in additive judge fixture and legacy seed helpers
- `artifacts/omn-web/src/lib/styles/tokens.css` — Editorial OMN design system (`paper`, `surface`, `ink`, `pine`, Source Serif 4 + Inter)
- `artifacts/api-server/src/lib/launchgood.ts` & `artifacts/api-server/src/modules/launchgood/routes.ts` — Portable read-only LaunchGood OAuth client and admin-curated campaign routes
- `artifacts/omn-web/src/lib/components/NightStrip.svelte` — 30-night Ramadan coverage strip
- `artifacts/omn-web/src/lib/components/OsmMap.svelte` — OpenStreetMap (Leaflet) map & pin picker
- `artifacts/omn-web/src/routes/*` — Home, Discover, Masjid Profile, Event QR Poster, Manager Dashboard, Admin Console, Legal

## LaunchGood Integration (Portable Environment Variables)

Set these on the API server via Replit Secrets (in development) or your own secrets manager (on self-hosted infrastructure). Never commit credentials or expose them to browser code:

- `LAUNCHGOOD_CLIENT_ID` — LaunchGood developer app client ID (`lgc_...`)
- `LAUNCHGOOD_CLIENT_SECRET` — LaunchGood developer app client secret (rotate if ever exposed)
- `LAUNCHGOOD_API_BASE_URL` — Optional; defaults to `https://api2.launchgood.com`
- `LAUNCHGOOD_SCOPES` — Optional; restricted to read-only scopes (`campaigns:read`, `organizations:read`), defaults to `campaigns:read`

## Architecture decisions

- Uses OpenStreetMap (Leaflet) instead of Google Maps for zero-key map display and pin picking.
- PostgreSQL is externally managed through `DATABASE_URL`; do not migrate this project to or rely on a Replit-managed database.
- Atomic claims lock `fund_days` rows (`SELECT ... FOR UPDATE`) inside PostgreSQL transactions so claims never overbook.
- A gap is marked covered only after the masjid confirms receipt; pledged/paid claims display as funded (hatched).
- Masjid phone/WhatsApp remain hidden publicly until verified; changing payment methods pauses public payments until admin re-approval.
- Admin console uses a separate `admin` session audience + MFA verification and writes immutable `audit_logs` rows for every action.
- LaunchGood integration is strictly server-side, read-only (`campaigns:read`), and managed only by MFA-authenticated OMN staff admins; masjid managers never see LaunchGood controls, and public LaunchGood cards link out to LaunchGood.com for donations.
