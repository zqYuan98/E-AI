import { useState } from "react";
import { Form, useLoaderData, useNavigation, useSearchParams } from "react-router";
import { ACCESS, PRIVATE_HEADERS } from "@aihot/web/lib/access";
import { loadOr404 } from "@aihot/web/lib/api.server";
import { pageMeta } from "@aihot/web/lib/seo";
import { fullDateTime, monthDayTime } from "@aihot/web/lib/format";
import { IntentLink } from "@aihot/web/components/ui/IntentLink";
import { PillTabs } from "@aihot/web/components/ui/Tabs";
import { Pagination } from "@aihot/web/features/feed/DayList";
import { MemberStar } from "@aihot/web/features/feed/MemberBookmarks";
import { PhoneBar } from "@aihot/web/components/shell/PhoneBar";
import { IconExternal } from "@aihot/web/components/icons";
import type { Screen } from "@aihot/web/components/shell/screens";
import { originalLink, yuanPrice, type Briefing, type Model, type ModelList, type News } from "../types.ts";

export const handle: Screen = { home: "me", name: "AI 前沿" };
export function headers() { return PRIVATE_HEADERS; }

export async function loader({ request }: { request: Request }) {
  if (!ACCESS) throw new Response(null, { status: 404 });
  const p = new URL(request.url).searchParams;
  const query = new URLSearchParams();
  if (p.get("tab") !== "models") {
    for (const k of ["q", "page"]) if (p.get(k)) query.set(k, p.get(k)!);
  }
  return loadOr404<Briefing>(`/api/site/frontier?${query}`, { request, signal: request.signal });
}

export function meta() {
  return pageMeta({ locale: "zh", title: "AI 前沿", description: "通用 AI 新动态、模型价格和额度变化。", path: "/ai", noindex: true });
}

const inputClass = "h-10 min-w-0 rounded-full border border-line bg-surface px-4 text-ui-label-lg text-ink outline-none focus:border-accent";
const resetClass = "inline-flex min-h-11 shrink-0 items-center px-1 text-ui-label text-accent hover:underline";

export default function Frontier() {
  const data = useLoaderData<typeof loader>();
  const [params] = useSearchParams();
  const busy = useNavigation().state !== "idle";
  const events = data.activity.flatMap(a => a.events.map(e => ({ ...e, product: a.product })))
    .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  const tabs = [
    ...(data.total || (data.times.news && data.q) ? [{ key: "news", label: "最新动态", to: "/ai" }] : []),
    ...(data.models ? [{ key: "models", label: "模型榜单", to: "/ai?tab=models" }] : []),
    ...(events.length ? [{ key: "resets", label: "额度变化", to: "/ai?tab=resets" }] : []),
  ];
  const tab = tabs.find(t => t.key === params.get("tab"))?.key ?? tabs[0]?.key;
  return (
    <div aria-busy={busy} className="mx-auto max-w-[var(--page-max-reading)] pb-12">
      <PhoneBar back={{ to: "/more", label: "我的" }} title="AI 前沿" />
      <header className="mb-5 pt-3 lg:pt-1">
        <h1 data-page-title="" className="text-ui-heading-lg font-semibold text-ink">AI 前沿</h1>
        <p className="mt-1.5 text-ui-label leading-relaxed text-ink-3">
          {tab === "news" && `通用 AI 资讯 · ${monthDayTime(data.times.news!)} 同步`}
          {tab === "models" && `每百万 Token 价格 · ${data.models?.updated} 更新`}
          {tab === "resets" && "近 7 天的额度消息，实际到账以你的账户为准。"}
          {!tab && "暂时没有可用的更新。"}
        </p>
      </header>
      {tabs.length > 1 && <PillTabs layoutId="frontier" size="sm" label="AI 前沿" items={tabs} active={tab!} />}
      {tab === "news" && <>
        <Form method="get" role="search" action="/ai" preventScrollReset className="mt-4 flex items-center gap-2">
          <input key={data.q} type="search" name="q" maxLength={60} defaultValue={data.q} aria-label="搜索 AI 动态"
            placeholder="搜标题、摘要或来源" className={inputClass + " flex-1"} />
          {data.q && <IntentLink to="/ai" className={resetClass}>清除</IntentLink>}
          <button disabled={busy} className="h-10 shrink-0 rounded-full bg-ink px-4 text-ui-label text-bg press">{busy ? "查询中…" : "搜索"}</button>
        </Form>
        {!data.news.length && <p className="my-10 text-center text-ui-body-sm text-ink-3">没找到「{data.q}」相关动态</p>}
        <ul className="divide-y divide-line-soft">{data.news.map(n => <Story key={n.id} news={n} />)}</ul>
        <Pagination page={data.page} pageCount={data.pages} href={(p) => `/ai?page=${p}${data.q ? "&q=" + encodeURIComponent(data.q) : ""}`} />
      </>}
      {tab === "models" && data.models && <Models key={params.get("q")} data={data.models} query={params.get("q")?.slice(0, 60) ?? ""} />}
      {tab === "resets" && <ul className="mt-3 divide-y divide-line-soft">
        {events.map(e => {
          const audience = e.presentation?.audienceZh || e.scope;
          return (
            <li key={e.product + e.id} className="py-5">
              <p className="text-ui-label text-ink-3"><span className="font-semibold text-accent">{e.product}</span> · {monthDayTime(e.updatedAt)} 更新</p>
              <h2 className="mt-1.5 text-ui-body-lg font-semibold text-ink">{e.title}</h2>
              {audience && <p className="mt-1.5 text-ui-body-sm leading-relaxed text-ink-2">{audience}</p>}
            </li>
          );
        })}
      </ul>}
    </div>
  );
}

function Story({ news: n }: { news: News }) {
  const url = originalLink(n.links.original);
  const [expanded, setExpanded] = useState(false);
  const long = n.summary && n.summary.length > 145;
  return (
    <li className="flex items-start gap-2 py-5">
      <article className="min-w-0 flex-1 break-words">
        <p className="text-ui-label text-ink-3">{n.source.name} · <time dateTime={n.discoveredAt} title={fullDateTime(n.discoveredAt)}>{monthDayTime(n.discoveredAt)}</time></p>
        <h2 className="mt-1.5 text-ui-body-lg font-semibold leading-snug text-ink">
          {url ? <a className="hover:text-accent" href={url} target="_blank" rel="noopener noreferrer">{n.title} <IconExternal size={14} className="inline-block text-ink-3" /></a> : n.title}
        </h2>
        {n.summary && <p className="mt-2 text-ui-body-sm leading-relaxed text-ink-2">
          {long && !expanded ? n.summary.slice(0, 145) + "…" : n.summary}
          {long && <button aria-expanded={expanded} className="ml-2 min-h-11 text-ui-label text-accent lg:min-h-0" onClick={() => setExpanded(!expanded)}>{expanded ? "收起" : "展开"}</button>}
        </p>}
      </article>
      <MemberStar target={"ai:" + n.id} label={n.title} />
    </li>
  );
}

function Models({ data, query }: { data: ModelList; query: string }) {
  const [q, setQ] = useState(query);
  const [order, setOrder] = useState("rank");
  const visible = data.models.filter(m => (m.name + " " + m.vendor).toLowerCase().includes(q.trim().toLowerCase()));
  const value = (m: Model) => {
    if (order === "rank") return m.rank ?? Infinity;
    return yuanPrice(m[order === "input" ? "input" : "output"]);
  };
  visible.sort((a, b) => value(a) - value(b));
  return <>
    <div className="mt-4 flex items-center gap-2">
      <input type="search" aria-label="筛选模型或厂商" placeholder="搜模型或厂商" maxLength={60} value={q}
        onChange={e => setQ(e.currentTarget.value)} className={inputClass + " w-0 flex-1"} />
      {q && <button className={resetClass} onClick={() => setQ("")}>清除</button>}
      <select aria-label="模型排序" value={order} onChange={e => setOrder(e.target.value)} className="h-10 rounded-full border border-line bg-surface px-2 text-ui-label text-ink-2">
        <option value="rank">综合排名</option><option value="input">输入价低优先</option><option value="output">输出价低优先</option>
      </select>
    </div>
    <div className="mb-1 mt-4 flex flex-wrap justify-between gap-1 text-ui-caption-lg text-ink-3">
      <span>{visible.length} 个模型 · 点开查看评分和计价条件</span>
      {data.exchange && <span>{data.exchange}</span>}
    </div>
    {!visible.length && <p className="my-10 text-center text-ui-body-sm text-ink-3">没有匹配的模型，试试厂商名。</p>}
    <ul className="divide-y divide-line-soft">
      {visible.map(m => <li key={m.id} className="flex items-start gap-1 py-3">
        <details className="min-w-0 flex-1">
          <summary className="cursor-pointer break-words text-ui-body-sm text-ink-3 marker:text-ink-4">
            {m.rank != null && <span className="num mr-2 font-semibold text-accent">{m.rank}</span>}
            <span className="text-ui-body-lg font-semibold text-ink">{m.name}</span> · {m.vendor}
            <span className="mt-2 grid grid-cols-2 gap-2 text-ui-label text-ink-3 sm:grid-cols-3">
              <span>输入 <b className="num font-medium text-ink">{m.input.replace(/（\$[^）]+）/g, "")}</b></span>
              <span>输出 <b className="num font-medium text-ink">{m.output.replace(/（\$[^）]+）/g, "")}</b></span>
              <span>上下文 <b className="num font-medium text-ink">{m.context}</b></span>
            </span>
          </summary>
          <div className="mt-3 space-y-1.5 rounded-control bg-bg-sunk px-4 py-3 text-ui-label leading-relaxed text-ink-2">
            <p>第三方评测综合分 {m.score} · {m.rank == null ? "暂不参与综合排名" : "分数仅供模型间比较"}</p>
            <p>输入 {m.input} · 输出 {m.output}</p>
            <p>缓存命中 {m.cached} · 综合单价 {m.typical}（缓存、输入、输出按 7∶2∶1 折算）</p>
            {m.note && <p>{m.note}</p>}
            {m.official && <a href={m.official} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-accent hover:underline">厂商定价 <IconExternal size={13} /></a>}
          </div>
        </details>
        <MemberStar target={"model:" + m.id} label={m.name} />
      </li>)}
    </ul>
  </>;
}
