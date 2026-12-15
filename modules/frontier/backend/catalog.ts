import { createHash } from "node:crypto";
import type { Benchmark, ModelDetail, Offer, Offers, Ranking, Rank } from "../catalog.ts";
import { originalLink } from "../types.ts";

export const paths: Record<string, string> = {
  overall: "/leaderboard.md",
  coding: "/leaderboard/category/coding.md",
  reasoning: "/leaderboard/category/reasoning.md",
  professional: "/leaderboard/category/professional.md",
  knowledge: "/leaderboard/category/knowledge.md",
  domestic: "/leaderboard/domestic.md",
  open: "/leaderboard/open-weights.md",
  value: "/leaderboard/value.md",
  tokens: "/free-tokens.md",
};
const field = (text: string, label: string) => new RegExp("^- " + label + "：(.+)$", "m").exec(text)?.[1]?.trim() ?? "";
const cells = (line: string) =>
  line
    .split(/(?<!\\)\|/)
    .slice(1, -1)
    .map((v) => v.trim().replaceAll("\\|", "|"));
const model = /^\[(.+?)\]\(https:\/\/aihot\.news\/leaderboard\/([\w.-]+)\)$/;
const link = /^\[(.+?)\]\((https?:\/\/.+?)\)$/;
function check(ok: unknown): asserts ok {
  if (!ok) throw new Error("Unexpected catalog format");
}
export function ranking(feed: string, text: string, canonical: string): Ranking {
  const rows: Rank[] = [];
  let header: string[] = [];
  const updated = field(text, "更新");
  const count = Number(/^## (?:排名|性价比与价格对比)（共 (\d+) 个模型/m.exec(text)?.[1]);
  let parsed = 0;
  for (const line of text.split(/\r?\n/)) {
    if (line.startsWith("## ") && header.length) break;
    if (!line.startsWith("|")) continue;
    const data = cells(line);
    if (data.includes("模型")) {
      header = data;
      continue;
    }
    const value = (k: string) => data[header.indexOf(k)] ?? "";
    const pair = model.exec(value("模型"));
    if (!pair) continue;
    const rank = Number(value("名次") || value("原榜名次"));
    const score = value("AIHOT 评分");
    check(rank > 0 && Number.isInteger(rank) && score && value("厂商"));
    parsed++;
    if (feed === "value" && value("斩杀线") !== "斩杀线") continue;
    rows.push({ id: pair[2]!, name: pair[1]!, vendor: value("厂商"), date: value("上线日期"), rank, score });
  }
  check(count && parsed === count && rows.length && new Set(rows.map((r) => r.id)).size === rows.length && updated);
  return { rows, updated, coverage: field(text, "评测"), canonical };
}

export function modelDetail(text: string, canonical: string): ModelDetail {
  const counts: Record<string, string> = {};
  const tests: Benchmark[] = [];
  let area = "";
  for (const l of text.split(/\r?\n/)) {
    if (l.startsWith("### ")) area = l.slice(4).split("（")[0]!;
    if (!l.startsWith("|")) continue;
    const row = cells(l);
    if (row.length === 4 && /^\d+$/.test(row[3]!)) counts[row[0]!] = row[3]!;
    if (row.length !== 8 || row[0] === "评测" || row[0]?.startsWith("---")) continue;
    const m = link.exec(row[0]!);
    tests.push({
      name: m?.[1] ?? row[0]!,
      organization: row[1]!,
      score: row[4]!,
      result: row[3]!,
      url: originalLink(m?.[2]),
      date: row[6]!,
      area,
    });
  }
  const updated = field(text, "更新");
  check(updated && (tests.length || Object.keys(counts).length));
  return { canonical, updated, tests, counts, context: field(text, "上下文") };
}

export function offers(text: string, canonical: string, terms: string): Offers {
  const rows: Offer[] = [];
  let expected = 0;
  const updated = field(text, "更新");
  for (const section of text.split(/^## /m).slice(1)) {
    const count = /^(.+?)（(\d+) 个）/.exec(section);
    if (!count) continue;
    const cycle = section.startsWith("每天")
      ? "daily"
      : section.startsWith("每周")
        ? "weekly"
        : section.startsWith("每月")
          ? "monthly"
          : "other";
    const entries = section.split(/^### /m).slice(1);
    expected += Math.max(entries.length, Number(count[2]));
    for (const body of entries) {
      const title = body.split(/\r?\n/)[0]!.trim(),
        vendor = field(body, "提供方"),
        amount = field(body, "能领多少");
      const verified = field(body, "核实"),
        valid = field(body, "有效期"),
        conditions = field(body, "门槛");
      const steps = field(body, "怎么领"),
        usage = field(body, "能用在");
      const url = originalLink(field(body, "去领"));
      if (!title || !vendor || !verified || !amount || !url) continue;
      // The same redemption page may cover multiple campaigns. Ignore title edits and fluctuating currency estimates.
      const entitlement = amount.replace(/^≈[¥￥][\d,.]+(?=（)/, "");
      const id = createHash("sha256").update([vendor, url, cycle, entitlement].join("\n")).digest("hex").slice(0, 24);
      if (rows.some((r) => r.id === id)) continue;
      const price = /^≈?[¥￥]([\d,.]+)/.exec(amount);
      const api =
        !/限产品内|不可.*API|不支持.*API/.test(conditions) &&
        /API|开发接入|密钥|令牌|Workers AI/i.test([title, steps, usage, conditions].join(" "));
      rows.push({
        id,
        title,
        vendor,
        amount,
        verified,
        valid,
        conditions,
        steps,
        usage,
        url,
        cycle,
        api,
        yuan: price ? Number(price[1]!.replaceAll(",", "")) : null,
      });
    }
  }
  check(updated && rows.length);
  return { rows, canonical, terms, updated, skipped: expected - rows.length };
}
