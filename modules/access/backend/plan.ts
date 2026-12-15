import { sql } from "@aihot/backend/db";
import { browsedCondition } from "@aihot/backend/publication/scope";
import { beijingDate, beijingTime } from "@aihot/contracts/time";
import type { Area } from "../brief.ts";
import type { Candidate, Entry, Supply } from "./feed.ts";
import type { Reader, Rule } from "./areas.ts";

const DAY = 86400000;
export type Slot = "morning" | "urgent";
export type Story = Candidate & { province: string | null };

export async function stories(s: Supply, now: Date): Promise<Story[]> {
  const since = new Date(+now - 7 * DAY);
  const [projects, extra, rows] = await Promise.all([
    s.projects(now), s.news(since),
    sql<{ id: string; title: string; tags: string[]; category: string; at: Date; fact: string | null }[]>`
      SELECT p.article_id AS id, p.title, p.tags, p.category, p.timeline_at AS at, p.fact_id::text AS fact
      FROM publications p WHERE ${browsedCondition(now)} AND p.timeline_at BETWEEN ${since} AND ${now}
        AND (p.selected OR p.category IN ('policy','research')) AND p.category <> 'procurement'
      ORDER BY p.timeline_at DESC, p.article_id`,
  ]);
  const articles: Candidate[] = rows.map(r => ({
    key: "item:" + r.id, cluster: r.fact ? "fact:" + r.fact : "item:" + r.id, title: r.title, location: r.title,
    kind: r.category === "research" || r.category === "policy" ? r.category : "power", at: r.at, tags: r.tags,
  }));
  const docs = new Set(extra.map(r => r.cluster));
  const combined = [...projects, ...extra, ...articles.filter(r => !docs.has(r.key))];
  return combined.filter(r => r.at <= now).map(r => ({ ...r, province: s.region(r.location) }))
    .sort((a, b) => (a.due ?? "z").localeCompare(b.due ?? "z") || +b.at - +a.at || a.key.localeCompare(b.key));
}

export function matches(area: Area, story: Story) {
  if (!story.province || !area.provinces.includes(story.province) || !area.kinds.includes(story.kind)) return false;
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

/** A deadline for a responsible member may bypass interests. Pause always wins. */
export function personal(reader: Reader, areas: Rule[], all: Story[], slot: Slot, now: Date) {
  const p = reader.settings;
  if (p.frequency === "off" || (slot === "morning" && p.frequency === "urgent")) return [];
  if (slot === "morning" && p.frequency === "weekly" && !monday(now)) return [];
  const assigned = areas.filter(a => a.personal && a.members.includes(reader.id));
  const tags = [...p.fields, ...(p.useSaved ? reader.saved : [])];
  const explicit = p.frequency === "daily" || p.frequency === "weekly";
  return all.filter(story => {
    const areaHit = assigned.some(a => (slot === "urgent" || !a.weekly || monday(now)) && eligible(a, story, slot, now));
    if (slot === "urgent") return areaHit;
    if (reader.updated_at && story.at < reader.updated_at) return false;
    if (!p.kinds.includes(story.kind)) return false;
    if (story.kind === "project") {
      return areaHit && !p.muted.includes(story.line ?? "") && (!p.lines.length || p.lines.includes(story.line ?? "")) &&
        (!p.clients.length || p.clients.some(c => (story.buyer || story.title).includes(c)));
    }
    // Only an explicit individual opt-in can expand beyond the managed provinces.
    if (!areaHit && !(explicit && (story.kind === "ai" || hasField(story, tags)))) return false;
    return story.kind === "ai" || !tags.length || hasField(story, tags);
  });
}

export const units = (rows: Entry[]) => new Set(rows.map(r => r.cluster)).size;
export function entry({ key, cluster, kind, line, due }: Story): Entry {
  return { key, cluster, kind, line, due };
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
    return "- " + location + (r.maybe ? "待确认 · " : "") + text + count + due;
  });
  const projects = rows.filter(r => r.kind === "project").length;
  const intro = grouped.size + " 条更新" + (projects ? "，涉及 " + projects + " 个项目或标包" : "");
  return ["#### " + safe(title), intro, ...highlights, "[查看全部并跟进](" + link + ")"].join("\n\n");
}
