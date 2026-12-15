import { sql } from "@aihot/backend/db";
import type { Activity, ModelList } from "../types.ts";
import {
  boards,
  nextCycle,
  type Board,
  type Catalog,
  type ModelDetail,
  type ModelEntry,
  type Offers,
  type Ranking,
  type Wallet,
} from "../catalog.ts";
import { origin, products, requestPath, terms } from "./source.ts";
import { paths } from "./catalog.ts";

const fresh = () => sql`payload IS NOT NULL AND checked_at >= now() - interval '24 hours'`;
export async function catalog(): Promise<Catalog> {
  const sources = await sql<{ feed: string; payload: Ranking | ModelList }[]>`
    SELECT feed, payload FROM frontier_feeds WHERE ${fresh()} AND feed = ANY(${["models", ...Object.keys(paths).filter((k) => k !== "tokens")]}::text[])`;
  const prices = sources.find((r) => r.feed === "models")?.payload as ModelList | undefined;
  const result: Catalog = {
    rows: [],
    boards: {},
    available: sources.map((r) => r.feed),
    sources: sources.map((r) => r.payload.canonical),
    updated: prices?.updated ?? "",
    exchange: prices?.exchange ?? "",
    terms,
  };
  const models = new Map<string, ModelEntry>();
  for (const m of prices?.models ?? []) models.set(m.id, { ...m, ranks: {}, priced: true, open: false, domestic: false, best: false });
  const rankings = new Map(sources.filter((s) => s.feed !== "models").map((s) => [s.feed, s.payload as Ranking]));
  for (const key of Object.keys(boards) as Board[]) {
    const board = rankings.get(key);
    if (!board) continue;
    const { coverage, canonical, updated } = board;
    result.boards[key] = { coverage, canonical, updated };
    for (const r of board.rows) {
      if (!models.has(r.id))
        models.set(r.id, {
          ...r,
          rank: null,
          score: "—",
          input: "—",
          output: "—",
          cached: "—",
          typical: "—",
          context: "—",
          official: null,
          canonical: origin + "/leaderboard/" + r.id,
          priced: false,
          open: false,
          domestic: false,
          best: false,
          ranks: {},
        });
      const m = models.get(r.id)!;
      m.date = r.date;
      m.ranks[key] = { rank: r.rank, score: r.score };
      if (key === "overall") {
        m.rank = r.rank;
        m.score = r.score;
      }
    }
  }
  for (const key of ["open", "domestic", "value"] as const) {
    for (const r of rankings.get(key)?.rows ?? []) {
      const m = models.get(r.id);
      if (m) m[key === "value" ? "best" : key] = true;
    }
  }
  const details = await sql<{ id: string; counts: Record<string, string>; context: string; updated: string; canonical: string }[]>`
    SELECT substring(feed from 8) AS id, payload->'counts' AS counts, payload->>'context' AS context,
      payload->>'updated' AS updated, payload->>'canonical' AS canonical FROM frontier_feeds WHERE feed LIKE 'detail:%' AND ${fresh()}`;
  for (const d of details) {
    const m = models.get(d.id);
    if (m) {
      m.detail = { counts: d.counts, context: d.context, updated: d.updated, canonical: d.canonical, tests: [] };
      if (!m.priced && d.context) m.context = d.context;
    }
  }
  result.rows = [...models.values()];
  return result;
}

export async function detail(id: string) {
  const [d] = await sql<{ payload: ModelDetail }[]>`
    SELECT payload FROM frontier_feeds WHERE feed = ${"detail:" + id} AND ${fresh()}
      AND EXISTS (SELECT 1 FROM frontier_feeds f, LATERAL jsonb_array_elements(coalesce(f.payload->'rows', f.payload->'models')) a
        WHERE f.feed IN ('overall','models') AND ${fresh()} AND a->>'id'=${id})`;
  return d?.payload ?? null;
}

export async function calendar() {
  const sources = await sql<{ feed: string; checked_at: Date; payload: Activity }[]>`
    SELECT feed, payload, checked_at FROM frontier_feeds WHERE ${fresh()} AND feed = ANY(${Object.keys(products).flatMap((k) => [k, "history:" + k])}::text[])`;
  return Object.keys(products).map((key) => {
    const recent = sources.find((r) => r.feed === key);
    const full = sources.find((r) => r.feed === "history:" + key);
    const items = new Map(full?.payload.events.map((e) => [e.id, e]));
    for (const e of recent?.payload.events ?? []) items.set(e.id, e);
    return {
      key,
      name: products[key]!,
      last: recent?.checked_at.toISOString(),
      history: full?.checked_at.toISOString(),
      events: [...items.values()],
      canonical: origin + requestPath(key),
      historyUrl: origin + requestPath("history:" + key),
      terms,
    };
  });
}

async function activeOffers() {
  const [data] = await sql<{ payload: Offers }[]>`SELECT payload FROM frontier_feeds WHERE feed = 'tokens' AND ${fresh()}`;
  return data?.payload;
}

export async function wallet(owner: string): Promise<Wallet> {
  const state = await activeOffers();
  const rows = state?.rows ?? [];
  const claims = await sql<{ offer: string; claimed_at: Date }[]>`SELECT offer, claimed_at FROM frontier_claims WHERE owner=${owner}`;
  const claimed: Record<string, string> = {};
  const now = new Date();
  for (const c of claims) {
    const r = rows.find((item) => item.id === c.offer);
    if (r && (nextCycle(r, +c.claimed_at) ?? Infinity) > +now) claimed[c.offer] = c.claimed_at.toISOString();
  }
  return { owner, claimed, now: now.toISOString(), rows, canonical: origin + "/free-tokens", updated: state?.updated ?? "", terms };
}

export async function mark(owner: string, body: unknown) {
  const b = body as { id?: string; claimed?: boolean; previous?: string; restore?: string; owner?: string } | null;
  if (!b || b.owner !== owner || typeof b.claimed !== "boolean" || typeof b.id !== "string") return null;
  const row = (await activeOffers())?.rows.find((r) => r.id === b.id);
  if (!row) return null;
  if (!b.claimed) {
    if (typeof b.previous !== "string" || !Number.isFinite(Date.parse(b.previous))) return null;
    await sql`DELETE FROM frontier_claims WHERE owner=${owner} AND offer=${row.id} AND date_trunc('millisecond',claimed_at)=${new Date(b.previous)}`;
  } else {
    const [c] = await sql<{ claimed_at: Date }[]>`SELECT claimed_at FROM frontier_claims WHERE owner=${owner} AND offer=${row.id}`;
    if (!c || (nextCycle(row, +c.claimed_at) ?? Infinity) <= Date.now()) {
      if (b.restore !== undefined && typeof b.restore !== "string") return null;
      const time = b.restore === undefined ? new Date() : new Date(b.restore);
      if (!Number.isFinite(+time) || +time > Date.now() || (nextCycle(row, +time) ?? Infinity) <= Date.now()) return null;
      await sql`INSERT INTO frontier_claims(owner,offer,claimed_at) VALUES (${owner},${row.id},${time}) ON CONFLICT(owner,offer)
        DO UPDATE SET claimed_at=excluded.claimed_at WHERE date_trunc('millisecond',frontier_claims.claimed_at)=${c?.claimed_at ?? null}`;
    }
  }
  const state = await wallet(owner);
  return { owner, claimed: state.claimed, now: state.now };
}
