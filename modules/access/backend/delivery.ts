import { randomUUID } from "node:crypto";
import { config, credential } from "@aihot/backend/config";
import { sql } from "@aihot/backend/db";
import { beijingDate } from "@aihot/contracts/time";
import { accessToken, dingtalkLogin } from "./dingtalk.ts";
import { assignments } from "./pipeline.ts";
import { areas, audience, type Rule } from "./areas.ts";
import { digest, eligible, entry, monday, personal, stories, type Slot, type Story } from "./plan.ts";
import type { Entry, Supply } from "./feed.ts";

export const enabled = () => process.env.DINGTALK_PUSH_ENABLED === "true";
export const robot = () => dingtalkLogin() && (credential("integrations", "DINGTALK_ROBOT_CODE") || dingtalkLogin()!.clientId);

async function direct(userid: string, title: string, text: string) {
  const robotCode = robot();
  if (!enabled() || !robotCode) throw new Error("未配置企业机器人");
  const token = await accessToken().catch(() => { throw new Error("无法获取企业应用凭证"); });
  const res = await fetch("https://api.dingtalk.com/v1.0/robot/oToMessages/batchSend", {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(12000),
    headers: { "content-type": "application/json", "x-acs-dingtalk-access-token": token },
    body: JSON.stringify({ robotCode, userIds: [userid], msgKey: "sampleMarkdown", msgParam: JSON.stringify({ title, text }) }),
  }).catch(() => { throw new Error("unknown"); });
  const data = await res.json().catch(() => null) as { processQueryKey?: string; invalidStaffIdList?: unknown[]; flowControlledStaffIdList?: unknown[] } | null;
  if (res.status >= 500) throw new Error("unknown");
  if (!res.ok || data?.invalidStaffIdList?.length || data?.flowControlledStaffIdList?.length) throw new Error("检查机器人权限、可见范围或限流");
  if (!data?.processQueryKey) throw new Error("unknown");
}

type Previous = { destination: string; slot: Slot; day: string; entries: Entry[] };
// Group a notice visually, but a lot in a different province may still need its own recipient.
const identity = (row: Entry) => row.kind === "project" ? row.key : row.cluster;
const add = (set: Set<string>, rows: Entry[]) => { for (const row of rows) set.add(identity(row)); };
export async function sendBriefs(s: Supply, now: Date, slot: Slot, sendPersonal = direct) {
  if (!enabled()) return { skipped: "disabled" };
  const day = beijingDate(now);
  const [rules, readers] = await Promise.all([areas(), audience(s)]);
  const active = rules.filter(a => a.enabled);
  if (slot === "morning" && !active.length && !readers.some(r => r.settings.frequency === "daily" || r.settings.frequency === "weekly")) return { skipped: "no subscriptions" };
  const [all, catalog, history] = await Promise.all([
    stories(s, now, slot === "morning" && readers.some(r => r.userid && !!r.settings.watch?.competitors.length &&
      ["daily", "weekly"].includes(r.settings.frequency))), s.directory(),
    sql<Previous[]>`SELECT destination, day::text, slot, entries FROM access_brief_deliveries
      WHERE day >= ${day}::date - 21 AND state <> 'failed'`,
  ]);
  const progress = await assignments(all.filter(r => r.kind === "project").map(r => r.key));
  const states = { sent: 0, failed: 0, unknown: 0, skipped: 0, groupChanged: 0 };
  const covered = new Map<number, Set<string>>();
  const skip = () => { states.skipped++; };
  async function deliver(destination: string, title: string, rows: Story[], scope: Rule[], send: (text: string) => Promise<void>) {
    if (!rows.length || !enabled()) return skip();
    const token = randomUUID();
    const entries = rows.map(entry);
    const link = "dingtalk://dingtalkclient/page/link?url=" + encodeURIComponent(config.siteUrl + "/briefs/" + token) + "&pc_slide=true";
    const text = digest(title, rows, link);
    const [claimed] = await sql`INSERT INTO access_brief_deliveries(token,destination,day,slot,area_ids,entries,state)
      SELECT ${token}, ${destination}, ${day}, ${slot}, ${scope.map(a => a.id)}::integer[], ${sql.json(entries.map(e => ({ ...e })))}::jsonb, 'sending'
      WHERE (SELECT count(*) FROM access_brief_areas WHERE enabled_at IS NOT NULL AND
        (id::text || ':' || version) = ANY(${scope.map(a => a.id + ":" + a.version)}::text[])) = ${scope.length}
      ON CONFLICT DO NOTHING RETURNING token`;
    if (!claimed) return skip();
    let state: "sent" | "failed" | "unknown" = "sent";
    let problem = "";
    try { await send(text); } catch (e) {
      state = e instanceof Error && e.message === "unknown" ? "unknown" : "failed";
      problem = state === "unknown" ? "结果不明，避免重复发送" :
        destination.startsWith("group:") ? "请检查群机器人及加签配置" : "请检查钉钉身份、机器人权限及可见范围";
    }
    await sql`UPDATE access_brief_deliveries SET state=${state}, problem=${problem} WHERE token=${token}`;
    if (state !== "failed") history.push({ destination, day, slot, entries });
    states[state]++;
  }

  // Do group delivery first. Group membership is the administrator's explicit mapping, never inferred from a phone number.
  if (slot === "morning") for (const a of active) {
    const id = a.groupId;
    const group = catalog.groups.find(g => g.id === id && g.enabled);
    if (!id || !group) continue;
    if (!a.groupVersion || a.groupVersion !== group.enabledAt) { states.groupChanged++; continue; }
    const destination = "group:" + id;
    const rows = all.filter(r => eligible(a, r, slot, now) && +r.at >= Date.parse(group.enabledAt));
    const sheets = await s.previous(id, [...new Set(rows.filter(r => r.kind === "project").map(r => r.cluster))]);
    const seen = new Set(rows.filter(r => r.kind === "project" && sheets.has(r.cluster)).map(identity));
    for (const h of history) if (h.destination === destination) add(seen, h.entries);
    if (!a.weekly || monday(now)) {
      const title = a.name + (a.weekly ? " · 管理周报" : " · 片区早报");
      await deliver(destination, title, rows.filter(r => !seen.has(identity(r))), [a], text => s.group(id, title, text, group.enabledAt));
    }
    for (const h of history) if (h.destination === destination) add(seen, h.entries);
    covered.set(a.id, seen);
  }
  for (const reader of readers) {
    if (!reader.userid) continue;
    const scope = active.filter(a => a.members.includes(reader.id));
    const mine = personal(reader, scope, all, slot, now, false, progress);
    if (!mine.length) continue;
    const destination = "member:" + reader.id;
    const seen = new Set<string>();
    for (const h of history) if (h.destination === destination && (slot === "morning" || h.slot === slot || h.day === day)) add(seen, h.entries);
    let rows = mine.filter(r => !seen.has(identity(r)) && (slot === "urgent" || !scope.some(a => covered.get(a.id)?.has(identity(r)))));
    if (!rows.length) continue;
    if (slot === "urgent") {
      // Recheck immediately before reserving the batch. One changed project cannot suppress its neighbours.
      const current = await assignments(rows.map(r => r.key));
      rows = personal(reader, scope, rows, slot, now, false, current);
      if (!rows.length) { skip(); continue; }
    }
    const title = slot === "urgent" ? "天枢 · 48 小时内截止" : reader.settings.frequency === "weekly" ? "天枢 · 我的周报" : "天枢 · 我的订阅";
    const involved = scope.filter(a => a.personal && rows.some(r => eligible(a, r, slot, now) && (!a.weekly || monday(now))));
    await deliver(destination, title, rows, involved, async text => {
      const [live] = await audience(s, reader.id);
      if (!live?.userid || live.userid !== reader.userid || live.version !== reader.version || live.settings.frequency === "off") throw new Error("成员或订阅已变更");
      await sendPersonal(live.userid, title, text);
    });
  }
  return states;
}
