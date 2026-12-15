import { sql } from "@aihot/backend/db";
import type { BookmarkTarget } from "@aihot/contracts/access";
import { originalLink, type Activity, type Briefing, type ModelList, type News } from "../types.ts";
import { origin, requestPath, terms } from "./source.ts";

// Never serve a partial bootstrap or leave an unchecked copy online indefinitely.
const fresh = () => sql`checked_at >= now() - interval '24 hours' AND payload IS NOT NULL`;
const ready = () => sql`EXISTS (SELECT 1 FROM frontier_feeds WHERE feed = 'news' AND ${fresh()} AND payload->>'page' IS NULL)`;

// Omit stories about the aggregator as a whole, keeping the original text and attribution intact.
const storyText = () => sql`lower(concat_ws(' ', item->>'title', item->>'summary', item#>>'{source,name}'))`;
const visible = () => sql`strpos(${storyText()}, 'aihot') = 0`;

export function readerLists() {
  return { "/ai": sql`SELECT 1 FROM frontier_feeds WHERE ${fresh()} AND
    ((feed = 'models') OR (feed = 'news' AND payload->>'page' IS NULL AND EXISTS (SELECT 1 FROM frontier_news WHERE ${visible()}))
      OR jsonb_array_length(coalesce(payload->'events', '[]'::jsonb)) > 0)` };
}

export async function briefing(query: { q?: unknown; page?: unknown }): Promise<Briefing> {
  const q = typeof query.q === "string" ? query.q.trim().slice(0, 60) : "";
  const feeds = await sql<{ feed: string; checked_at: Date; payload: ModelList | Omit<Activity, "canonical"> }[]>`
    SELECT feed, checked_at, payload FROM frontier_feeds WHERE ${fresh()} AND payload->>'page' IS NULL ORDER BY feed`;
  const times: Record<string, string> = {};
  const activity: Activity[] = [];
  let models: ModelList | null = null;
  for (const row of feeds) {
    times[row.feed] = row.checked_at.toISOString();
    if (row.feed === "models") models = row.payload as ModelList;
    else if (row.feed !== "news") activity.push({ ...(row.payload as Omit<Activity, "canonical">), canonical: origin + requestPath(row.feed) });
  }
  const filter = sql`WHERE ${visible()} ${q ? sql`AND strpos(${storyText()}, lower(${q})) > 0` : sql``}`;
  const [count] = times.news ? await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM frontier_news ${filter}` : [];
  const total = count?.n ?? 0;
  const size = 25;
  const pages = Math.max(1, Math.ceil(total / size));
  const page = Math.min(pages, Math.max(1, typeof query.page === "string" && /^\d+$/.test(query.page) ? Number(query.page) : 1));
  const rows = total ? await sql<{ item: News }[]>`SELECT item FROM frontier_news ${filter}
    ORDER BY discovered_at DESC, id DESC LIMIT ${size} OFFSET ${(page - 1) * size}` : [];
  return { news: rows.map((r) => r.item), models, activity, times, total, page, pages, q, terms };
}

export async function bookmarks(keys: string[]): Promise<BookmarkTarget[]> {
  const targets: BookmarkTarget[] = [];
  const news = keys.filter(k => k.startsWith("ai:")).map(k => k.slice(3));
  if (news.length) {
    const rows = await sql<{ item: News }[]>`SELECT item FROM frontier_news WHERE id = ANY(${news}::text[]) AND ${ready()} AND ${visible()}`;
    for (const { item } of rows) targets.push({
      key: "ai:" + item.id, title: item.title, summary: item.summary, source: item.source.name,
      href: originalLink(item.links.original), external: true, provenance: { ...item, terms },
    });
  }
  const models = new Set(keys.filter(k => k.startsWith("model:")).map(k => k.slice(6)));
  if (models.size) {
    const [row] = await sql<{ payload: ModelList }[]>`SELECT payload FROM frontier_feeds WHERE feed = 'models' AND ${fresh()}`;
    for (const m of row?.payload.models ?? []) {
      if (models.has(m.id)) targets.push({
        key: "model:" + m.id, title: m.name, source: m.vendor,
        summary: `每百万 Token · 输入 ${m.input} · 输出 ${m.output}`,
        href: `/ai?tab=models&q=${encodeURIComponent(m.name)}`, provenance: { canonical: m.canonical, terms, original: m.official },
      });
    }
  }
  return targets;
}
