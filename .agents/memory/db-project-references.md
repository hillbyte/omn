---
name: Database project references
description: TypeScript declaration builds for the shared database package and its API consumers.
---

When a database schema export changes, run `pnpm exec tsc --build lib/db` before typechecking dependent API packages. The API project can otherwise resolve stale declarations and report a newly added schema export as missing.

**Why:** The database package is a composite TypeScript project referenced by the API package, and its checked-in build output can lag source changes.

**How to apply:** After changing exports or types in `lib/db/src`, rebuild the database project before running a consumer package's typecheck.
