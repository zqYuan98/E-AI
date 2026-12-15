// 研报库列表：搜索标题、机构、摘要和要点，按主题筛选。研报原文在研报网站上看，站内只有摘要和要点。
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
  return cachedPage(300, await loadOr404<ResearchListResponse>(`/api/site/research${query.size ? `?${query}` : ""}`, { request, signal: request.signal }));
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
  const { reports, topics } = useLoaderData<typeof loader>();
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
          电力与人工智能相关的研究报告。站内是摘要和关键数据、观点（每条附研报原话）；完整报告请点开后到研报网站阅读，版权归原机构所有，请勿外传。
        </p>
      </header>

      <div className="mt-4 space-y-2.5">
        <Form role="search" method="get" action="/research" preventScrollReset className="flex gap-2">
          {current && <input type="hidden" name="topic" value={current} />}
          <input key={params.get("q") ?? ""} type="search" aria-label="搜索研报" name="q" defaultValue={params.get("q") ?? ""} maxLength={40} placeholder="搜标题、机构、摘要或要点，例如 虚拟电厂、算力"
            className="h-9 min-w-0 flex-1 rounded-full border border-line bg-surface px-4 text-ui-label-lg text-ink outline-none focus:border-accent" />
          <button type="submit" disabled={busy} className="h-9 shrink-0 rounded-full border border-line bg-surface px-4 text-ui-label text-ink-2 hover:text-accent">{busy ? "查询中…" : "搜索"}</button>
        </Form>
        {topics.length > 0 && <div className="flex flex-wrap gap-1.5">{[chip(null, "全部主题"), ...topics.map((t) => chip(t.topic, `${t.topic} ${t.count}`))]}</div>}
        {(params.get("q") || current) && reports.length > 0 && <IntentLink to="/research" preventScrollReset className="inline-block text-ui-caption-lg text-accent hover:underline">清除全部筛选</IntentLink>}
      </div>

      <section className="mt-6">
        {reports.length === 0 ? (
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
