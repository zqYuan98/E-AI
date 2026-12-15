import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { audit, Conflict } from "@aihot/backend/audit";
import { sql } from "@aihot/backend/db";
import { serverModules } from "@aihot/backend/modules";
import { readHeartbeat } from "@aihot/backend/operations/heartbeat";
import { collectionOn, modelCallsOn } from "@aihot/backend/operations/switches";
import { awaitingRelease } from "@aihot/backend/providers/receipts";

const key = "access.monitor";
const digest = (s: string) => createHash("sha256").update(s).digest();
type Token = { hash: string; created: string };
export async function monitorCreated() {
  const [row] = await sql<{ created: string }[]>`SELECT value->>'created' AS created FROM settings WHERE key = ${key}`;
  return row?.created ?? null;
}

// Only the creating request sees the credential. A stale page cannot replace or revoke a newer one.
export async function changeMonitor(create: boolean, expected: string | null, actor: string) {
  return sql.begin(async tx => {
    const token = create ? randomBytes(32).toString("base64url") : null;
    const created = new Date().toISOString();
    const result = token
      ? await tx`INSERT INTO settings (key, value, updated_by)
          VALUES (${key}, ${tx.json({ hash: digest(token).toString("hex"), created })}, ${actor}) ON CONFLICT DO NOTHING`
      : await tx`DELETE FROM settings WHERE key = ${key} AND value->>'created' = ${expected}`;
    if (!result.count) throw new Conflict("监控凭证已变更，请刷新页面。");
    await audit(actor, create ? "monitor.create" : "monitor.revoke", "access:monitor", null,
      { enabled: !create }, { enabled: create }, { db: tx });
    return { token, created: token ? created : null };
  });
}

export async function monitorAuthorized(header?: string) {
  const token = /^Bearer ([A-Za-z0-9_-]{43})$/i.exec(header ?? "")?.[1];
  if (!token) return false;
  const [row] = await sql<{ value: Token }[]>`SELECT value FROM settings WHERE key = ${key}`;
  const hash = row?.value.hash;
  return !!hash && /^[a-f0-9]{64}$/.test(hash) && timingSafeEqual(digest(token), Buffer.from(hash, "hex"));
}

// Only fixed aggregate counters leave the site. Never include jobs, logs, users, URLs or content.
export async function monitorStatus() {
  const active = new Set(serverModules().map(m => m.name));
  const beat = await readHeartbeat("worker");
  const worker = !!beat && Date.now() - beat.updated_at.getTime() <= 5 * 60_000;
  const [counts] = await sql<{
    failing: number; degraded: number; partial24h: number | null; review24h: number | null;
    pendingReceipts: number; frontier: number | null; billingUnverified: number;
  }[]>`SELECT
    (SELECT count(*)::int FROM sources WHERE enabled AND health = 'failing') AS failing,
    (SELECT count(*)::int FROM sources WHERE enabled AND health = 'degraded') AS degraded,
    (SELECT count(*)::int FROM receipts r WHERE ${awaitingRelease(sql`r`)}) AS "pendingReceipts",
    (SELECT count(DISTINCT a.subject)::int FROM audit_log a WHERE a.action = 'opportunity.recovered'
      AND NOT EXISTS (SELECT 1 FROM audit_log b WHERE b.subject = a.subject AND b.action = 'receipt.reconciled' AND b.id > a.id)) AS "billingUnverified",
    ${active.has("opportunities") ? sql`(SELECT count(*)::int FROM opp_notices WHERE status = 'partial' AND fetched_at > now() - interval '24 hours')` : sql`NULL`} AS "partial24h",
    ${active.has("opportunities") ? sql`(SELECT count(*)::int FROM opp_notices WHERE status = 'parsed' AND needs_review AND fetched_at > now() - interval '24 hours')` : sql`NULL`} AS "review24h",
    ${active.has("frontier") ? sql`(SELECT count(*)::int FROM frontier_feeds WHERE fault IS NOT NULL OR checked_at IS NULL OR checked_at < now() - interval '24 hours')` : sql`NULL`} AS frontier`;
  const collect = await collectionOn();
  const models = await modelCallsOn();
  const status = !worker ? "critical" : !collect || !models || counts!.failing || counts!.degraded
    || counts!.partial24h || counts!.pendingReceipts || counts!.frontier ? "warning" : "ok";
  return { status, checkedAt: new Date().toISOString(), database: true, worker, collect, models, ...counts };
}
