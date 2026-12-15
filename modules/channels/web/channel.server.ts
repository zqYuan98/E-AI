// 频道页的 loader（只在服务器上运行）：先读这个频道现在的设置和自动话题，再按地址里的筛选读 /api/site/pool。
import type { PoolResponse, HotResponse, StoriesArchiveResponse } from "@aihot/contracts/site";
import { loadOr404, cachedPage, pagePathname } from "@aihot/web/lib/api.server";
import { CHANNELS, channelAt, readQuery, type ChannelView } from "../channels.ts";

export async function channelLoader({ request }: { request: Request }) {
  const url = new URL(request.url);
  const key = channelAt(pagePathname(request));
  if (!key) throw new Response("Not found", { status: 404 });
  const view = await loadOr404<ChannelView>(`/api/site/channels/${key}`, { request, signal: request.signal });
  const query = readQuery(key, view, url.searchParams);
  const api = new URLSearchParams(query.category ? { category: query.category } : { categories: CHANNELS[key].categories.join(",") });
  if (query.tag) api.set("tag", query.tag);
  if (query.q) api.set("q", query.q);
  if (query.page > 1) api.set("page", String(query.page));
  const optional = { request, signal: AbortSignal.any([request.signal, AbortSignal.timeout(800)]) };
  const [data, hot, stories] = await Promise.all([
    loadOr404<PoolResponse>(`/api/site/pool?${api}`, { request, signal: request.signal }),
    key === "trends" && loadOr404<HotResponse>("/api/site/hot", optional).then(r => !!r.entries?.length).catch(() => false),
    key === "trends" && loadOr404<StoriesArchiveResponse>("/api/site/stories?page=1", optional).then(r => r.total > 0).catch(() => false),
  ]);
  return cachedPage(60, { key, view, query, data, hot, stories });
}
