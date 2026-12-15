import { sql } from "@aihot/backend/db";
import { beijingDate } from "@aihot/contracts/time";
import { AccessError } from "./members.ts";
import { resolve } from "./bookmarks.ts";
import type { Edition, Overview, Stats } from "../brief.ts";
import type { Entry } from "./feed.ts";

const missing = () => new AccessError(404, "not_found", "简报已过期或不属于当前账号。");
async function load(token: string, owner: string) {
  if (!/^[a-f0-9-]{36}$/.test(token)) throw missing();
  const [row] = await sql<{ entries: Entry[]; day: string; slot: string; destination: string }[]>`
    SELECT entries, day::text, slot, destination FROM access_brief_deliveries
    WHERE token=${token} AND created_at >= now() - interval '180 days' AND state <> 'failed' AND (destination=${owner} OR destination LIKE 'group:%')`;
  if (!row) throw missing();
  return row;
}
export async function recentBriefs(id: number) {
  return sql<{ day: string; token: string; follows: number }[]>`SELECT d.day::text, d.token, coalesce(cardinality(a.following),0) AS follows
    FROM access_brief_deliveries d LEFT JOIN access_brief_actions a ON d.token=a.token AND a.member_id=${id}
    WHERE d.created_at >= now() - interval '180 days' AND d.state <> 'failed' AND (d.destination=${"member:" + id} OR a.member_id IS NOT NULL)
    ORDER BY (coalesce(cardinality(a.following),0)>0) DESC, d.created_at DESC LIMIT 30`;
}
export async function edition(token: string, owner: string, lines: string[]): Promise<Edition> {
  const row = await load(token, owner);
  const targets = await resolve(row.entries.map(e => e.key));
  const [record] = await sql<{ following: string[]; muted: string[] }[]>`SELECT following, preferences->'muted' AS muted FROM access_members m
    LEFT JOIN access_brief_actions a ON a.member_id=m.id AND a.token=${token}
    LEFT JOIN access_brief_preferences p ON p.member_id=m.id WHERE m.id=${Number(owner.split(":")[1])}`;
  return { owner, title: row.slot === "urgent" ? "即将截止" : "钉钉简报", day: row.day,
    following: record?.following ?? [], muted: record?.muted ?? [], lines,
    items: row.entries.flatMap(e => {
      const t = targets.get(e.key);
      return t ? [{ ...e, ...t }] : [];
    }) };
}

export async function record(token: string, member: number, b: Record<string, unknown>) {
  const row = await load(token, "member:" + member);
  if (b.action === "open") {
    await sql`INSERT INTO access_brief_actions(token,member_id) VALUES(${token},${member}) ON CONFLICT DO NOTHING`;
    return { ok: true };
  }
  const key = b.key;
  if (b.action !== "follow" || typeof key !== "string" || typeof b.on !== "boolean" ||
    !row.entries.some(e => e.kind === "project" && e.key === key)) throw missing();
  const [result] = await sql<{ following: string[] }[]>`
    INSERT INTO access_brief_actions(token,member_id,following) VALUES (${token}, ${member}, ${b.on ? [key] : []}::text[])
    ON CONFLICT(token,member_id) DO UPDATE SET following = CASE
      WHEN NOT ${b.on} THEN array_remove(access_brief_actions.following, ${key})
      WHEN ${key}=ANY(access_brief_actions.following) THEN access_brief_actions.following
      ELSE array_append(access_brief_actions.following, ${key}) END
    RETURNING following`;
  return { following: result!.following };
}

export async function activity(now = new Date()): Promise<Pick<Overview, "stats" | "recent" | "byArea">> {
  const day = beijingDate(now);
  const period = sql`day BETWEEN ${day}::date - 29 AND ${day}::date`;
  const [totals, recent, byArea] = await Promise.all([
    sql<Stats[]>`WITH d AS (SELECT * FROM access_brief_deliveries WHERE ${period}),
      a AS (SELECT a.* FROM access_brief_actions a JOIN d USING(token))
      SELECT count(*)::int AS total, count(*) FILTER(WHERE state='sent')::int AS sent,
        count(*) FILTER(WHERE state='failed')::int AS failed, count(*) FILTER(WHERE state IN ('unknown','sending'))::int AS unknown,
        (SELECT count(DISTINCT token)::int FROM a JOIN d USING(token) WHERE state='sent') AS opened,
        (SELECT count(DISTINCT member_id)::int FROM a) AS readers,
        (SELECT count(DISTINCT key)::int FROM a, unnest(a.following) key) AS follows,
        (SELECT count(DISTINCT (b.owner,b.target))::int FROM a JOIN d USING(token) JOIN access_bookmarks b
          ON b.owner='member:' || a.member_id AND b.saved_at >= a.opened_at AND d.entries @> jsonb_build_array(jsonb_build_object('key',b.target))) AS saved,
        (SELECT count(*)::int FROM access_brief_preferences WHERE preferences->>'frequency'='off') AS paused FROM d`,
    sql<Overview["recent"]>`SELECT d.day::text, d.destination, d.state, d.problem, jsonb_array_length(d.entries) AS count, d.slot,
      (SELECT count(*)::int FROM access_brief_actions a WHERE a.token=d.token) AS opens
      FROM access_brief_deliveries d WHERE ${period} ORDER BY d.created_at DESC LIMIT 30`,
    sql<Overview["byArea"]>`SELECT x.id, count(DISTINCT d.token)::int AS sent, count(DISTINCT a.token)::int AS opened,
      count(DISTINCT a.member_id)::int AS readers
      FROM access_brief_deliveries d CROSS JOIN LATERAL unnest(d.area_ids) x(id)
      LEFT JOIN access_brief_actions a USING (token) WHERE ${period} AND d.state='sent' GROUP BY x.id`,
  ]);
  return { stats: totals[0]!, recent, byArea };
}
