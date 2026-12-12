---
name: OpenAPI multipart uploads
description: Avoid DOM-only generated types for multipart request schemas in this workspace.
---

For OpenAPI multipart upload request fields, use `type: string` with a description that the value is binary; omit `format: binary`.

**Why:** Orval generated `Blob` and `File` references for `format: binary`, but the API Zod package does not include DOM types, so its TypeScript build failed.

**How to apply:** Keep the generated request schema compatible with the API Zod package and continue parsing the real upload from `FormData` on the server.
