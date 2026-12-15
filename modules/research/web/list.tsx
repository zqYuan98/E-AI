// 研报库列表：搜索标题、机构、摘要和要点，按主题筛选。研报原文在研报网站上看，站内只有摘要和要点。
import type { PoolResponse } from "@aihot/contracts/site";
import { DayList, Pagination } from "@aihot/web/features/feed/DayList";
import { PillTabs } from "@aihot/web/components/ui/Tabs";
import { BookmarkCard } from "@aihot/web/features/feed/MemberBookmarks";
import { Form, useNavigation, useLoaderData, useSearchParams } from "react-router";
import { SITE } from "@aihot/site";
import { loadOr404, cachedPage } from "@aihot/web/lib/api.server";
import { pageMeta } from "@aihot/web/lib/seo";
import { IntentLink } from "@aihot/web/components/ui/IntentLink";
import { EmptyState } from "@aihot/web/components/ui/Page";
import { PhoneBar } from "@aihot/web/components/shell/PhoneBar";
import type { Screen } from "@aihot/web/components/shell/screens";
import type { ResearchCard, ResearchListResponse } from "../types.ts";

export const handle: Screen = { home: "me", name: "研报库" };
export { pageHeaders as headers } from "@aihot/web/lib/api.server";

export async function loader({ request }: { request: Request }) {
  const params = new URL(request.url).searchParams;
  const query = new URLSearchParams();
  for (const k of ["q", "topic"]) if (params.get(k)) query.set(k, params.get(k)!);
  const view = params.get("view");
  const opts = { request, signal: request.signal };
  const reports = await loadOr404<ResearchListResponse>("/api/site/research?" + query, opts);
  const hasReports = !!(reports.reports.length || reports.topics.length || params.has("topic") || view === "reports");
  const news = view === "news" || !hasReports ? await loadOr404<PoolResponse>("/api/site/pool?" +
    new URLSearchParams({ category: "research", q: query.get("q") ?? "", page: params.get("page") ?? "1" }), opts) : null;
  return cachedPage(60, { ...reports, hasReports, news });
}

export function meta() {
  return pageMeta({ locale: "zh", title: "研报库", description: `${SITE.name} 整理的电力与人工智能研究报告：机构、日期、摘要和带原话的关键数据与观点。`, path: "/research" });
}

function Card({ r }: { r: ResearchCard }) {
  return (
    <IntentLink to={`/research/${r.id}`} className="card card-hover block h-full px-5 py-4">
      <div className="flex min-h-5 flex-wrap items-center gap-2 pr-9 text-ui-caption-md text-ink-4">
        {r.institution && <span className="rounded-mark bg-bg-sunk px-1.5 py-0.5 text-ink-3">{r.institution}</span>}
        {r.date && <span className="num">{r.date}</span>}
        {r.pointCount > 0 && <span>{r.pointCount} 条要点</span>}
      </div>
      <h3 className="mt-2 text-ui-body-plus font-semibold leading-[1.5] text-ink">{r.title}</h3>
      {r.summary && <p className="mt-1.5 line-clamp-3 text-ui-label leading-[1.75] text-ink-3">{r.summary}</p>}
      {r.topics.length > 0 && (
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {r.topics.map((t) => <span key={t} className="text-ui-caption-md text-ink-4">#{t}</span>)}
        </div>
      )}
    </IntentLink>
  );
}

export default function ResearchList() {
  const busy = useNavigation().state === "loading";
  const { reports, topics, news, hasReports } = useLoaderData<typeof loader>();
  const [params] = useSearchParams();
  const current = params.get("topic");
  const chip = (topic: string | null, label: string) => {
    const next = new URLSearchParams(params);
    if (topic && topic !== current) next.set("topic", topic);
    else next.delete("topic");
    const active = current === topic;
    return (
      <IntentLink key={label} aria-current={active ? "true" : undefined} to={`/research${next.size ? `?${next}` : ""}`} preventScrollReset
        className={`rounded-full border px-3 py-1 text-ui-caption-lg transition-colors ${active ? "border-accent bg-accent text-accent-contrast" : "border-line bg-surface text-ink-3 hover:text-accent"}`}>
        {label}
      </IntentLink>
    );
  };
  return (
    <div aria-busy={busy} className="mx-auto max-w-[var(--page-max-reading)] pb-14">
      <PhoneBar back={{ to: "/more", label: "我的" }} title="研报库" />
      <header className="pb-2 pt-3 lg:pt-1">
        <h1 data-page-title="" className="text-ui-heading-lg font-semibold leading-[1.3] text-ink">研报库</h1>
        <p className="mt-1.5 text-ui-label leading-relaxed text-ink-3">
          {news ? "研究动态汇集电力与 AI 研究相关报道，点击标题查看来源。" : "查看机构研报摘要和关键数据，完整报告请访问原文。"}
        </p>
      </header>

      {hasReports ? <PillTabs layoutId="research-view" label="资料类型" active={news ? "news" : "reports"} size="sm"
        items={[{ key: "reports", label: "机构研报", to: "/research?view=reports" }, { key: "news", label: "研究动态", to: "/research?view=news" }]} /> :
        <h2 className="mt-3 text-ui-body font-medium text-ink">研究动态</h2>}
      <div className="mt-4 space-y-2.5">
        <Form role="search" method="get" action="/research" preventScrollReset className="flex gap-2">
          <input type="hidden" name="view" value={news ? "news" : "reports"} />
          {!news && current && <input type="hidden" name="topic" value={current} />}
          <input key={params.get("q") ?? ""} type="search" aria-label={news ? "搜索研究动态" : "搜索研报"} name="q" defaultValue={params.get("q") ?? ""} maxLength={40} placeholder={news ? "搜索研究动态" : "搜标题、机构或要点"}
            className="h-9 min-w-0 flex-1 rounded-full border border-line bg-surface px-4 text-ui-label-lg text-ink outline-none focus:border-accent" />
          <button type="submit" disabled={busy} className="h-9 shrink-0 rounded-full border border-line bg-surface px-4 text-ui-label text-ink-2 hover:text-accent">{busy ? "查询中…" : "搜索"}</button>
        </Form>
        {!news && topics.length > 0 && <div className="flex flex-wrap gap-1.5">{[chip(null, "全部主题"), ...topics.map((t) => chip(t.topic, `${t.topic} ${t.count}`))]}</div>}
        {(params.get("q") || current) && (reports.length > 0 || news) && <IntentLink to={news ? "/research?view=news" : "/research"} preventScrollReset className="inline-block text-ui-caption-lg text-accent hover:underline">清除全部筛选</IntentLink>}
      </div>

      <section className="mt-6">
        {news ? news.items.length ? <>
          <DayList items={news.items} todayCount={params.get("q") ? null : news.todayCount} />
          <Pagination page={news.page} pageCount={news.pageCount} href={p => "/research?" + new URLSearchParams({ view: "news", q: params.get("q") ?? "", page: String(p) })} />
        </> : <EmptyState title={params.get("q") ? "没有符合条件的研究动态" : "暂时没有研究动态"}>
          <IntentLink to="/all" className="text-accent">查看全部动态</IntentLink>
        </EmptyState> : reports.length === 0 ? (
          <EmptyState title={params.get("q") || current ? "没有符合条件的研报" : "暂时没有研报"}>
            {params.get("q") || current ? <>换一个关键词或主题试试，或者 <IntentLink to="/research" className="text-accent hover:underline">看全部研报</IntentLink>。</> : <IntentLink to="/all?category=research" className="text-accent hover:underline">先看研究动态</IntentLink>}
          </EmptyState>
        ) : (
          <ul className="grid gap-3 lg:grid-cols-2">
            {reports.map(r => (
              <BookmarkCard key={r.id} target={"research:" + r.id} label={r.title}>
                <Card r={r} />
              </BookmarkCard>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
