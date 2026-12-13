# Open Masjid Network

Open Masjid Network (OMN) helps people discover local and global masjids, support everyday and Ramadan needs, find community events, and explore curated LaunchGood campaigns. Masjid donations go directly through the payment method listed by the masjid; OMN does not hold donor funds.

**Live site:** https://openmasjidnetwork.ahbdesk.space

## What you can do

- Search the masjid directory and explore nearby locations on a map.
- Browse masjid profiles, events, everyday needs, and Ramadan fundraisers.
- See the payment methods a masjid accepts and track signed-in contributions.
- Follow masjids and manage email alerts from a community account.
- Use separate workspaces for masjid owners, volunteers, and OMN staff.
- Explore LaunchGood campaigns that link to LaunchGood for donations.

OMN is in early beta. Contribution amounts are counted as raised only after an authorized masjid volunteer confirms receipt.

## Run locally

Requires Node.js 24, pnpm, and a PostgreSQL database. Configure the API environment using the variables in [`.env.example`](.env.example), then install dependencies:

```sh
pnpm install
```

Start the API and web app in separate terminals:

```sh
pnpm --filter @workspace/api-server run dev
pnpm --filter @workspace/omn-web run dev
```

## Deployment

For Docker Compose and Dokploy setup, required environment variables, and database instructions, see [`SELF_HOSTING.md`](SELF_HOSTING.md).

The API reference is available at `/api/docs`.

## Built with

SvelteKit, TypeScript, Hono, PostgreSQL, Drizzle ORM, Leaflet, and OpenStreetMap.
