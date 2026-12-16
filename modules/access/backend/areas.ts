import { sql } from "@aihot/backend/db";
import { audit, Conflict } from "@aihot/backend/audit";
import { channels, defaults, emptyWatch, type Area, type Directory, type Person, type Preferences } from "../brief.ts";
import type { Supply } from "./feed.ts";

export const bad = (message: string) => Object.assign(new Error(message), { statusCode: 400 });
const stale = () => new Conflict("配置已由其他人修改，请刷新后核对。");
type AreaRow = { id: number; version: number; settings: Area; enabled_at: Date | null };
export type Rule = Area & { since: Date };
export function unpack(r: AreaRow): Rule {
  return { ...r.settings, id: r.id, version: r.version, enabled: !!r.enabled_at, since: r.enabled_at ?? new Date(0) };
}
export async function areas() {
  return (await sql<AreaRow[]>`SELECT * FROM access_brief_areas ORDER BY id`).map(unpack);
}

export async function people() {
  return sql<Person[]>`SELECT m.id, m.display_name AS name, m.disabled, d.userid IS NOT NULL AS linked
    FROM access_members m LEFT JOIN access_dingtalk_users d ON m.id = d.member_id ORDER BY m.disabled, m.display_name, m.id`;
}

export async function directory(s: Supply): Promise<Directory> {
  return { ...await s.directory(), fields: Object.values(s.specialties) };
}
function choose<T extends string | number>(v: unknown, options: T[], label: string) {
  if (!Array.isArray(v) || v.some(x => !options.includes(x))) throw bad(label + "有变化，请重新选择。");
  return [...new Set<T>(v)];
}
function required<T>(list: T[], label: string) {
  if (!list.length) throw bad("请至少选择一个" + label + "。");
  return list;
}
function bool(b: unknown) {
  if (typeof b !== "boolean") throw bad("请核对推送开关。");
  return b;
}
function id(n: unknown) {
  if (typeof n !== "number" || !Number.isSafeInteger(n) || n < 0 || n > 2147483647) throw bad("编号无效。");
  return n;
}
function kinds(v: unknown) {
  return required(choose(v, Object.keys(channels) as (keyof typeof channels)[], "内容类型"), "内容类型");
}
export function readArea(raw: unknown, d: Directory, members: Person[]): Area {
  const a = raw as Area;
  if (!a || typeof a.name !== "string" || !/^[\p{L}\p{N} ·、（）()_-]{1,30}$/u.test(a.name.trim())) throw bad("请填写 1 至 30 字的片区名。");
  const provinces = required(choose(a.provinces, d.provinces, "省份"), "省份");
  const owners = choose(a.members, members.filter(p => !p.disabled).map(p => p.id), "成员");
  const groupId = a.groupId === null ? null : id(a.groupId);
  if (groupId !== null && !d.groups.some(g => g.id === groupId && (!a.enabled || g.enabled))) throw bad("请选择可用的片区专用群。");
  if (a.enabled && !groupId && !(a.personal && owners.some(i => members.some(m => m.id === i && m.linked)))) {
    throw bad("请绑定片区群或开启个人提醒并选择已关联钉钉的负责人。");
  }
  return { id: id(a.id), version: id(a.version), name: a.name.trim(), provinces, members: owners, groupId,
    personal: bool(a.personal), weekly: bool(a.weekly), maybe: bool(a.maybe), enabled: bool(a.enabled),
    kinds: kinds(a.kinds), lines: choose(a.lines, d.lines, "业务方向") };
}

export async function changeArea(input: Record<string, unknown>, s: Supply, actor: string) {
  const reason = typeof input.reason === "string" ? input.reason.trim().slice(0, 300) : "";
  if (!reason) throw bad("请填写调整原因。");
  const catalog = input.action === "save" ? await directory(s) : null;
  const edit = catalog ? readArea(input.area, catalog, await people()) : null;
  if (edit?.enabled && edit.groupId) {
    const current = catalog?.groups.find(g => g.id === edit.groupId && g.enabled);
    if (!current || current.enabledAt !== input.groupVersion) throw new Conflict("群机器人已变更，请重新预览再启用。");
    edit.groupVersion = current.enabledAt;
  }
  const areaId = edit?.id ?? id(input.id);
  const version = edit?.version ?? id(input.version);
  if (edit?.enabled && input.confirm !== true) throw bad("请先核对收件范围并确认启用。");
  return sql.begin(async tx => {
    // A config edit covers multiple provinces. Serialize the overlap check and edit together.
    await tx`LOCK TABLE access_brief_areas IN SHARE ROW EXCLUSIVE MODE`;
    const all = (await tx<AreaRow[]>`SELECT * FROM access_brief_areas`).map(unpack);
    const before = all.find(x => x.id === areaId);
    if (areaId ? before?.version !== version : !edit || version !== 0) throw stale();
    let saved = areaId;
    if (edit) {
      for (const other of all.filter(o => o.id !== areaId)) {
        if (other.name === edit.name) throw bad("已有同名片区。");
        if (edit.groupId && other.groupId === edit.groupId) throw bad("该群已绑定“" + other.name + "”，请先解除原绑定。");
        if (edit.enabled && other.enabled && !edit.weekly && !other.weekly && other.provinces.some(p => edit.provinces.includes(p))) {
          throw bad("省份与“" + other.name + "”重叠，请核对后再启用。");
        }
      }
      const same = (a: string[], b: string[]) => a.length === b.length && a.every(x => b.includes(x));
      // Keep queued stories on a rename or staff change. A new scope starts with new content.
      const keep = !!before?.enabled && before.groupId === edit.groupId && before.groupVersion === edit.groupVersion &&
        before.maybe === edit.maybe && before.weekly === edit.weekly && same(before.provinces, edit.provinces) &&
        same(before.lines, edit.lines) && same(before.kinds, edit.kinds);
      const data = tx.json(edit);
      const [row] = areaId
        ? await tx<{ id: number }[]>`UPDATE access_brief_areas SET settings=${data}, group_id=${edit.groupId}, version=version+1,
          enabled_at=CASE WHEN NOT ${edit.enabled} THEN NULL WHEN ${keep} THEN enabled_at ELSE now() END WHERE id=${areaId} RETURNING id`
        : await tx<{ id: number }[]>`INSERT INTO access_brief_areas(settings,group_id,enabled_at)
          VALUES (${data},${edit.groupId},CASE WHEN ${edit.enabled} THEN now() END) RETURNING id`;
      saved = row!.id;
    } else if (input.action === "pause") {
      await tx`UPDATE access_brief_areas SET enabled_at=NULL, version=version+1 WHERE id=${areaId}`;
    } else if (input.action === "delete" && before && !before.enabled) {
      await tx`DELETE FROM access_brief_areas WHERE id=${areaId}`;
    } else throw bad("请先停用片区，再删除。");
    await audit(actor, "access.brief." + input.action, "brief:" + saved, reason, before ?? null, edit, { db: tx });
    return { id: saved };
  });
}

function terms(value: unknown, label: string, min = 2) {
  if (!Array.isArray(value) || value.length > 20 || value.some(v => typeof v !== "string" ||
    v.trim().length < min || v.trim().length > 50 || /[\x00-\x1f]/.test(v))) {
    throw bad(label + "最多填 20 项，每项 " + min + " 至 50 字。");
  }
  return [...new Set(value.map((v: string) => v.trim()))];
}
export function readPreferences(value: unknown, d: Directory, sources: string[] = []): Preferences {
  const p = value as Preferences;
  if (!p || !["inherit", "daily", "weekly", "urgent", "off"].includes(p.frequency)) throw bad("请选择订阅频率。");
  if (!Array.isArray(p.clients) || p.clients.length > 12 || p.clients.some(c => typeof c !== "string" || !c.trim() || c.length > 40)) throw bad("最多填 12 个客户，每个限 40 字。");
  const w = p.watch ?? emptyWatch;
  const watch = { provinces: choose(w.provinces, d.provinces, "关注省份"), places: terms(w.places, "地市区县"),
    companies: terms(w.companies, "客户动态"), competitors: terms(w.competitors, "竞争对手", 3),
    keywords: terms(w.keywords, "业务词"), exclude: terms(w.exclude, "排除词"),
    sources: choose(w.sources, sources, "关注信源") };
  if (watch.sources.length > 20) throw bad("最多关注 20 个信源。");
  return { ...(Object.values(watch).some(v => v.length) ? { watch } : {}), frequency: p.frequency, version: id(p.version), useSaved: bool(p.useSaved), kinds: kinds(p.kinds),
    lines: choose(p.lines, d.lines, "业务方向"), fields: choose(p.fields, d.fields, "专业"), muted: choose(p.muted, d.lines, "减少推荐"),
    clients: [...new Set(p.clients.map(c => c.trim()))] };
}
export async function savePreferences(member: number, p: Preferences) {
  // This timestamp gates backfill. Muting a single line must not discard other pending stories.
  const [row] = p.version
    ? await sql`UPDATE access_brief_preferences SET preferences=${sql.json(p)}, version=version+1,
      updated_at=CASE WHEN preferences->>'frequency' IN ('off','urgent') OR
        (preferences->>'frequency'='inherit' AND ${p.frequency} IN ('daily','weekly'))
        THEN now() ELSE updated_at END,
      watch_since=CASE WHEN preferences->'watch' IS DISTINCT FROM (${sql.json(p)}::jsonb->'watch')
        THEN now() ELSE watch_since END
      WHERE member_id=${member} AND version=${p.version} RETURNING version`
    : await sql`INSERT INTO access_brief_preferences(member_id,preferences,watch_since,updated_at)
      VALUES (${member},${sql.json(p)},now(),CASE WHEN ${p.frequency} IN ('daily','weekly') THEN now() ELSE 'epoch'::timestamptz END)
      ON CONFLICT DO NOTHING RETURNING version`;
  if (!row) throw stale();
  return { ...p, version: Number(row.version) };
}

export async function audience(s: Supply, member?: number) {
  const rows = await sql<{ id: number; userid: string | null; name: string; version: number; preferences: Preferences | null; updated_at: Date | null; watch_since?: Date | null; saved: string[] }[]>`
    SELECT m.id, d.userid, m.display_name AS name, coalesce(p.version,0) AS version, p.preferences, p.updated_at, p.watch_since,
      ARRAY(SELECT substr(target,7) FROM access_bookmarks b WHERE b.owner='member:' || m.id AND b.target LIKE 'field:%') AS saved
    FROM access_members m LEFT JOIN access_dingtalk_users d ON d.member_id=m.id LEFT JOIN access_brief_preferences p ON p.member_id=m.id
    WHERE NOT m.disabled ${member ? sql`AND m.id=${member}` : sql``} ORDER BY m.id`;
  return rows.map(r => ({ ...r, saved: r.saved.flatMap(k => Object.hasOwn(s.specialties, k) ? [s.specialties[k]!] : []),
    settings: { ...(r.preferences ?? defaults), version: r.version } }));
}
export type Reader = Awaited<ReturnType<typeof audience>>[number];
