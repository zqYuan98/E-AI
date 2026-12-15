// Topic tags gaining attention: how many listed reports used each over the last seven days, against the
// seven before. The site's channels name their automatic topics from it; no model is called.
import type { CategoryKey } from "@aihot/contracts/taxonomy";
import { sql } from "../db.ts";
import { isCacheNotifyConnected, matchesCacheScope, registerLocalCacheInvalidator } from "../lib/cache-notify.ts";
import { cachedByKey } from "../lib/cache.ts";
import { categoriesCondition } from "./items.ts";
import { browsedCondition, listedCondition } from "./scope.ts";

export interface TrendingTag {
  tag: string;
  /** Listed reports with the tag in the last seven days. */
  recent: number;
  /** The same in the seven days before. */
  before: number;
}

const WEEK_MS = 7 * 86400_000;
/** Fewer uses than this in the last week is no topic yet. */
const MIN_RECENT = 2;

export interface TrendingQuery {
  categories: readonly CategoryKey[];
  /** The tags that may become topics (the pack's topic tags). */
  tags: readonly string[];
  limit: number;
}

/** The tags used most in the last week, a rise over the week before counting once more; ties by name. */
export async function readTrendingTags(q: TrendingQuery, now = new Date()): Promise<TrendingTag[]> {
  if (!q.tags.length) return [];
  const rows = await sql<TrendingTag[]>`
    SELECT t AS tag,
      count(*) FILTER (WHERE p.timeline_at > ${new Date(now.getTime() - WEEK_MS)})::int AS recent,
      count(*) FILTER (WHERE p.timeline_at <= ${new Date(now.getTime() - WEEK_MS)})::int AS before
    FROM publications p CROSS JOIN LATERAL unnest(p.tags) t
    WHERE ${listedCondition(now)} ${categoriesCondition(q.categories)}
      AND p.timeline_at > ${new Date(now.getTime() - 2 * WEEK_MS)} AND t = ANY(${q.tags as string[]})
    GROUP BY t`;
  const score = (r: TrendingTag) => r.recent + Math.max(0, r.recent - r.before);
  return rows.filter((r) => r.recent >= MIN_RECENT)
    .sort((a, b) => score(b) - score(a) || b.recent - a.recent || a.tag.localeCompare(b.tag))
    .slice(0, q.limit);
}

/** The same, kept an hour: readers' pages read it, and topics need not move faster than that. */
export const loadTrendingTags = cachedByKey(
  (q: TrendingQuery) => JSON.stringify([q.categories, q.tags, q.limit]),
  (q: TrendingQuery) => readTrendingTags(q),
  { freshMs: 3600_000, maxStaleMs: 3600_000, maxKeys: 20 },
);

/** Overview of active subjects. Count the same fact only once per subject, even with several reports.
 * A shared story can still have several independent developments. Never repeat the same lead on the page. */
export async function readTopicHighlights(categories: readonly CategoryKey[], tags: readonly string[], now = new Date()) {
  const week = new Date(+now - WEEK_MS);
  const since = new Date(+now - 30 * 86400_000);
  const rows = await sql<{ tag: string; recent: number; total: number; id: string; title: string; at: Date; event: string }[]>`
    WITH hits AS (
      SELECT DISTINCT ON (tag, coalesce('f:' || p.fact_id, 'a:' || p.article_id))
        tag, coalesce('f:' || p.fact_id, 'a:' || p.article_id) AS event,
        p.article_id AS id, p.title, p.timeline_at AS at
      FROM publications p CROSS JOIN LATERAL unnest(p.tags) tag
      WHERE ${browsedCondition(now)} ${categoriesCondition(categories)}
        AND p.timeline_at >= ${since} AND p.timeline_at <= ${now} AND tag = ANY(${[...tags]}::text[])
      ORDER BY tag, coalesce('f:' || p.fact_id, 'a:' || p.article_id), p.timeline_at DESC, p.article_id
    ), ranked AS (
      SELECT *, (count(*) OVER (PARTITION BY tag))::int AS total,
        (count(*) FILTER (WHERE at >= ${week}) OVER (PARTITION BY tag))::int AS recent,
        row_number() OVER (PARTITION BY tag ORDER BY at DESC, id) AS n FROM hits
    )
    SELECT tag, recent, total, id, title, at, event FROM ranked WHERE n <= ${tags.length}
    ORDER BY recent DESC, total DESC, tag, n`;
  const used = new Set<string>();
  const highlights = new Map<string, { tag: string; recent: number; total: number; lead: { id: string; title: string; at: string } | null }>();
  for (const { tag, recent, total, id, title, at, event } of rows) {
    if (!highlights.has(tag)) highlights.set(tag, { tag, recent, total, lead: null });
    const field = highlights.get(tag)!;
    if (field.lead || used.has(event)) continue;
    used.add(event);
    field.lead = { id, title, at: at.toISOString() };
  }
  return [...highlights.values()];
}

// Leads include titles. Drop them with the publication lists when a story is withdrawn.
export const loadTopicHighlights = cachedByKey(
  (q: Pick<TrendingQuery, "categories" | "tags">) => JSON.stringify([q.categories, q.tags]),
  q => readTopicHighlights(q.categories, q.tags),
  { freshMs: 60_000, maxStaleMs: 60_000, maxKeys: 4, listenHealthy: isCacheNotifyConnected, requireListen: true },
);

registerLocalCacheInvalidator(scope => {
  if (matchesCacheScope(scope, ["lists"])) loadTopicHighlights.clear();
});
