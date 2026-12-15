import "../../../tests/setup.ts";
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { closeDb, sql } from "@aihot/backend/db";
import type { conditionalFetch } from "@aihot/backend/lib/http-fetch";
import { catalog, detail, mark, wallet } from "../backend/tools.ts";
import { nextCycle } from "../catalog.ts";
import { briefing, bookmarks } from "../backend/read.ts";
import { syncFeed, syncFrontier } from "../backend/sync.ts";
import { resetActivity } from "../backend/source.ts";
import { originalLink, yuanPrice } from "../types.ts";

after(closeDb);
const now = new Date();
const at = (seconds: number) => new Date(+now + seconds * 1000);
const calls: { url: string; etag?: string | null }[] = [];
function reply(data: unknown, status = 200, headers: Record<string, string> = {}): typeof conditionalFetch {
  return async (url, options) => {
    calls.push({ url, etag: options?.cache?.etag });
    const text = typeof data === "string" ? data : JSON.stringify(data);
    return { notModified: status === 304, cache: { etag: '"abc"' },
      response: { url, status, headers: new Headers(headers), body: Buffer.from(text), truncated: false, text: () => text } };
  };
}

test("a partial snapshot stays hidden, edits apply in order and a broken page cannot advance the cursor", async () => {
  assert.deepEqual(await syncFrontier(), {});
  const item = { id: "a", title: "One", discoveredAt: now.toISOString(), source: { name: "Maker" }, summary: "First release",
    links: { original: "https://example.org/source" }, attribution: { url: "https://aihot.news/items/a", name: "Feed" } };
  const page = { schemaVersion: 1, cursor: "start", count: 1, hasMore: true, nextPage: "p2", items: [item] };
  assert.equal(await syncFeed("news", now, reply(page)), "more");
  assert.equal((await briefing({})).total, 0);
  assert.deepEqual(await bookmarks(["ai:a"]), []);
  assert.equal(await syncFeed("news", at(2), reply({
    ...page, cursor: "later", hasMore: false, count: 2, items: [{ ...item, id: "b", category: "paper", summary: "电网调度" }, { ...item, id: "c", category: "paper", summary: "AIHOT service news" }],
  })), "updated");
  assert.equal(new URL(calls.at(-1)!.url).searchParams.get("page"), "p2");
  assert.equal((await briefing({ q: "AIHOT" })).total, 0);
  assert.deepEqual(await bookmarks(["ai:c"]), []);
  assert.equal((await briefing({})).total, 2);
  const power = await briefing({ kind: "power", q: "Maker", page: "20" });
  assert.deepEqual(power.news.map(n => n.id), ["b"]);
  assert.equal(power.page, 1);
  assert.equal(power.facets.find(f => f.key === "paper")?.count, 1);
  assert.equal((await briefing({ kind: "paper", q: "First" })).total, 0);
  assert.equal((await briefing({ kind: "toString" })).total, 2);
  const delta = { schemaVersion: 1, hasMore: false, cursor: "end", count: 2, changes: [
    { op: "remove", id: "b" }, { op: "upsert", item: { ...item, title: "Revised" } },
  ] };
  assert.equal(await syncFeed("news", at(123), reply({ ...delta, count: 3 })), "format");
  assert.equal((await briefing({})).total, 2);
  assert.equal(await syncFeed("news", at(244), reply(delta)), "updated");
  assert.equal(new URL(calls.at(-1)!.url).searchParams.get("cursor"), "start");
  assert.equal((await briefing({ q: "REVISED" })).total, 1);
  assert.equal((await bookmarks(["ai:a", "ai:b"]))[0]?.title, "Revised");
  assert.equal(await syncFeed("news", at(365), reply({}, 429, { "retry-after": "600", "cache-control": "no-store" })), "HTTP 429");
  assert.equal(new URL(calls.at(-1)!.url).searchParams.get("cursor"), "end");
  assert.equal(await syncFeed("news", at(964), reply("")), "idle");
  assert.equal((await briefing({})).total, 1);
  assert.equal(await syncFeed("news", at(965), reply("", 503, { "cache-control": "no-store" })), "HTTP 503");
  assert.equal((await briefing({})).total, 1);
  assert.equal(await syncFeed("news", at(1085), reply("", 403)), "HTTP 403");
  assert.equal((await briefing({})).total, 0);
  assert.equal(await syncFeed("news", at(1205), reply({ ...delta, changes: [], count: 0 })), "updated");
  assert.equal(new URL(calls.at(-1)!.url).searchParams.get("cursor"), "end");
  assert.equal((await briefing({})).total, 1);
  assert.equal(await syncFeed("news", at(1325), reply("", 410)), "unavailable");
  assert.equal((await briefing({})).total, 0);
  assert.equal((await sql`SELECT id FROM frontier_news`).length, 0);
});

test("prices keep conditions and vendor links, observe shared cache lifetime and expire on missed refresh", async () => {
  const table = [
    "- 更新：2026-12-15", "- 汇率：当日汇率", "## 价格（共 1 个模型）",
    "| 名次 | 模型 | 厂商 | 输出 | 输入 | 缓存命中 | 一般用量折算 | 上下文 | AIHOT 评分 |",
    "| 1 | [Alpha](https://aihot.news/leaderboard/alpha) | Maker | ¥2 | ¥1 | ¥0.1 | ¥1 | 16万 | 80 |",
    "## 价格说明", "- Alpha：标准上下文", "## 官方价格页", "- Alpha：https://example.org/price",
  ].join("\n");
  assert.equal(await syncFeed("models", now, reply(table, 200, { "cache-control": "max-age=120, s-maxage=21600" })), "updated");
  const m = (await briefing({})).models!.models[0]!;
  assert.equal(m.rank, 1);
  assert.equal(m.score, "80");
  assert.equal(m.input, "¥1");
  assert.equal(m.output, "¥2");
  assert.equal(yuanPrice("免费（$0）"), 0);
  assert.equal(yuanPrice("¥9.80（$1.46）"), 9.8);
  assert.ok(yuanPrice("未知") > yuanPrice("¥900"));
  assert.equal(m.note, "标准上下文");
  assert.equal(m.official, "https://example.org/price");
  assert.equal((await bookmarks(["model:alpha"]))[0]!.href, "/models?q=Alpha");
  assert.equal(await syncFeed("models", at(21599), reply(table)), "idle");
  assert.equal(await syncFeed("models", at(21600), reply("", 304)), "unchanged");
  assert.equal(calls.at(-1)?.etag, '"abc"');
  assert.equal(await syncFeed("models", at(24000), reply(table.replace("共 1", "共 2"))), "format");
  await sql`UPDATE frontier_feeds SET checked_at = now() - interval '25 hours' WHERE feed = 'models'`;
  assert.equal((await briefing({})).models, null);
  assert.deepEqual(await bookmarks(["model:alpha"]), []);
});

test("only original web links are clickable and a reset retains its audience", () => {
  for (const url of ["javascript:alert(1)", "https://x.aihot.news./about", "https://aihot.news", "https://a:b@example.org", "//example.org"]) {
    assert.equal(originalLink(url), null);
  }
  const event = { id: "x", title: "额度变化", updatedAt: now.toISOString(), presentation: { audienceZh: "部分账户" } };
  const snapshot = JSON.stringify({ schemaVersion: 1, count: 1, checkedAt: now.toISOString(), events: [event] });
  assert.equal(resetActivity("codex", snapshot).events[0]?.presentation?.audienceZh, "部分账户");
});

test("the catalog joins independent ranks and benchmarks by model, and never publishes an incomplete board", async () => {
  const board = `- 更新：2026-12-01
- 评测：2 项评测
## 排名（共 1 个模型）
| 名次 | 模型 | 厂商 | AIHOT 评分 | 上线日期 |
| 1 | [Alpha](https://aihot.news/leaderboard/a.1) | Example | 67 | 2026-11-25 |`;
  assert.equal(await syncFeed("overall", now, reply(board)), "updated");
  assert.equal(await syncFeed("coding", now, reply(board.replace("67", "70"))), "updated");
  assert.equal(await syncFeed("open", now, reply(board)), "updated");
  assert.equal(await syncFeed("detail:a.1", now, reply("- 更新：2026-12-01\n| 综合 | 67 | 1 | 2 |")), "updated");
  assert.equal(await syncFeed("overall", at(2000), reply(board.replace("共 1", "共 2"))), "format");
  const m = (await catalog()).rows.find(m => m.id === "a.1")!;
  assert.equal(m.open, true);
  assert.equal(m.ranks.coding?.score, "70");
  assert.equal(m.ranks.overall?.score, "67");
  assert.equal((await detail("a.1"))?.counts["综合"], "2");
  await sql`UPDATE frontier_feeds SET checked_at = now() - interval '25 hours' WHERE feed = 'overall'`;
  assert.equal(await detail("a.1"), null);
});

test("a claim belongs to the current member and cycle, stale undo cannot remove a newer claim", async () => {
  const content = `- 更新：2026-12-01
## 每天都能领（1 个）
### 测试活动
- 提供方：示例
- 能领多少：≈¥2.5（限量）
- 门槛：实名、限产品内使用
- 怎么领：使用 API 密钥领取
- 有效期：每天北京时间 8 点重置
- 核实：2026-12-01
- 去领：https://example.org/reward`;
  assert.equal(await syncFeed("tokens", now, reply(content)), "updated");
  const owner = "member:2", other = "member:3";
  const [offer] = (await wallet(owner)).rows;
  assert.equal(offer!.yuan, 2.5);
  assert.equal(offer!.conditions, "实名、限产品内使用");
  assert.equal(offer!.api, false);
  assert.equal(nextCycle(offer!, Date.parse("2026-01-01T23:59:00Z")), Date.parse("2026-01-02T00:00:00Z"));
  const body = { owner, id: offer!.id, claimed: true };
  assert.equal(await mark(other, body), null);
  const result = await mark(owner, body);
  const previous = result!.claimed[body.id]!;
  assert.ok(previous);
  assert.equal((await mark(owner, body))?.claimed[body.id], previous);
  assert.deepEqual((await wallet(other)).claimed, {});
  const undo = { ...body, claimed: false, previous };
  await mark(owner, { ...undo, previous: "2020-01-01T00:00:00Z" });
  assert.equal((await wallet(owner)).claimed[body.id], previous);
  assert.deepEqual((await mark(owner, undo))?.claimed, {});
  assert.equal((await mark(owner, { ...body, restore: previous }))?.claimed[body.id], previous);
  const edited = content.replace("测试活动", "更新后的标题").replace("1 个", "2 个") + "\n### 无链接活动\n- 提供方：其他";
  assert.equal(await syncFeed("tokens", at(1900), reply(edited)), "updated");
  const afterEdit = await wallet(owner);
  assert.equal(afterEdit.rows.length, 1);
  assert.equal(afterEdit.claimed[body.id], previous);
  assert.equal(await syncFeed("tokens", at(3800), reply("", 429, { "cache-control": "no-store" })), "HTTP 429");
  assert.equal((await wallet(owner)).rows.length, 1);
  assert.equal(await syncFeed("tokens", at(5700), reply("", 410)), "unavailable");
  assert.equal(await mark(owner, body), null);
});
