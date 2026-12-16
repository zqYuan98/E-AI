import { sql } from "@aihot/backend/db";
import { loadGroup } from "./groups.ts";
import { loadProfile } from "./profile.ts";
import { pushEnabled, send, PushOutcomeUnknown } from "./push.ts";
import { deadlineOf, deadlineAt, detailsSettled } from "./store.ts";
import type { CardRow } from "./store.ts";
import { entitiesKey, loadEntities } from "./company.ts";

export async function regionalDirectory() {
  const groups = await sql<{ id: number; name: string; enabled: boolean; enabledAt: string }[]>`
    SELECT id, name, enabled, enabled_at::text AS "enabledAt" FROM opp_push_groups WHERE regional ORDER BY id`;
  const current = (await loadProfile()).lines.map(l => l.name);
  // A profile edit does not relabel previously screened lots.
  const historical = await sql<{ line: string }[]>`SELECT DISTINCT line FROM opp_items
    WHERE verdict IN ('relevant','maybe') AND line <> '' ORDER BY line`;
  return { groups, lines: [...new Set([...current, ...historical.map(r => r.line)])] };
}

export async function trackableProject(key: string) {
  const id = /^opportunity:([1-9]\d{0,17})$/.exec(key)?.[1];
  if (!id) return false;
  const [row] = await sql`SELECT 1 FROM opp_items WHERE id=${id} AND verdict IN ('relevant','maybe')`;
  return !!row;
}

// Addresses and signing keys stay in the transport module, even for a preview.
export async function sendRegional(id: number, title: string, text: string, enabledAt?: string) {
  const g = await loadGroup(id);
  if (!pushEnabled() || !g.regional || !g.enabled) throw new Error("群已停用");
  if (!enabledAt || +g.enabled_at !== Date.parse(enabledAt)) throw new Error("群机器人已变更");
  try {
    await send(g, title, text, []);
  } catch (e) {
    if (e instanceof PushOutcomeUnknown) throw new Error("unknown");
    throw new Error("钉钉拒绝群消息");
  }
}

export async function previousSheets(id: number, keys: string[]) {
  const prefix = "g" + id + ":notice:";
  const rows = await sql<{ key: string }[]>`SELECT key FROM opp_pushes
    WHERE key = ANY(${keys.map(k => prefix + k)}::text[]) AND status <> 'failed'`;
  return new Set(rows.map(r => r.key.slice(prefix.length)));
}

// Combine both location fields so a missing province can be filled and conflicting locations stay unrouted.
export async function regionalProjects(now: Date) {
  const match = entitiesKey(await loadEntities(now));
  const rows = await sql<Pick<CardRow, "id" | "notice_id" | "line" | "verdict" | "location" | "scope" | "buyer" | "project_name" | "details" | "file_deadline" | "discovered_at" | "notice_title">[]>`
    SELECT i.id::text AS id, i.notice_id, i.line, i.verdict, i.project_name, n.title AS notice_title,
      coalesce(nullif(trim(i.buyer), ''), n.buyer) AS buyer, i.location, left(i.scope, 1000) AS scope, n.file_deadline,
      jsonb_build_object('region', n.details->>'region', 'times', coalesce(n.details->'times','{}'::jsonb)) AS details, n.discovered_at
    FROM opp_items i JOIN opp_notices n ON n.id = i.notice_id
    WHERE (i.verdict = 'relevant' OR (i.verdict = 'maybe' AND n.source <> 'web'))
      AND NOT n.backfill AND n.screened AND ${detailsSettled()} AND n.discovered_at BETWEEN ${new Date(+now - 21 * 86400000)} AND ${now}
      AND (${match} = '' OR n.match_failures >= 3 OR n.fetched_at < now() - interval '6 hours' OR i.match_key = ${match})
    ORDER BY n.discovered_at DESC, i.ordinal`;
  return rows.flatMap(r => {
    const due = deadlineAt(deadlineOf(r));
    if (due && due <= now) return [];
    const location = [r.location, r.details?.region].filter(Boolean).join(" ").trim();
    return [{ key: "opportunity:" + r.id, cluster: r.notice_id, kind: "project" as const, line: r.line, maybe: r.verdict === "maybe",
      location: location || [r.project_name, r.notice_title].join(" "),
      buyer: r.buyer, detail: r.notice_title + " " + r.scope, title: r.project_name || r.notice_title, at: r.discovered_at, due: due?.toISOString() }];
  });
}
