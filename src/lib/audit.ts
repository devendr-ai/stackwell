import "server-only";
import { getDb, schema } from "@/db";

export interface AuditEntry { userId?: string | null; actor: "user" | "system" | "admin"; action: string; entity?: string; entityId?: string; meta?: Record<string, unknown> }

/** Append-only audit trail. Never put secrets, tokens, or balances in `meta`. */
export async function audit(e: AuditEntry): Promise<void> {
  const db = await getDb();
  await db.insert(schema.auditLog).values({ userId: e.userId ?? null, actor: e.actor, action: e.action, entity: e.entity, entityId: e.entityId, meta: e.meta ?? {} });
}
