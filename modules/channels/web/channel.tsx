import { useHiddenPaths } from "@aihot/web/lib/access";
// 频道页（政策动态、行业热点）共用的页面：“全部动态”里这几类的条目，按分类、标签或搜索词筛选、翻页。
// 数据就是引擎的 /api/site/pool，和“全部动态”同一个读取层；频道只决定收哪几类、给哪些筛选（后台可改）和自动话题。
// 每个频道一个路由文件（trends.tsx 等），声明它在手机底栏属于哪个标签，loader 在 channel.server.ts。
import { Form, useLoaderData, useNavigation } from "react-router";
import { Link } from "@aihot/web/lib/link";
import type { PoolResponse } from "@aihot/contracts/site";
import { pageMeta } from "@aihot/web/lib/seo";
import { IntentLink } from "@aihot/web/components/ui/IntentLink";
import { EmptyState } from "@aihot/web/components/ui/Page";
import { PhoneBar } from "@aihot/web/components/shell/PhoneBar";
import { DayList, Pagination } from "@aihot/web/features/feed/DayList";
import { CHANNELS, categoryLabel, type ChannelDefinition, type ChannelKey, type ChannelQuery, type ChannelView, type Chip as ChipSpec } from "../channels.ts";

interface Loaded { hot: boolean; stories: boolean; key: ChannelKey; view: ChannelView; query: ChannelQuery; data: PoolResponse }

export function meta({ data, location }: { data?: Loaded; location: { pathname: string } }) {
  if (!data) return pageMeta({ locale: "zh", title: "频道", path: location.pathname });
  return pageMeta({ locale: "zh", title: data.view.title, description: data.view.lead, path: CHANNELS[data.key].path });
}

/** 频道收不止一类时，默认看全部这几类（category 为空）。 */
const defaultCategoryOf = (def: ChannelDefinition) => (def.categories.length > 1 ? null : def.categories[0]!);

function href(path: string, query: ChannelQuery, defaultCategory: string | null) {
  const sp = new URLSearchParams();
  if (query.category && query.category !== defaultCategory) sp.set("category", query.category);
  if (query.tag) sp.set("tag", query.tag);
  if (query.q) sp.set("q", query.q);
  if (query.page > 1) sp.set("page", String(query.page));
  return sp.size ? `${path}?${sp}` : path;
}

function Chip({ to, active, children }: { to: string; active: boolean; children: React.ReactNode }) {
  return (
    <IntentLink to={to} preventScrollReset aria-current={active ? "true" : undefined}
      className={`rounded-full border px-3 py-1 text-ui-caption-lg transition-colors ${active ? "border-accent bg-accent text-accent-contrast" : "border-line bg-surface text-ink-3 hover:text-accent"}`}>
      {children}
    </IntentLink>
  );
}

export default function ChannelPage() {
  const { key, view, query, data, hot, stories } = useLoaderData() as Loaded;
  const channel: ChannelDefinition = CHANNELS[key];
  const hidden = useHiddenPaths();
  const navigation = useNavigation();
  const busy = navigation.state === "loading" && navigation.location?.pathname === channel.path;
  const defaultCategory = defaultCategoryOf(channel);
  const to = (change: Partial<typeof query>) => href(channel.path, { ...query, page: 1, ...change }, defaultCategory);
  const filtered = !!(query.tag || query.q || query.category !== defaultCategory);
  // A chip filters by its tag, or searches its words (and then shows as the search).
  const chipTo = (chip: ChipSpec) => to(chip.tag ? { tag: query.tag === chip.tag ? null : chip.tag } : { tag: null, q: query.q === chip.q ? null : chip.q! });
  const chipOn = (chip: ChipSpec) => (chip.tag ? query.tag === chip.tag : !query.tag && query.q === chip.q);

  return (
    <div className="mx-auto max-w-[var(--page-max-reading)] pb-14">
      <PhoneBar back={channel.tab ? undefined : { to: "/more", label: "我的" }} title={view.title} />
      <header className="pb-2 pt-3 lg:pt-1">
        <div className="flex items-baseline justify-between gap-3">
          <h1 data-page-title="" className="text-ui-heading-lg font-semibold leading-[1.3] text-ink">{view.title}</h1>
          {channel.link && !hidden.includes(channel.link.to) && <Link to={channel.link.to} className="shrink-0 text-ui-label text-accent hover:underline">{channel.link.label} →</Link>}
        </div>
        {(hot || stories) && <nav aria-label="热点视图" className="mt-2 flex flex-wrap gap-x-5 text-ui-label font-medium text-accent">
          {hot && <IntentLink className="press inline-flex min-h-11 items-center" to="/hot">热点榜 →</IntentLink>}
          {stories && <IntentLink className="press inline-flex min-h-11 items-center" to="/stories">事件追踪 →</IntentLink>}
        </nav>}
        {view.lead && <p className="mt-1.5 text-ui-label leading-relaxed text-ink-3">{view.lead}</p>}
      </header>

      <div className="mt-4 space-y-2.5">
        <Form preventScrollReset role="search" method="get" action={channel.path} className="flex gap-2">
          {query.category && query.category !== defaultCategory && <input type="hidden" name="category" value={query.category} />}
          {query.tag && <input type="hidden" name="tag" value={query.tag} />}
          <input key={query.q ?? ""} aria-label={channel.searchHint} type="search" name="q" defaultValue={query.q ?? ""} maxLength={200} placeholder={channel.searchHint}
            className="h-9 min-w-0 flex-1 rounded-full border border-line bg-surface px-4 text-ui-label-lg text-ink outline-none focus:border-accent" />
          <button type="submit" disabled={busy} className="h-9 shrink-0 rounded-full border border-line bg-surface px-4 text-ui-label text-ink-2 hover:text-accent">{busy ? "查询中…" : "搜索"}</button>
        </Form>
        {channel.categories.length > 1 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-ui-caption text-ink-4">分类</span>
            <Chip to={to({ category: null })} active={!query.category}>全部</Chip>
            {channel.categories.map((c) => <Chip key={c} to={to({ category: query.category === c ? null : c })} active={query.category === c}>{categoryLabel(c)}</Chip>)}
          </div>
        )}
        {view.topics.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-ui-caption text-ink-4" title="按最近 7 天的报道量自动更新">热门话题</span>
            {view.topics.map((t) => (
              <Chip key={t.tag} to={chipTo({ label: t.tag, tag: t.tag })} active={query.tag === t.tag}>
                {t.tag}<span className="num ml-1 opacity-70">{t.recent}{t.recent > t.before ? "↑" : ""}</span>
              </Chip>
            ))}
          </div>
        )}
        {view.rows.map((row, i) => (
          <div key={row.label} className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-ui-caption text-ink-4">{row.label}</span>
            {i === 0 && view.topics.length === 0 && <Chip to={channel.path} active={!filtered}>全部</Chip>}
            {row.chips.map((c) => <Chip key={c.label} to={chipTo(c)} active={chipOn(c)}>{c.label}</Chip>)}
          </div>
        ))}
        {filtered && <div className="flex flex-wrap items-center gap-x-3 text-ui-label text-ink-3">
          <span role="status">找到 {data.total >= 2000 ? "2000+" : data.total} 条</span>
          {query.q && <Link to={to({ q: null })} preventScrollReset className="text-accent">清除搜索</Link>}
          <Link to={channel.path} preventScrollReset className="text-accent hover:underline">清除全部筛选</Link>
        </div>}
      </div>

      <section aria-busy={busy} className={`mt-6 transition-opacity ${busy ? "opacity-50" : ""}`}>
        {data.items.length === 0 ? (
          <EmptyState title={filtered ? "没有符合条件的内容" : "这里暂时还没有内容"}>
            {filtered ? "换一个关键词或筛选试试。" : <Link to="/all" className="text-accent hover:underline">查看全部动态</Link>}
          </EmptyState>
        ) : (
          <DayList items={data.items} todayCount={query.q ? null : data.todayCount} />
        )}
      </section>
      <Pagination page={data.page} pageCount={data.pageCount} href={(p) => href(channel.path, { ...query, page: p }, defaultCategory)} />
    </div>
  );
}
