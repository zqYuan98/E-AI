import { sql } from "@aihot/backend/db";
import type { BookmarkTarget } from "@aihot/contracts/access";
import { newsKinds, originalLink, type Activity, type Briefing, type ModelList, type News } from "../types.ts";
import type { AdminCheck } from "@aihot/contracts/admin";
import { boards } from "../catalog.ts";
import { catalog } from "./tools.ts";
import { origin, products, requestPath, terms } from "./source.ts";

// Never serve a partial bootstrap or leave an unchecked copy online indefinitely.
const fresh = () => sql`checked_at >= now() - interval '24 hours' AND payload IS NOT NULL`;
const ready = () => sql`EXISTS (SELECT 1 FROM frontier_feeds WHERE feed = 'news' AND ${fresh()} AND payload->>'page' IS NULL)`;

// Omit stories about the aggregator as a whole, keeping the original text and attribution intact.
const storyText = () => sql`lower(concat_ws(' ', item->>'title', item->>'summary', item#>>'{source,name}'))`;
const visible = () => sql`strpos(${storyText()}, 'aihot') = 0`;

export async function adminChecks(): Promise<AdminCheck[]> {
  if (!await sql`SELECT 1 FROM frontier_feeds LIMIT 1`.then(r => r.length)) {
    return [{ label: "AI 前沿与模型工具", state: "muted", note: "尚未同步，请检查信源采集开关", link: "/admin/settings" }];
  }
  const labels: Record<string, string> = { news: "AI 前沿", models: "模型价格", tokens: "免费额度",
    ...Object.fromEntries(Object.entries(boards).map(([key, name]) => [key, name + "榜"])),
    open: "开放权重", domestic: "国产模型", value: "性价比" };
  for (const [id, name] of Object.entries(products)) {
    labels[id] = name + " 近期重置";
    labels["history:" + id] = name + " 重置历史";
  }
  const rows = await sql<{ feed: string; fault: string | null; checked: Date | null; updated: Date | null; next: Date; partial: boolean; skipped: number }[]>`
    SELECT feed, fault, checked_at AS checked, updated_at AS updated, next_at AS next, payload->>'page' IS NOT NULL AS partial, coalesce((payload->>'skipped')::int, 0) AS skipped
    FROM frontier_feeds ORDER BY feed`;
  const reasons: Record<string, string> = { format: "数据格式变化", network: "连接失败", storage: "保存失败", "HTTP 429": "暂时限流", "410": "已撤回", "409": "等待重新同步" };
  const checks = Object.entries(labels).map(([id,label]): AdminCheck => {
    const row = rows.find(r => r.feed === id);
    if (!row) return { label, state: "muted", note: "等待首次同步" };
    const { checked, updated, next, fault, partial, skipped } = row;
    const age = checked ? (Date.now() - +checked) / 3600000 : Infinity;
    const note = fault ? (reasons[fault] ?? fault) + (age >= 24 ? "，已隐藏" : "，保留最近数据") :
      partial ? "首次同步中" : age >= 24 ? "超过 24 小时，已隐藏" : age >= 20 ? "即将过期" : skipped ? `有 ${skipped} 条活动资料不全，已跳过` : "正常";
    return { label, state: age >= 24 ? "bad" : fault || skipped || age >= 20 ? "warn" : partial ? "muted" : "ok", note,
      checked: checked?.toISOString(), updated: updated?.toISOString(), next: next.toISOString() };
  });
  const details = rows.filter(r => r.feed.startsWith("detail:"));
  const active = details.filter(r => r.checked && Date.now() - +r.checked < 86400000).length;
  const faults = details.filter(r => r.fault).length;
  checks.push({ label: "模型评测明细", state: faults ? "warn" : active ? "ok" : "muted",
    note: active + " 份可用" + (faults ? "，" + faults + " 份同步异常" : "，每分钟依次核对") });
  return checks;
}

export function readerLists() {
  return {
    "/ai": sql`SELECT 1 FROM frontier_news WHERE ${ready()} AND ${visible()} LIMIT 1`,
    "/models": sql`SELECT 1 FROM frontier_feeds WHERE feed IN ('overall','models') AND ${fresh()}`,
    "/resets": sql`SELECT 1 FROM frontier_feeds WHERE feed = ANY(${Object.keys(products)}::text[]) AND ${fresh()}`,
    "/free-tokens": sql`SELECT 1 FROM frontier_feeds WHERE feed = 'tokens' AND ${fresh()}`,
    "/claims": sql`SELECT 1 FROM frontier_feeds WHERE feed = 'tokens' AND ${fresh()}`,
  };
}

export async function briefing(query: { q?: unknown; page?: unknown; kind?: unknown; newsOnly?: unknown }): Promise<Briefing> {
  const q = typeof query.q === "string" ? query.q.trim().slice(0, 60) : "";
  const feeds = await sql<{ feed: string; checked_at: Date; payload: ModelList | Omit<Activity, "canonical"> }[]>`
    SELECT feed, checked_at, payload FROM frontier_feeds WHERE feed = ANY(${query.newsOnly === "1" ? ["news"] : ["news", "models", ...Object.keys(products)]}::text[]) AND ${fresh()} AND payload->>'page' IS NULL ORDER BY feed`;
  const times: Record<string, string> = {};
  const activity: Activity[] = [];
  let models: ModelList | null = null;
  for (const row of feeds) {
    times[row.feed] = row.checked_at.toISOString();
    if (row.feed === "models") models = row.payload as ModelList;
    else if (row.feed !== "news") activity.push({ ...(row.payload as Omit<Activity, "canonical">), canonical: origin + requestPath(row.feed) });
  }
  const filter = sql`WHERE ${visible()} ${q ? sql`AND strpos(${storyText()}, lower(${q})) > 0` : sql``}`;
  const kind = typeof query.kind === "string" && Object.hasOwn(newsKinds, query.kind) ? query.kind : "";
  const power = sql`concat_ws(' ', item->>'title', item->>'summary') ~ '电力|电网|储能|新能源|电价|变电站|配电|风电|光伏|虚拟电厂'`;
  const counts = times.news ? await sql<{ category: string | null; n: number; power: number }[]>`
    SELECT item->>'category' AS category, count(*)::int AS n, count(*) FILTER (WHERE ${power})::int AS power
    FROM frontier_news ${filter} GROUP BY 1` : [];
  const facets = [
    { key: "", label: "全部", count: counts.reduce((n, r) => n + r.n, 0) },
    ...Object.entries(newsKinds).map(([key, label]) => ({
      key, label, count: key === "power" ? counts.reduce((n, r) => n + r.power, 0) : counts.find(r => r.category === key)?.n ?? 0,
    })).filter(f => f.count || f.key === kind),
  ];
  const total = facets.find(f => f.key === kind)!.count;
  const match = !kind ? sql`` : kind === "power" ? sql`AND ${power}` : sql`AND item->>'category' = ${kind}`;
  const size = 25;
  const pages = Math.max(1, Math.ceil(total / size));
  const page = Math.min(pages, Math.max(1, typeof query.page === "string" && /^\d+$/.test(query.page) ? Number(query.page) : 1));
  const rows = total ? await sql<{ item: News }[]>`SELECT item FROM frontier_news ${filter} ${match}
    ORDER BY discovered_at DESC, id DESC LIMIT ${size} OFFSET ${(page - 1) * size}` : [];
  return { news: rows.map((r) => r.item), models, activity, times, total, page, pages, q, kind, facets, terms };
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
    for (const m of (await catalog()).rows) {
      if (models.has(m.id)) targets.push({
        key: "model:" + m.id, title: m.name, source: m.vendor,
        summary: `每百万 Token · 输入 ${m.input} · 输出 ${m.output}`,
        href: `/models?q=${encodeURIComponent(m.name)}`, provenance: { canonical: m.canonical, terms, original: m.official },
      });
    }
  }
  return targets;
}

export async function frontierUpdates(since: Date) {
  const rows = await sql<{ item: News; discovered_at: Date }[]>`
    SELECT item, discovered_at FROM frontier_news WHERE discovered_at >= ${since} AND ${ready()} AND ${visible()}
    AND concat_ws(' ', item->>'title', item->>'summary') ~ '电力|电网|储能|新能源|电价|变电站|配电|风电|光伏|虚拟电厂'
    ORDER BY discovered_at DESC, id`;
  return rows.map(({ item, discovered_at }) => ({ key: "ai:" + item.id, cluster: "ai:" + item.id, kind: "ai" as const,
    title: item.title, location: item.title, at: discovered_at }));
}
