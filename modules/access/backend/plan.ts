import { sql } from "@aihot/backend/db";
import { listedCondition, browsedCondition } from "@aihot/backend/publication/scope";
import { beijingDate, beijingTime } from "@aihot/contracts/time";
import { emptyWatch, type Area } from "../brief.ts";
import type { Stage } from "../market.ts";
import type { Candidate, Entry, Supply } from "./feed.ts";
import type { Reader, Rule } from "./areas.ts";

const DAY = 86400000;
export type Slot = "morning" | "urgent";
export type Story = Candidate & { province: string | null };

export async function stories(s: Supply, now: Date, includeMentions = false): Promise<Story[]> {
  const since = new Date(+now - 7 * DAY);
  const [projects, extra, rows] = await Promise.all([
    s.projects(now), s.news(since, includeMentions),
    sql<{ id: string; title: string; tags: string[]; category: string; source_id: string | null; detail: string; regular: boolean; at: Date; fact: string | null }[]>`
      SELECT p.article_id AS id, p.title, p.tags, p.category, p.timeline_at AS at, p.fact_id::text AS fact,
        CASE WHEN s.enabled THEN p.source_id END AS source_id, left(coalesce(p.summary,''),600) AS detail,
        ((p.selected OR p.category IN ('policy','research')) AND ${browsedCondition(now)}) AS regular
      FROM publications p JOIN sources s ON s.id=p.source_id WHERE ${listedCondition(now)} AND s.participation_mode='editorial' AND p.timeline_at BETWEEN ${since} AND ${now}
        AND p.category <> 'procurement'
      ORDER BY p.timeline_at DESC, p.article_id`,
  ]);
  const articles: Candidate[] = rows.map(r => ({
    sourceId: r.source_id ?? undefined, detail: r.detail, watchOnly: !r.regular,
    key: "item:" + r.id, cluster: r.fact ? "fact:" + r.fact : "item:" + r.id, title: r.title, location: r.title,
    kind: r.category === "research" || r.category === "policy" ? r.category : "power", at: r.at, tags: r.tags,
  }));
  const originals = new Map([...articles, ...extra].map(r => [r.key, r]));
  for (const project of projects) {
    if (project.cluster.startsWith("web-")) project.sourceId = originals.get("item:" + project.cluster.slice(4))?.sourceId;
  }
  for (const doc of extra) {
    const original = originals.get(doc.cluster);
    if (original) { doc.sourceId = original.sourceId; doc.detail = original.detail; }
  }
  const docs = new Set(extra.map(r => r.cluster));
  const combined = [...projects, ...extra, ...articles.filter(r => !docs.has(r.key))];
  return combined.filter(r => r.at <= now).map(r => ({ ...r, province: s.region(r.location), mentions: r.mentions && folded(r.mentions) }))
    .sort((a, b) => (a.due ?? "z").localeCompare(b.due ?? "z") || +b.at - +a.at || a.key.localeCompare(b.key));
}

export function matches(area: Area, story: Story) {
  if (story.watchOnly || !story.province || !area.provinces.includes(story.province) || !area.kinds.includes(story.kind)) return false;
  return story.kind !== "project" || ((!story.maybe || area.maybe) && (!area.lines.length || area.lines.includes(story.line ?? "")));
}
export const monday = (now: Date) => new Date(beijingDate(now) + "T00:00:00Z").getUTCDay() === 1;
export function eligible(a: Rule, story: Story, slot: Slot, now: Date) {
  if (story.at < a.since || !matches(a, story)) return false;
  if (slot === "urgent") {
    return !a.weekly && story.kind === "project" && !story.maybe && !!story.due &&
      +new Date(story.due) > +now && +new Date(story.due) <= +now + 2 * DAY;
  }
  return +story.at >= +now - 7 * DAY;
}
function hasField(story: Story, tags: string[]) {
  return tags.some(t => story.tags?.includes(t) || story.title.includes(t));
}

const folded = (s: string) => s.normalize("NFKC").toLowerCase().replace(/\s+/g, " ");
function matcher(list: string[]) {
  const patterns = list.map(term => {
    const word = folded(term).trim();
    // An English abbreviation must be a token, including next to Chinese characters.
    if (/^[a-z0-9]+$/.test(word)) {
      const re = new RegExp(`(^|[^a-z0-9])${word}($|[^a-z0-9])`);
      return (text: string) => re.test(text);
    }
    return (text: string) => text.includes(word);
  });
  return (text: string) => patterns.some(match => match(text));
}

/** A deadline for a responsible member may bypass interests. Pause always wins. */
export function personal(reader: Reader, areas: Rule[], all: Story[], slot: Slot, now: Date, preview = false,
  progress?: ReadonlyMap<string, { member: number; stage: Stage; reachable?: boolean }>) {
  const p = reader.settings;
  if (p.frequency === "off" || (slot === "morning" && p.frequency === "urgent")) return [];
  if (!preview && slot === "morning" && p.frequency === "weekly" && !monday(now)) return [];
  const assigned = areas.filter(a => a.personal && a.members.includes(reader.id));
  const tags = [...p.fields, ...(p.useSaved ? reader.saved : [])];
  const explicit = p.frequency === "daily" || p.frequency === "weekly";
  const w = p.watch ?? emptyWatch;
  const provinces = explicit ? w.provinces : [];
  const picked = new Map<string, Story>();
  const excluded = matcher(w.exclude), place = matcher(w.places), business = matcher(w.keywords);
  const client = matcher(p.clients), customer = matcher(w.companies), rival = matcher(w.competitors);
  for (const story of all) {
    const areaHit = assigned.some(a => (preview || slot === "urgent" || !a.weekly || monday(now)) && eligible(a, story, slot, now));
    const deal = progress?.get(story.key);
    if (deal?.stage === "won" || deal?.stage === "lost") continue;
    if (slot === "urgent") {
      const due = story.due ? Date.parse(story.due) : 0;
      const responsible = deal && deal.member === reader.id && deal.stage !== "bid" && !story.maybe &&
        story.kind === "project" && due > +now && due <= +now + 2 * DAY;
      if (deal?.stage === "bid") continue;
      if (deal && deal.reachable !== false ? responsible : areaHit) picked.set(story.key, story);
      continue;
    }
    if ((reader.updated_at && story.at < reader.updated_at) || !p.kinds.includes(story.kind)) continue;
    const location = folded([story.location, story.title, story.buyer].join(" "));
    const text = folded([location, story.detail, story.line, story.winner, ...(story.tags ?? [])].join(" "));
    if (excluded(text) || (w.places.length && !place(location))) continue;
    const region = !!story.province && provinces.includes(story.province);
    if (provinces.length && !region) continue;
    const keyword = business(text);
    const local = region || w.places.length > 0;
    const source = !!story.sourceId && w.sources.includes(story.sourceId);
    const subscribed = explicit && +story.at >= +now - 7 * DAY;
    const watch = subscribed && (!reader.watch_since || story.at >= reader.watch_since);
    if (story.kind === "project") {
      // Self-service watches never add ambiguous projects to a group or an urgent slot.
      if (!areaHit && !(watch && (local || source || keyword || customer(folded(story.buyer || story.title))) && story.province && !story.maybe)) continue;
      if (p.muted.includes(story.line ?? "") || (p.lines.length && !p.lines.includes(story.line ?? "")) ||
          (p.clients.length && !client(folded(story.buyer || story.title))) || (w.keywords.length && !keyword)) continue;
      picked.set(story.key, story);
      continue;
    }
    const company = customer(text);
    const customerMention = company && story.event && !customer(folded([story.title, story.buyer].join(" ")));
    const competitor = rival(folded(story.event ? story.winner ?? "" : story.title));
    // A supplier can appear in a list of bidders without winning any lot.
    const mention = story.event && (rival(text) || (!!story.mentions && rival(story.mentions)));
    const reason = competitor ? "竞对" + (story.event ?? "动态") : mention ? "公告提及竞对" :
      customerMention ? "公告提及客户" : company ? "客户" + (story.event ?? "动态") : source ? "关注信源" : keyword ? "业务词" : "";
    const routine = !story.watchOnly && (areaHit || (subscribed && (story.kind === "ai" || hasField(story, tags))) || (watch && local)) &&
      (story.kind === "ai" || !tags.length || hasField(story, tags));
    if (!routine && !(watch && reason)) continue;
    if (picked.has(story.cluster)) continue;
    picked.set(story.cluster, watch && reason ? { ...story, why: reason } : story);
  }
  // The bulletin and its screened project may arrive in either order.
  const rows = [...picked.values()];
  const notices = new Set(rows.filter(r => r.kind === "project").map(r => r.cluster));
  return rows.filter(r => !r.key.startsWith("item:") || !notices.has("web-" + r.key.slice(5)));
}

export const units = (rows: Entry[]) => new Set(rows.map(r => r.cluster)).size;
export function entry({ key, cluster, kind, line, due, why }: Story): Entry {
  return { key, cluster, kind, line, due, ...(why ? { why } : {}) };
}

/** A notice may contain hundreds of matching lots. Keep every link inside the authenticated edition. */
export function digest(title: string, rows: Story[], link: string) {
  const grouped = new Map<string, Story[]>();
  for (const row of rows) {
    const group = grouped.get(row.cluster) ?? [];
    group.push(row);
    grouped.set(row.cluster, group);
  }
  const safe = (s: string) => s.replace(/[\x00-\x1f\\*#\[\]()<>@_~|]/g, " ").trim().slice(0, 48);
  const highlights = [...grouped.values()].slice(0, 3).map(group => {
    const r = group[0]!;
    const location = r.province ? r.province + " · " : "";
    const due = r.due ? " · " + beijingDate(new Date(r.due)).slice(5) + " " + beijingTime(new Date(r.due)).slice(0, 5) + " 截止" : "";
    const text = r.kind === "ai" ? "AI 前沿 · 电力相关动态" : safe(r.title);
    const count = group.length > 1 && r.kind === "project" ? "等 " + group.length + " 项" : "";
    return "- " + (r.why ? safe(r.why) + " · " : "") + location + (r.maybe ? "待确认 · " : "") + text + count + due;
  });
  const projects = rows.filter(r => r.kind === "project").length;
  const intro = grouped.size + " 条更新" + (projects ? "，涉及 " + projects + " 个项目或标包" : "");
  return ["#### " + safe(title), intro, ...highlights, "[查看全部并跟进](" + link + ")"].join("\n\n");
}
