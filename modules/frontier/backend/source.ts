import { paths } from "./catalog.ts";
import type { Model, ModelList, News, Activity, ResetEvent } from "../types.ts";
import { originalLink } from "../types.ts";

export const origin = "https://aihot.news";
export const terms = origin + "/terms";
export const products: Record<string, string> = { codex: "Codex", claude: "Claude", antigravity: "Antigravity", "grok-bot": "Grok" };

export interface Checkpoint { cursor: string; page: string | null }
export function requestPath(feed: string, checkpoint?: Checkpoint) {
  if (Object.hasOwn(paths, feed)) return paths[feed]!;
  if (feed.startsWith("detail:")) return "/leaderboard/" + feed.slice(7) + ".md";
  if (feed.startsWith("history:")) return "/api/v1/" + feed.slice(8) + "-resets";
  if (feed === "models") return "/leaderboard/prices.md";
  if (feed !== "news") return `/api/v1/${feed}-resets/recent`;
  if (checkpoint?.page === null) return `/api/v1/selected/changes?limit=100&cursor=${encodeURIComponent(checkpoint.cursor)}`;
  return "/api/v1/selected/snapshot?limit=1000" + (checkpoint ? `&page=${encodeURIComponent(checkpoint.page!)}` : "");
}

const invalid = () => new Error("Unexpected feed format");
const validText = (value: unknown): value is string => typeof value === "string" && value.length > 0;
const validTime = (value: unknown) => validText(value) && Number.isFinite(Date.parse(value));

/** The initial cursor belongs to the first snapshot page. Later edits and removals are ordered. */
export function newsPage(text: string, previous?: Checkpoint) {
  const body = JSON.parse(text);
  const incremental = previous?.page === null;
  const records = incremental ? body.changes : body.items;
  if (body.schemaVersion !== 1 || !Array.isArray(records) || records.length !== body.count || !validText(body.cursor)
    || typeof body.hasMore !== "boolean" || (body.hasMore && !records.length)) throw invalid();
  const page = !incremental && body.hasMore ? body.nextPage : null;
  if ((body.hasMore && !incremental && !validText(page)) || (page !== null && page === previous?.page)
    || (incremental && body.hasMore && body.cursor === previous.cursor)) throw invalid();
  const cursor: string = incremental || !previous ? body.cursor : previous.cursor;
  const updates = new Map<string, News | null>();
  for (const row of records) {
    if (incremental && row.op === "remove" && validText(row.id)) {
      updates.set(row.id, null);
      continue;
    }
    if (incremental && row.op !== "upsert") throw invalid();
    const item = incremental ? row.item : row;
    if (!validText(item?.id) || !validText(item.title) || !validText(item.source?.name) || !validTime(item.discoveredAt)
      || !validText(item.attribution?.url) || !item.links || (item.links.original != null && !validText(item.links.original))
      || (item.summary != null && typeof item.summary !== "string")) throw invalid();
    // Cache the summary and provenance only, never an unrequested body, media or editorial notes.
    const { id, title, summary, source, links, attribution, discoveredAt, publishedAt, category, canonical, rights, license } = item;
    const news = { id, title, summary, source, links, attribution, discoveredAt, publishedAt, category, canonical, rights, license };
    updates.set(id, news);
  }
  return { updates, checkpoint: { cursor, page } as Checkpoint, more: body.hasMore as boolean };
}

/** The documented Markdown price table includes rank, context, pricing caveats and vendor links. */
export function modelPrices(text: string): ModelList {
  const lines = text.split(/\r?\n/);
  const meta = (label: string) => lines.find((line) => line.startsWith(`- ${label}：`))?.split("：").slice(1).join("：") ?? "";
  const notes = new Map<string, string>(), links = new Map<string, string>();
  let section = "";
  for (const line of lines) {
    if (line.startsWith("## ")) section = line.slice(3);
    const pair = /^- (.+?)：(.+)$/.exec(line);
    if (pair && section === "价格说明") notes.set(pair[1]!, pair[2]!);
    if (pair && section === "官方价格页") links.set(pair[1]!, pair[2]!);
  }
  const models: Model[] = [];
  let header: string[] = [];
  for (const line of lines) {
    if (!line.startsWith("|")) continue;
    const cells = line.split(/(?<!\\)\|/).slice(1, -1).map(v => v.trim().replaceAll("\\|", "|"));
    if (cells.includes("模型") && cells.includes("名次")) { header = cells; continue; }
    const field = (name: string) => cells[header.indexOf(name)] ?? "";
    const match = /^\[(.+?)\]\((https:\/\/aihot\.news\/leaderboard\/([a-zA-Z0-9_.-]+))\)$/.exec(field("模型"));
    if (!match) continue;
    const name = match[1]!;
    const rank = field("名次");
    const model = {
      id: match[3]!, name, canonical: match[2]!, rank: /^\d+$/.test(rank) ? Number(rank) : null,
      vendor: field("厂商"), score: field("AIHOT 评分"), input: field("输入"), output: field("输出"),
      cached: field("缓存命中"), typical: field("一般用量折算"), context: field("上下文"),
      note: notes.get(name), official: originalLink(links.get(name)),
    };
    // Keep the last complete board rather than silently dropping models or swapping prices.
    if (!rank || !model.vendor || !model.input || !model.output || !model.score || !model.context || !model.cached || !model.typical) throw invalid();
    models.push(model);
  }
  const count = Number(/^## 价格（共 (\d+) 个模型）/m.exec(text)?.[1]);
  if (!models.length || models.length !== count || !meta("更新") || new Set(models.map(m => m.id)).size !== count) throw invalid();
  return { models, updated: meta("更新"), exchange: meta("汇率"), canonical: origin + "/leaderboard/prices", terms };
}

export function resetActivity(feed: string, text: string): Omit<Activity, "canonical"> {
  const body = JSON.parse(text);
  if (!products[feed] || body.schemaVersion !== 1 || !validTime(body.checkedAt) || !Array.isArray(body.events) || body.events.length !== body.count
    || body.events.some((e: ResetEvent) => !validText(e.id) || !validText(e.title) || !validTime(e.updatedAt)
      || (e.scope != null && typeof e.scope !== "string")
      || (e.presentation?.audienceZh != null && typeof e.presentation.audienceZh !== "string"))) throw invalid();
  return { product: products[feed]!, checkedAt: body.checkedAt, events: body.events.map((e: ResetEvent) => {
    // Keep event metadata, never cache post bodies in the calendar.
    const { id, title, updatedAt, status, scope, occurredOn, confirmedAt, schedule, presentation, url } = e;
    return { id, title, updatedAt, status, scope, occurredOn, confirmedAt, schedule, presentation, url };
  }) };
}

export function nextCheck(headers: Headers, now: Date, minimumSeconds: number) {
  const cc = headers.get("cache-control") ?? "";
  const seconds = Number(/\bs-maxage=(\d+)/i.exec(cc)?.[1] ?? /\bmax-age=(\d+)/i.exec(cc)?.[1] ?? 0);
  const retry = headers.get("retry-after")?.trim() ?? "";
  const after = /^\d+$/.test(retry) ? +now + Number(retry) * 1000 : Date.parse(retry) || 0;
  return new Date(Math.max(+now + Math.max(seconds, minimumSeconds) * 1000, after));
}
