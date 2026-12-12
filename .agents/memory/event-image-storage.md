---
name: Private event image delivery
description: How public event photos coexist safely with private verification documents in the shared S3-compatible bucket.
---

Keep the shared R2/S3 bucket private, including for event photos. Store event images under private keys and serve them through a public event-specific API route that looks up the active event before reading its image. Never return storage keys or expose the shared bucket's public base URL.

**Why:** A public bucket URL for the shared bucket could also expose private masjid verification documents.

**How to apply:** Any new public image or media feature sharing this bucket should use a database-validated API route or a separately isolated public bucket.
