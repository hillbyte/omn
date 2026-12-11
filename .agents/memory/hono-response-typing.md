---
name: Hono response helper typing
description: Explicit Response return types prevent TypeScript OOM when compiling Hono route handlers with Drizzle schemas.
---

Always annotate Hono JSON response helpers (`ok`, `paginated`, `fail`) with an explicit `: Response` return type rather than letting TypeScript infer `Response & TypedResponse<..., ContentfulStatusCode>`.

**Why:** Without an explicit `Response` return type, Hono's `app.get`/`app.post` overloads recursively expand giant `TypedResponse` unions across Drizzle table types and multiple return branches, causing `tsc --noEmit` to exhaust Node's heap (OOM).

**How to apply:** Whenever adding or editing response wrapper helpers in a Hono API server, keep `: Response` as the explicit return type.
