import "./models.css";
import { useEffect, useState } from "react";
import { useLoaderData, type ShouldRevalidateFunction } from "react-router";
import { loadOr404 } from "@aihot/web/lib/api.server";
import { PRIVATE_HEADERS } from "@aihot/web/lib/access";
import { MemberStar } from "@aihot/web/features/feed/MemberBookmarks";
import { PillTabs } from "@aihot/web/components/ui/Tabs";
import { Collapse } from "@aihot/web/components/ui/Presence";
import { IconChevronDown } from "@aihot/web/components/icons";
import { pageMeta } from "@aihot/web/lib/seo";
import { boards, type Catalog, type Board, type ModelEntry, type ModelDetail } from "../catalog.ts";
import { yuanPrice } from "../types.ts";
import { Count, Empty, Search, Toggle, ToolPage, actionClass, useChange, useFilters } from "./shared";

export const handle = { home: "frontier", name: "模型榜" };
export const headers = () => PRIVATE_HEADERS;
export function meta() {
  return pageMeta({ locale: "zh", title: "模型榜", path: "/models", noindex: true });
}
export const shouldRevalidate: ShouldRevalidateFunction = ({ currentUrl, nextUrl, defaultShouldRevalidate }) =>
  currentUrl.pathname === nextUrl.pathname && currentUrl.search !== nextUrl.search ? false : defaultShouldRevalidate;
export function loader({ request }: { request: Request }) {
  return loadOr404<Catalog>("/api/site/frontier/models", { request, signal: request.signal });
}

function Details({ model }: { model: ModelEntry }) {
  const [detail, setDetail] = useState<ModelDetail>();
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!model.detail) return;
    const controller = new AbortController();
    fetch("/api/site/frontier/models/" + encodeURIComponent(model.id), { signal: controller.signal })
      .then((r) => {
        if (!r.ok) throw Error();
        return r.json();
      })
      .then(setDetail)
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      });
    return () => controller.abort();
  }, [model, attempt]);
  return (
    <div className="space-y-2 border-t border-line-soft bg-bg-sunk px-4 py-4 text-ui-label leading-relaxed text-ink-2 sm:px-6">
      <p>
        {model.date && model.date + " 上线 · "}上下文 {model.context} · 缓存命中 {model.cached} · 综合单价 {model.typical}
      </p>
      {model.note && <p>{model.note}</p>}
      {model.official && (
        <a className="inline-block text-accent hover:underline" href={model.official} rel="noreferrer" target="_blank">
          厂商定价 ↗
        </a>
      )}
      <div className="flex flex-wrap gap-x-5 gap-y-2">
        {Object.entries(boards).map(([key, label]) => {
          const r = model.ranks[key as Board];
          return (
            r && (
              <span key={key}>
                {label} <b>{r.score}</b> · 第 {r.rank} 名
              </span>
            )
          );
        })}
      </div>
      {model.detail && !detail && (
        <div role="status">
          {error ? (
            <button
              className="press text-accent"
              onClick={() => {
                setError(false);
                setAttempt((n) => n + 1);
              }}
            >
              评测未加载，重试
            </button>
          ) : (
            "正在读取评测…"
          )}
        </div>
      )}
      {detail && (
        <div className="anim-fade-in">
          <p className="mb-2 text-ink-3">评测明细 · {detail.updated} · 原始成绩 / 折算分</p>
          {detail.tests.map((t, i) => (
            <div key={i} className="flex flex-wrap justify-between gap-x-4 border-t border-line-soft py-2">
              <span>
                {t.url ? (
                  <a className="hover:text-accent hover:underline" href={t.url} target="_blank" rel="noreferrer">
                    {t.name} ↗
                  </a>
                ) : (
                  t.name
                )}
                <small className="ml-2 text-ink-3">
                  {t.area} · {t.organization} · {t.date}
                </small>
              </span>
              <span className="num">
                {t.result} / {t.score}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function cost(v: string) {
  return v.replace(/（\$[^）]+）/g, "");
}
const sortLabels = {
  rank: "按排名",
  input: "输入价低优先",
  output: "输出价低优先",
  cached: "缓存价低优先",
  typical: "综合单价低优先",
};
type Order = keyof typeof sortLabels;

export default function Models() {
  const data = useLoaderData<typeof loader>();
  const { params, change, reset, search, setSearch } = useFilters();
  const [notes, setNotes] = useState(false);
  const [selected, select] = useState("");
  const board = (Object.keys(boards).find((k) => data.boards[k as Board] && params.get("board") === k) ?? "overall") as Board;
  const info = data.boards[board];
  const tabs = Object.entries(boards)
    .filter(([k]) => k === "overall" || data.boards[k as Board])
    .map(([key, label]) => ({ key, label }));
  const view =
    params.get("view") === "price" ? "price" : params.get("view") === "value" && data.available.includes("value") ? "value" : "rank";
  const sort = (Object.keys(sortLabels).find((k) => k === params.get("sort")) ?? (view === "price" ? "typical" : "rank")) as Order;
  const filters = (["open", "domestic"] as const).filter((k) => data.available.includes(k));
  const needle = search.trim().toLowerCase();
  const list = data.rows.filter(
    (m) =>
      (view === "price" ? m.priced : !info || !!m.ranks[board]) &&
      (view !== "value" || m.best) &&
      filters.every((k) => !params.has(k) || m[k]) &&
      (m.name + " " + m.vendor).toLowerCase().includes(needle),
  );
  const value = (m: ModelEntry) => (sort === "rank" ? (m.ranks[board]?.rank ?? m.rank ?? Infinity) : yuanPrice(m[sort]));
  list.sort((a, b) => value(a) - value(b));
  const ref = useChange([view, board, sort, ...filters.filter((k) => params.has(k))].join("/"));
  const prices = view === "price";
  return (
    <ToolPage
      title="大模型排行榜"
      intro={
        data.rows.length
          ? [!prices && info?.coverage, (prices ? data.updated : info?.updated || data.updated).replace("（北京时间）", "") + " 更新"]
              .filter(Boolean)
              .join(" · ")
          : "模型数据暂未就绪"
      }
      action={
        <button className={actionClass} aria-expanded={notes} onClick={() => setNotes(!notes)}>
          <span className="hidden sm:inline">评分与计价</span>说明{" "}
          <IconChevronDown size={14} className={notes ? "turn rotate-180" : "turn"} />
        </button>
      }
    >
      <Collapse open={notes}>
        <div className="mb-5 space-y-1 rounded-panel bg-bg-sunk p-4 text-ui-label leading-relaxed text-ink-2">
          <p>
            综合分汇总第三方实测成绩，编程占 38%，科研和专业办公各 19%，知识问答占 14%，真人盲选占
            10%。分数不是正确率。点模型名可看已同步的评测和来源。
          </p>
          <p>
            价格按每百万 Token 计。综合单价按缓存、输入、输出 7∶2∶1
            折算。分档按首档排序，缺价排在最后。性价比视图保留同等预算下综合分最高的模型。{data.exchange}
          </p>
        </div>
      </Collapse>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        {tabs.length > 1 && !prices && view !== "value" && (
          <PillTabs
            layoutId="model-board"
            label="评测领域"
            size="sm"
            items={tabs}
            active={board}
            onSelect={(k) => change("board", k)}
          />
        )}
        <PillTabs
          layoutId="model-view"
          label="查看方式"
          size="sm"
          items={[
            { key: "rank", label: "榜单" },
            ...(data.updated ? [{ key: "price", label: "价格" }] : []),
            ...(data.available.includes("value") ? [{ key: "value", label: "性价比" }] : []),
          ]}
          active={view}
          onSelect={(k) => change("view", k)}
        />
      </div>
      <div className="overflow-clip rounded-panel border border-line bg-surface">
        <div className="flex flex-wrap items-center gap-2 p-3 sm:gap-3 sm:px-5">
          <span className="mr-auto min-w-20 font-semibold text-ink">
            <Count>{list.length}</Count> 个模型
          </span>
          <Search value={search} onChange={setSearch} label="搜索模型或厂商" />
          {filters.map((k) => (
            <Toggle key={k} active={params.has(k)} onChange={() => change(k, params.has(k) ? "" : "1")}>
              {k === "open" ? "开放权重" : "国产"}
            </Toggle>
          ))}
          <select
            className="h-10 min-w-0 max-w-[6rem] rounded-full touch:h-11 sm:max-w-none border border-line bg-surface px-3 text-ui-label text-ink"
            value={sort}
            aria-label="模型排序"
            onChange={(e) => change("sort", e.target.value)}
          >
            {Object.entries(sortLabels).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </div>
        <div className="model-grid hidden border-y border-line bg-bg-sunk py-3 text-ui-caption-lg text-ink-3 side:grid">
          <span>名次</span>
          <span>模型 / 厂商</span>
          <span>{prices ? "上下文" : "上线日期"}</span>
          <span>{prices ? "综合单价" : "评测数"}</span>
          {["缓存命中", "输入价", "输出价"].map((label) => (
            <span key={label}>
              {label}
              <small className="block">元 / 百万 Token</small>
            </span>
          ))}
          <span className="text-right">评分</span>
        </div>
        <div ref={ref} className="divide-y divide-line-soft">
          {!list.length && (
            <Empty reset={data.rows.length ? reset : undefined}>
              {data.rows.length ? "没有符合这些条件的模型" : "暂时没有可用榜单"}
            </Empty>
          )}
          {list.map((m) => {
            const r = m.ranks[board],
              open = selected === m.id;
            return (
              <div key={m.id} className="relative">
                <button
                  className="model-grid group grid w-full items-center py-4 text-left text-ui-label text-ink-2 transition-colors hover:bg-bg-sunk aria-expanded:bg-bg-sunk"
                  aria-label={m.name + " 详情"}
                  aria-expanded={open}
                  onClick={() => select(open ? "" : m.id)}
                >
                  <span className="num text-ink-3">{r?.rank ?? m.rank ?? "—"}</span>
                  <span className="min-w-0 break-words">
                    <b className="text-ui-body-sm text-ink group-hover:text-accent">{m.name}</b>
                    <span className="mt-0.5 block text-ui-caption-lg text-ink-3">{m.vendor}</span>
                  </span>
                  <span className="num hidden side:block">{prices ? m.context : (m.date ?? "—")}</span>
                  <span className="num hidden side:block">{prices ? cost(m.typical) : (m.detail?.counts[boards[board]] ?? "—")}</span>
                  <span className="num hidden side:block">{cost(m.cached)}</span>
                  <span className="model-in num">
                    <small className="text-ink-3 side:hidden">输入 </small>
                    {cost(m.input)}
                  </span>
                  <span className="model-out num">
                    <small className="text-ink-3 side:hidden">输出 </small>
                    {cost(m.output)}
                  </span>
                  <strong className="num text-right text-ui-heading-sm text-accent">{r?.score ?? m.score}</strong>
                </button>
                <MemberStar target={"model:" + m.id} label={m.name} className="absolute right-1 top-3" />
                <Collapse open={open}>
                  <Details model={m} />
                </Collapse>
              </div>
            );
          })}
        </div>
      </div>
      <p className="mt-3 text-ui-caption-lg text-ink-3">
        北京时间 · 人民币 / 百万 Token · 点模型查看分档价格和评测来源。
        {info && data.updated && info.updated !== data.updated && "价格更新于 " + data.updated}
      </p>
    </ToolPage>
  );
}
