import { db, auditLogs } from '@workspace/db'

export async function writeAuditLog(entry: {
  actorId: string | null
  actorEmail: string
  action: string
  entityType: string
  entityId: string
  before?: unknown
  after?: unknown
}) {
  await db.insert(auditLogs).values({
    actorId: entry.actorId,
    actorEmail: entry.actorEmail,
    action: entry.action,
    entityType: entry.entityType,
    entityId: entry.entityId,
    beforeJson: entry.before ?? null,
    afterJson: entry.after ?? null,
  })
}
