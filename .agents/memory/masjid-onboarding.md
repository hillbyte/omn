---
name: Masjid onboarding consistency
description: Data-integrity rule for creating a masjid and its first manager-owned verification workspace.
---

Create a new masjid, its registering user's owner membership, its initial verification case, and any initial payment method in one database transaction.

**Why:** Separate inserts can leave a pending masjid without an owner workspace or verification case if a later insert fails.

**How to apply:** Keep future onboarding changes inside the same transaction and derive the owner from the signed-in user's session; never accept a client-supplied owner ID.

When enforcing one owned masjid per account, lock that user's row and count existing owner memberships inside the registration transaction. Do not add a unique owner index until existing memberships have been audited and any conflicts are resolved without silently removing access.

**Why:** Development data already contains legacy accounts with multiple owner memberships, so a new unique index could reject existing data or force an unintended access change.

**How to apply:** Preserve current memberships and serialize new registration attempts in PostgreSQL. Add a stricter database constraint only after an explicit, reviewed reconciliation.
