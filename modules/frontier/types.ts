export interface News {
  id: string;
  title: string;
  summary: string | null;
  category: string | null;
  publishedAt: string | null;
  discoveredAt: string;
  source: { name: string };
  links: { original?: string | null; aihot?: string };
  attribution: { name: string; url: string };
}

export interface Model {
  id: string;
  name: string;
  vendor: string;
  rank: number | null;
  score: string;
  input: string;
  output: string;
  cached: string;
  typical: string;
  context: string;
  note?: string;
  official: string | null;
  canonical: string;
}

export interface ModelList {
  models: Model[];
  updated: string;
  exchange: string;
  canonical: string;
  terms: string;
}

export interface ResetEvent {
  id: string;
  title: string;
  scope?: string;
  status: string;
  occurredOn?: string;
  confirmedAt?: string | null;
  url?: string;
  schedule?: { label?: string; from?: string; through?: string } | null;
  updatedAt: string;
  presentation?: { audienceZh?: string; status?: string };
}

export interface Activity {
  product: string;
  canonical: string;
  checkedAt: string;
  events: ResetEvent[];
}

export const newsKinds = {
  power: "电力相关", "ai-models": "模型", "ai-products": "产品", tip: "使用技巧", paper: "论文", industry: "产业", opinion: "观点",
};
export interface Briefing {
  kind: string;
  facets: { key: string; label: string; count: number }[];
  news: News[];
  models: ModelList | null;
  activity: Activity[];
  times: Record<string, string>;
  total: number;
  page: number;
  pages: number;
  q: string;
  terms: string;
}

export function originalLink(raw?: string | null): string | null {
  if (typeof raw !== "string") return null;
  let url: URL;
  try { url = new URL(raw); } catch { return null; }
  if (!/^https?:$/.test(url.protocol) || url.username || url.password || /(^|\.)aihot\.news\.?$/i.test(url.hostname)) return null;
  return url.href;
}

/** Sort the displayed RMB price. An unpublished price follows all quoted prices, including free. */
export function yuanPrice(quote: string) {
  if (quote.startsWith("免费")) return 0;
  const amount = quote.match(/[¥￥]([\d.,]+)/);
  return amount ? Number(amount[1]!.replaceAll(",", "")) : Infinity;
}
