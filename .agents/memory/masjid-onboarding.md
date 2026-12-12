---
name: Masjid onboarding consistency
description: Data-integrity rule for creating a masjid and its first manager-owned verification workspace.
---

Create a new masjid, its registering user's owner membership, its initial verification case, and any initial payment method in one database transaction.

**Why:** Separate inserts can leave a pending masjid without an owner workspace or verification case if a later insert fails.

**How to apply:** Keep future onboarding changes inside the same transaction and derive the owner from the signed-in user's session; never accept a client-supplied owner ID.
