---
name: Judge demo admin gating
description: Prevent public judge credentials from granting global admin access on ordinary production deployments.
---

Keep the judge demo admin account disabled unless `DEMO_ADMIN_LOGIN_ENABLED=true`. Hiding the frontend shortcut is not an access control.

**Why:** The demo credential is public by design, and the admin role can act across all database records, including real masjids. Demo records may coexist with existing production data.

**How to apply:** Leave the admin login gate disabled on normal production deployments. Enable it only for an isolated judge/demo deployment with a database appropriate for demo access.
