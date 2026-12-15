import { BEIJING_OFFSET_MS } from "@aihot/contracts/time";
import type { Model, ResetEvent } from "./types.ts";

export type Calendar = Array<{
  key: string;
  name: string;
  last?: string;
  history?: string;
  events: ResetEvent[];
  canonical: string;
  historyUrl: string;
  terms: string;
}>;
export const boards = { overall: "综合", coding: "编程", reasoning: "科研", professional: "专业办公", knowledge: "知识问答" };
export type Board = keyof typeof boards;
export interface Rank {
  id: string;
  name: string;
  vendor: string;
  date: string;
  rank: number;
  score: string;
}
export interface Ranking {
  rows: Rank[];
  updated: string;
  canonical: string;
  coverage: string;
}
export interface Benchmark {
  name: string;
  organization: string;
  score: string;
  result: string;
  url: string | null;
  date: string;
  area: string;
}
export interface ModelDetail {
  tests: Benchmark[];
  counts: Record<string, string>;
  updated: string;
  canonical: string;
  context: string;
}
export type ModelEntry = Model & {
  date?: string;
  ranks: Partial<Record<Board, { rank: number; score: string }>>;
  domestic: boolean;
  open: boolean;
  best: boolean;
  priced: boolean;
  detail?: ModelDetail;
};
export interface Catalog {
  rows: ModelEntry[];
  boards: Partial<Record<Board, { coverage: string; updated: string; canonical: string }>>;
  available: string[];
  updated: string;
  exchange: string;
  terms: string;
  sources: string[];
}
export const cycles = { daily: "每日", weekly: "每周", monthly: "每月", other: "其他" };
export interface Offer {
  id: string;
  title: string;
  vendor: string;
  amount: string;
  steps: string;
  usage: string;
  conditions: string;
  valid: string;
  verified: string;
  url: string;
  cycle: keyof typeof cycles;
  api: boolean;
  yuan: number | null;
}
export interface Offers {
  rows: Offer[];
  skipped?: number;
  canonical: string;
  updated: string;
  terms: string;
}
export interface Wallet extends Offers {
  claimed: Record<string, string>;
  now: string;
  owner: string;
}

/** Regular reminders follow Beijing time. A rolling plan starts when the member marks receipt. */
export function nextCycle(offer: Offer, at: number): number | null {
  const day = 86400_000,
    zone = BEIJING_OFFSET_MS;
  const local = new Date(at + zone);
  const rules = offer.valid + offer.steps + offer.title;
  if (offer.cycle === "daily") {
    const hour = Number(/(?:北京时间|凌晨|早上)\s*(\d{1,2})\s*点/.exec(rules)?.[1] ?? 0);
    const offset = zone - hour * 3600_000;
    return (Math.floor((at + offset) / day) + 1) * day - offset;
  }
  if (offer.cycle === "weekly") return at + 7 * day;
  if (offer.cycle !== "monthly") return null;
  if (/每\s*30\s*天/.test(rules)) return at + 30 * day;
  const y = local.getUTCFullYear(),
    m = local.getUTCMonth();
  if (/注册日|订阅周期|开通日/.test(rules)) {
    const last = new Date(Date.UTC(y, m + 2, 0)).getUTCDate();
    local.setUTCMonth(m + 1, Math.min(last, local.getUTCDate()));
    return +local - zone;
  }
  return Date.UTC(y, m + 1, 1) - zone;
}
