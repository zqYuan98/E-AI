import { sql, type Tx } from "@aihot/backend/db";
import { SITE } from "@aihot/site";
import { conditionalFetch } from "@aihot/backend/lib/http-fetch";
import { collectionOn } from "@aihot/backend/operations/switches";
import { serverModules } from "@aihot/backend/modules";
import { modelPrices, newsPage, nextCheck, origin, products, requestPath, resetActivity, type Checkpoint } from "./source.ts";
import { modelDetail, offers, paths, ranking } from "./catalog.ts";
import { terms } from "./source.ts";
import type { News } from "../types.ts";

export const memberSite = () => serverModules().some((m) => m.name === "access" && m.httpBefore);

interface State {
  url: string;
  etag: string | null;
  last_modified: string | null;
  next_at: Date;
  payload: Checkpoint | null;
}

async function applyNews(tx: Tx, updates: Map<string, News | null>) {
  const remove: string[] = [];
  const write: News[] = [];
  for (const [id, item] of updates) {
    if (item) write.push(item);
    else remove.push(id);
  }
  if (remove.length) await tx`DELETE FROM frontier_news WHERE id = ANY(${remove}::text[])`;
  if (write.length) await tx`
    INSERT INTO frontier_news (id, discovered_at, item)
    SELECT item->>'id', (item->>'discoveredAt')::timestamptz, item
    FROM jsonb_array_elements(${tx.json(write as never)}::jsonb) AS item
    ON CONFLICT (id) DO UPDATE SET discovered_at = EXCLUDED.discovered_at, item = EXCLUDED.item`;
}

/** One page per feed and tick. The cursor and the corresponding page commit together. */
export async function syncFeed(feed: string, now: Date, read: typeof conditionalFetch) {
  const [prev] = await sql<State[]>`SELECT * FROM frontier_feeds WHERE feed = ${feed}`;
  if (prev && prev.next_at > now) return "idle";
  const checkpoint = feed === "news" ? prev?.payload ?? undefined : undefined;
  const url = origin + requestPath(feed, checkpoint);
  const cache = url === prev?.url ? { etag: prev.etag, lastModified: prev.last_modified } : undefined;
  const minimum = feed === "news" ? 120 : feed === "tokens" ? 1800 : products[feed] ? 900
    : feed.startsWith("history:") ? 21600 : 1800;
  let next = new Date(+now + minimum * 1000);
  let fault = "network";
  try {
    const result = await read(url, {
      cache, timeoutMs: 16_000, maxBytes: 8 * 1024 * 1024, maxRedirects: 0,
      headers: { "user-agent": SITE.crawlerName, "accept-encoding": "gzip", accept: url.endsWith(".md") ? "text/markdown" : "application/json" },
    });
    const res = result.response;
    next = nextCheck(res.headers, now, minimum);
    // An error's no-store applies to the error body, not to the last successful sync.
    // Hide restricted feeds immediately, but keep the checkpoint in case access returns.
    if ([401, 403, 404].includes(res.status)
      || ([200, 304].includes(res.status) && /\bno-store\b/i.test(res.headers.get("cache-control") ?? ""))) {
      const reason = res.status < 400 ? "no-store" : `HTTP ${res.status}`;
      await sql`INSERT INTO frontier_feeds (feed, url, next_at, fault) VALUES (${feed}, ${url}, ${next}, ${reason})
        ON CONFLICT (feed) DO UPDATE SET checked_at = NULL, next_at = EXCLUDED.next_at, fault = EXCLUDED.fault`;
      return reason;
    }
    if (res.status === 410 || (res.status === 409 && feed === "news")) {
      await sql.begin(async (tx) => {
        if (feed === "news") await tx`DELETE FROM frontier_news`;
        await tx`INSERT INTO frontier_feeds (feed, url, next_at, fault) VALUES (${feed}, ${url}, ${next}, ${String(res.status)})
          ON CONFLICT (feed) DO UPDATE SET payload = NULL, checked_at = NULL, updated_at = NULL, etag = NULL,
            last_modified = NULL, next_at = EXCLUDED.next_at, fault = EXCLUDED.fault`;
      });
      return "unavailable";
    }
    if (result.notModified && cache) {
      await sql`UPDATE frontier_feeds SET next_at = ${next}, checked_at = ${now}, fault = NULL,
        etag = ${result.cache.etag ?? null}, last_modified = ${result.cache.lastModified ?? null} WHERE feed = ${feed}`;
      return "unchanged";
    }
    if (res.status !== 200) { fault = `HTTP ${res.status}`; throw new Error(fault); }
    fault = "format";
    const text = res.text();
    const page = feed === "news" ? newsPage(text, checkpoint) : null;
    const canonical = url.replace(/\.md$/, "");
    const payload = page ? page.checkpoint
      : feed === "models" ? modelPrices(text)
      : feed === "tokens" ? offers(text, canonical, terms)
      : feed.startsWith("detail:") ? modelDetail(text, canonical)
      : paths[feed] ? ranking(feed, text, canonical)
      : resetActivity(feed.replace(/^history:/, ""), text);
    // A continuation is a different resource, never a re-poll of the previous URL.
    if (page?.more) next = nextCheck(new Headers({ "retry-after": res.headers.get("retry-after") ?? "" }), now, 1);
    fault = "storage";
    await sql.begin(async (tx) => {
      if (page) await applyNews(tx, page.updates);
      await tx`INSERT INTO frontier_feeds (feed, url, etag, last_modified, next_at, checked_at, updated_at, payload)
        VALUES (${feed}, ${url}, ${result.cache.etag ?? null}, ${result.cache.lastModified ?? null}, ${next}, ${now}, ${now}, ${tx.json(payload as never)})
        ON CONFLICT (feed) DO UPDATE SET url = EXCLUDED.url, etag = EXCLUDED.etag, last_modified = EXCLUDED.last_modified,
          next_at = EXCLUDED.next_at, checked_at = EXCLUDED.checked_at, updated_at = EXCLUDED.updated_at, payload = EXCLUDED.payload, fault = NULL`;
    });
    return page?.more ? "more" : "updated";
  } catch {
    await sql`INSERT INTO frontier_feeds (feed, url, next_at, fault) VALUES (${feed}, ${url}, ${next}, ${fault})
      ON CONFLICT (feed) DO UPDATE SET next_at = EXCLUDED.next_at, fault = EXCLUDED.fault`;
    return fault;
  }
}

export async function syncFrontier() {
  if (!memberSite() || !await collectionOn()) return {};
  // All routes share one host. An explicit rate limit pauses the other routes too.
  const [blocked] = await sql`SELECT 1 FROM frontier_feeds WHERE fault = 'HTTP 429' AND next_at > now() LIMIT 1`;
  if (blocked) return {};
  const results: Record<string, string> = {};
  const resets = Object.keys(products);
  // One extra model page per minute. Never burst through the upstream hourly quota.
  const [next] = await sql<{ key: string }[]>`
    WITH ids AS (
      SELECT 'detail:' || (r->>'id') AS key, min(ord) AS pos
      FROM frontier_feeds f, LATERAL jsonb_array_elements(coalesce(f.payload->'rows', f.payload->'models')) WITH ORDINALITY AS a(r,ord)
      WHERE feed IN ('overall','models') AND checked_at > now()-interval '24 hours'
      GROUP BY 1)
    SELECT key FROM ids LEFT JOIN frontier_feeds f ON f.feed=key
    WHERE f.next_at IS NULL OR f.next_at<=now() ORDER BY f.next_at NULLS FIRST, pos, key LIMIT 1`;
  const feeds = ["news", "models", ...resets, ...Object.keys(paths), ...resets.map(k => "history:" + k)];
  if (next) feeds.push(next.key);
  for (const feed of feeds) {
    if (!await collectionOn()) break;
    results[feed] = await syncFeed(feed, new Date(), conditionalFetch);
    if (results[feed] === "HTTP 429") break;
  }
  return results;
}
