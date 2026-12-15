import { copyText, publicOriginal } from "@aihot/web/lib/clipboard";
import { useEffect, useState } from "react";
import { redirect, Form, useLoaderData, useNavigation } from "react-router";
import { ACCESS, PRIVATE_HEADERS } from "@aihot/web/lib/access";
import { loadOr404 } from "@aihot/web/lib/api.server";
import { pageMeta, siteUrl } from "@aihot/web/lib/seo";
import { fullDateTime, monthDayTime } from "@aihot/web/lib/format";
import { IntentLink } from "@aihot/web/components/ui/IntentLink";
import { PillTabs } from "@aihot/web/components/ui/Tabs";
import { ToolLinks } from "./shared";
import { Collapse } from "@aihot/web/components/ui/Presence";
import { Pagination } from "@aihot/web/features/feed/DayList";
import { MemberStar } from "@aihot/web/features/feed/MemberBookmarks";
import { PhoneBar } from "@aihot/web/components/shell/PhoneBar";
import { IconExternal } from "@aihot/web/components/icons";
import type { Screen } from "@aihot/web/components/shell/screens";
import { originalLink, type Briefing, type News } from "../types.ts";

export const handle: Screen = { tab: "frontier", name: "AI 前沿" };
export function headers() {
  return PRIVATE_HEADERS;
}

export async function loader({ request }: { request: Request }) {
  if (!ACCESS) throw new Response(null, { status: 404 });
  const p = new URL(request.url).searchParams;
  if (p.get("tab") === "models" || p.get("tab") === "resets") {
    const path = "/" + p.get("tab");
    p.delete("tab");
    throw redirect(path + (p.toString() ? "?" + p : ""));
  }
  const query = new URLSearchParams({ newsOnly: "1" });
  for (const k of ["q", "page", "kind"]) if (p.get(k)) query.set(k, p.get(k)!);
  return loadOr404<Briefing>(`/api/site/frontier?${query}`, { request, signal: request.signal });
}

export function meta() {
  return pageMeta({ locale: "zh", title: "AI 前沿", description: "通用 AI 新动态、模型价格和额度变化。", path: "/ai", noindex: true });
}

const inputClass =
  "h-10 min-w-0 rounded-full border border-line bg-surface px-4 text-ui-label-lg text-ink outline-none focus:border-accent";
const resetClass = "inline-flex min-h-11 shrink-0 items-center px-1 text-ui-label text-accent hover:underline";

export default function Frontier() {
  const data = useLoaderData<typeof loader>();
  const href = (kind: string, page = 1, q = data.q) => {
    const params = new URLSearchParams();
    if (kind) params.set("kind", kind);
    if (q) params.set("q", q);
    if (page > 1) params.set("page", String(page));
    const query = params.toString();
    return query ? "/ai?" + query : "/ai";
  };
  const busy = useNavigation().state !== "idle";
  return (
    <div aria-busy={busy} className="mx-auto max-w-[var(--page-max-reading)] pb-12">
      <PhoneBar title="AI 前沿" />
      <header className="mb-5 pt-3 lg:pt-1">
        <h1 data-page-title="" className="text-ui-heading-lg font-semibold text-ink">
          AI 前沿
        </h1>
        <p className="mt-1.5 text-ui-label leading-relaxed text-ink-3">
          {data.times.news ? `通用 AI 动态 · ${monthDayTime(data.times.news)} 同步` : "正在获取最新动态，请稍后再来。"}
        </p>
      </header>
      <ToolLinks />
      {data.times.news && (
        <>
          <Form method="get" role="search" action="/ai" preventScrollReset className="mt-4 flex items-center gap-2">
            {data.kind && <input type="hidden" name="kind" value={data.kind} />}
            <input
              key={data.q}
              type="search"
              name="q"
              maxLength={60}
              defaultValue={data.q}
              aria-label="搜索 AI 动态"
              placeholder="搜标题、摘要或来源"
              className={inputClass + " flex-1"}
            />
            {data.q && (
              <IntentLink to={href(data.kind, 1, "")} className={resetClass}>
                清除
              </IntentLink>
            )}
            <button disabled={busy} className="h-10 shrink-0 rounded-full bg-ink px-4 text-ui-label text-bg press">
              {busy ? "查询中…" : "搜索"}
            </button>
          </Form>
          {data.facets.length > 1 && <PillTabs className="mt-3" size="sm" layoutId="frontier-kind" label="动态分类" active={data.kind}
            items={data.facets.map(f => ({ ...f, to: href(f.key) }))} />}
          {data.kind === "power" && <p className="mt-3 text-ui-label text-ink-3">标题或摘要提到了电力、电网、储能、光伏等关键词。</p>}
          {!data.news.length && <p className="my-10 text-center text-ui-body-sm text-ink-3">没有符合条件的动态。<IntentLink to="/ai" className={resetClass}>清除筛选</IntentLink></p>}
          <ul className="divide-y divide-line-soft">
            {data.news.map((n) => (
              <Story key={n.id} news={n} />
            ))}
          </ul>
          <Pagination
            page={data.page}
            pageCount={data.pages}
            href={(p) => href(data.kind, p)}
          />
        </>
      )}
    </div>
  );
}

function Story({ news: n }: { news: News }) {
  const url = originalLink(n.links.original);
  const share = publicOriginal(url, siteUrl());
  const [copy, setCopy] = useState("");
  useEffect(() => {
    if (!copy) return;
    const timer = setTimeout(() => setCopy(""), 2200);
    return () => clearTimeout(timer);
  }, [copy]);
  const [expanded, setExpanded] = useState(false);
  const long = n.summary && n.summary.length > 145;
  return (
    <li className="flex items-start gap-2 py-5">
      <article className="min-w-0 flex-1 break-words">
        <p className="text-ui-label text-ink-3">
          {n.source.name} ·{" "}
          <time dateTime={n.discoveredAt} title={fullDateTime(n.discoveredAt)}>
            {monthDayTime(n.discoveredAt)}
          </time>
        </p>
        <h2 className="mt-1.5 text-ui-body-lg font-semibold leading-snug text-ink">
          {url ? (
            <a className="hover:text-accent" href={url} target="_blank" rel="noopener noreferrer">
              {n.title} <IconExternal size={14} className="inline-block text-ink-3" />
            </a>
          ) : (
            n.title
          )}
        </h2>
        {n.summary && (
          <div className="mt-2 text-ui-body-sm leading-relaxed text-ink-2">
            {long ? n.summary.slice(0, 145) : n.summary}
            {long && (
              <Collapse open={expanded}>
                <span>{n.summary.slice(145)}</span>
              </Collapse>
            )}
            {long && (
              <button
                aria-expanded={expanded}
                className="ml-2 min-h-11 text-ui-label text-accent lg:min-h-0"
                onClick={() => setExpanded(!expanded)}
              >
                {expanded ? "收起" : "展开"}
              </button>
            )}
          </div>
        )}
        {share && <button type="button" className="press mt-1 min-h-9 text-ui-label text-accent hover:underline" onClick={async () => {
          try { await copyText(share); setCopy("已复制原文链接"); }
          catch { setCopy("复制失败，点此重试"); }
        }}><span aria-live="polite">{copy || "复制原文链接"}</span></button>}
      </article>
      <MemberStar target={"ai:" + n.id} label={n.title} />
    </li>
  );
}
