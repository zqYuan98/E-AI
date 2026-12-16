import { audit, Conflict } from "@aihot/backend/audit";
import { sql } from "@aihot/backend/db";
import { nextStages, stages, type Deal, type Progress, type Stage } from "../market.ts";
import type { Supply } from "./feed.ts";
import { bad } from "./areas.ts";
import { resolve } from "./bookmarks.ts";
import { AccessError } from "./members.ts";

type Event = Progress & { target: string; member: number; disabled: boolean };
const stale = () => new Conflict("这项商机已有人处理，请刷新查看最新进度。");
const valid = (key: unknown): key is string => typeof key === "string" && /^opportunity:[1-9]\d{0,17}$/.test(key);

export async function assignments(keys: string[]) {
  type Assignment = Pick<Event, "member" | "stage" | "target"> & { reachable: boolean };
  if (!keys.length) return new Map<string, Assignment>();
  const latest = await sql<Assignment[]>`WITH current_deals AS (
      SELECT DISTINCT ON (target) target, member_id AS member, stage FROM access_market_events
      WHERE target=ANY(${keys}::text[]) ORDER BY target,revision DESC
    ) SELECT c.*, (NOT m.disabled AND d.userid IS NOT NULL) AS reachable FROM current_deals c
      JOIN access_members m ON m.id=c.member LEFT JOIN access_dingtalk_users d ON d.member_id=m.id
      WHERE stage <> 'released'`;
  return new Map(latest.map(e => [e.target, e]));
}

export async function deals(s: Supply, member?: number, focus?: string): Promise<Deal[]> {
  if (focus && !valid(focus)) throw bad("项目编号不正确。");
  const rows = await sql<Event[]>`WITH latest AS (
      SELECT DISTINCT ON (target) target, member_id, stage FROM access_market_events ORDER BY target, revision DESC
    ) SELECT e.target, e.revision, e.stage, e.created_at AS at, e.member_id AS member,
      e.note, m.display_name AS name, m.disabled FROM latest l JOIN access_market_events e USING(target)
      JOIN access_members m ON m.id=e.member_id
      WHERE (l.stage <> 'released' ${member ? sql`AND l.member_id=${member}` : sql``})
        OR l.target=${focus ?? null}
        ${member ? sql`OR EXISTS (SELECT 1 FROM access_market_events mine WHERE mine.target=l.target AND mine.member_id=${member})` : sql``}
      ORDER BY e.created_at DESC, e.revision DESC`;
  const groups = new Map<string, Event[]>();
  if (focus) groups.set(focus, []);
  for (const r of rows) {
    if (!groups.has(r.target)) groups.set(r.target, []);
    groups.get(r.target)!.push(r);
  }
  const targets = await resolve([...groups.keys()]);
  const canClaim = !!focus && !!s.trackable && await s.trackable(focus);
  return [...groups].map(([key, events]) => {
    const target = targets.get(key);
    // Concurrent transactions can commit out of timestamp order. Revision is authoritative.
    events.sort((a, b) => b.revision - a.revision);
    const latest = events[0];
    const mine = !!latest && latest.member === member && latest.stage !== "released";
    // Members retain their own notes after handoff. Release reasons from the administrator stay private.
    const progress = (e: Event): Progress => ({ stage: e.stage, revision: e.revision, at: e.at,
      name: e.stage === "released" ? "" : e.name, note: !member || (e.member === member && e.stage !== "released") ? e.note : "" });
    return { target: key, title: target?.title ?? "项目已下架", href: target?.href ?? undefined, available: key === focus && canClaim,
      mine: !!mine, current: latest ? progress(latest) : null, disabled: !!latest?.disabled,
      history: events.filter(e => !member || e.member === member).map(progress) };
  });
}

export async function advance(s: Supply, member: number | null, b: Record<string, unknown>, admin?: string) {
  const { target, revision, stage } = b;
  if (!valid(target) || typeof revision !== "number" || !Number.isSafeInteger(revision) || revision < 0 ||
    typeof stage !== "string" || !Object.hasOwn(stages, stage)) throw bad("请核对项目和跟进阶段。");
  const note = typeof b.note === "string" ? b.note.trim() : "";
  if (note.length > 500) throw bad("跟进记录限 500 字。");
  if (admin && (!note || member || stage !== "released")) throw bad("请填写释放原因。");
  if (!member && !admin) throw bad("请先登录。");
  if (stage === "claimed" && !await s.trackable?.(target)) throw bad("项目已不可认领。");
  return sql.begin(async tx => {
    const [previous] = await tx<{ member_id: number; revision: number; stage: Stage }[]>`SELECT member_id,revision,stage
      FROM access_market_events WHERE target=${target} ORDER BY revision DESC LIMIT 1`;
    if ((previous?.revision ?? 0) !== revision) throw stale();
    const before = previous?.stage ?? "released";
    if (admin) {
      if (!previous || ["released","won","lost"].includes(before)) throw stale();
    } else {
      if (before !== "released" && previous?.member_id !== member) throw new AccessError(403, "forbidden", "只有当前负责人可以修改进度。");
      if (!nextStages[before].includes(stage as Stage)) throw bad("请按当前进度选择下一步。");
      if (before === stage && !note) throw bad("请填写新的跟进记录。");
    }
    const owner = member ?? previous!.member_id;
    const [row] = await tx`INSERT INTO access_market_events(target,revision,member_id,stage,note)
      VALUES(${target},${revision+1},${owner},${stage},${note}) ON CONFLICT DO NOTHING RETURNING revision`;
    if (!row) throw stale();
    if (admin) await audit(admin, "access.market.release", target, note, previous, { stage }, { db: tx });
    return { revision: revision+1 };
  });
}
