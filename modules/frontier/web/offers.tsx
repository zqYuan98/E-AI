import { useEffect, useState, useRef } from "react";
import { useLoaderData, useLocation, useRevalidator, type ShouldRevalidateFunction } from "react-router";
import { pageMeta } from "@aihot/web/lib/seo";
import { PRIVATE_HEADERS, usePrincipal } from "@aihot/web/lib/access";
import { Link } from "@aihot/web/lib/link";
import { loadOr404 } from "@aihot/web/lib/api.server";
import { Collapse, Presence } from "@aihot/web/components/ui/Presence";
import { IconCheck, IconChevronDown, IconExternal } from "@aihot/web/components/icons";
import { monthDayTime } from "@aihot/web/lib/format";
import { cycles, nextCycle, type Wallet } from "../catalog.ts";
import { Count, Empty, ToolPage, Search, Toggle, actionClass, useFilters, useChange } from "./shared";

export const handle = { home: "frontier", name: (path: string) => (path === "/claims" ? "我的领取记录" : "免费额度") };
export const headers = () => PRIVATE_HEADERS;
export function meta({ location }: { location: { pathname: string } }) {
  return pageMeta({ locale: "zh", title: handle.name(location.pathname), path: location.pathname, noindex: true });
}
export const shouldRevalidate: ShouldRevalidateFunction = ({ currentUrl, nextUrl, defaultShouldRevalidate }) =>
  currentUrl.pathname === nextUrl.pathname && currentUrl.search !== nextUrl.search ? false : defaultShouldRevalidate;
export function loader({ request }: { request: Request }) {
  return loadOr404<Wallet>("/api/site/frontier/wallet", { request, signal: request.signal });
}

export default function Offers() {
  const data = useLoaderData<typeof loader>();
  const principal = usePrincipal();
  const path = useLocation().pathname;
  const personal = path === "/claims";
  const { params, change, search, setSearch, reset } = useFilters();
  const { revalidate } = useRevalidator();
  const [claims, set] = useState(data.claimed);
  const [pending, wait] = useState("");
  const [message, notify] = useState("");
  const [failed, fail] = useState(false);
  const [opened, open] = useState("");
  const [undo, remember] = useState("");
  const restore = useRef<string | undefined>(undefined);
  const [explain, explainSet] = useState(false);
  const busy = useRef(false);
  const serverOffset = useRef(0);
  useEffect(() => {
    if (!busy.current) {
      serverOffset.current = Date.parse(data.now) - Date.now();
      set(data.claimed);
      remember("");
      notify("");
    }
  }, [data]);
  useEffect(() => {
    const refresh = () => {
      if (!busy.current && document.visibilityState === "visible") void revalidate();
    };
    window.addEventListener("focus", refresh);
    const next = Math.min(...data.rows.map((o) => (claims[o.id] ? (nextCycle(o, Date.parse(claims[o.id]!)) ?? Infinity) : Infinity)));
    const delay = next - (Date.now() + serverOffset.current);
    const timer =
      Number.isFinite(delay) && delay < 2_147_000_000
        ? setTimeout(refresh, Math.max(1500, delay + 500))
        : undefined;
    return () => {
      clearTimeout(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [revalidate, claims, data.rows, data.now]);
  useEffect(() => {
    if (!message || failed) return;
    const timer = setTimeout(() => notify(""), 3800);
    return () => clearTimeout(timer);
  }, [message, failed]);
  const api = params.has("api"),
    free = !personal && params.has("unclaimed");
  const matches = data.rows.filter(
    (o) =>
      (!api || o.api) &&
      (!personal || claims[o.id]) &&
      (!free || !claims[o.id]) &&
      [o.title, o.vendor, o.usage, o.steps].join(" ").toLowerCase().includes(search.trim().toLowerCase()),
  );
  const count = data.rows.filter((o) => claims[o.id]).length;
  const amount = data.rows.reduce((sum, o) => sum + (!claims[o.id] && o.yuan ? o.yuan : 0), 0);
  const ref = useChange([api, free, path].join());
  async function mark(id: string, reverse = false) {
    if (busy.current || !principal) return;
    busy.current = true;
    wait(id);
    notify("");
    fail(false);
    const saved = !!claims[id];
    try {
      const res = await fetch("/api/site/frontier/claim", {
        method: "POST",
        headers: { "content-type": "application/json", "x-csrf-token": principal.csrf },
        body: JSON.stringify({ id, claimed: !saved, previous: claims[id], restore: reverse ? restore.current : undefined, owner: data.owner }),
      });
      if (!res.ok) throw Error(res.status === 401 ? "登录已过期，请重新登录。" : "状态可能已更新，请刷新后重试。");
      const result = await res.json();
      if (result.owner !== data.owner || !!result.claimed[id] === saved) throw Error("记录已在其他设备变更，请刷新。");
      serverOffset.current = Date.parse(result.now) - Date.now();
      set(result.claimed);
      restore.current = claims[id];
      remember(id);
      notify(saved ? "已取消标记" : "已记录领取");
    } catch (e) {
      fail(true);
      notify(e instanceof Error && e.name === "Error" ? e.message : "暂时无法连接，请刷新核对。");
    } finally {
      wait("");
      busy.current = false;
    }
  }
  return (
    <ToolPage
      title={handle.name(path)}
      intro={personal ? "只有你能查看，记录随账号同步。" : "查看领取条件，到账后再标记已领取。"}
      action={
        <Link to={personal ? "/free-tokens" : "/claims"} className={actionClass}>
          {personal ? "浏览免费额度" : "领取记录"} <span aria-hidden="true">→</span>
        </Link>
      }
    >
      {data.rows.length > 0 && !personal && (
        <div className="mb-4 grid grid-cols-1 gap-x-4 gap-y-3 rounded-panel border border-line bg-surface p-4 sm:grid-cols-[1fr_2fr] sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-1 sm:block">
            <p className="text-ui-label text-ink-3">未标记额度估值</p>
            <div className="my-1 text-ui-heading-sm sm:text-ui-title-6 font-semibold tracking-tight text-accent">
              ≈ ¥<Count>{Number(amount.toFixed(2))}</Count>
            </div>
            <button
              className="press text-ui-caption-lg text-ink-3 hover:text-accent"
              aria-expanded={explain}
              onClick={() => explainSet(!explain)}
            >
              怎么计算 <span aria-hidden="true">{explain ? "−" : "+"}</span>
            </button>
          </div>
          <div>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-1 text-ui-label text-ink-3">
              <strong className="text-ink">
                本期已标记 <Count>{count}</Count> / {data.rows.length}
              </strong>
              <small>{data.updated} 更新</small>
            </div>
            <div className="flex min-w-0 gap-0.5 sm:flex-wrap sm:gap-1.5" aria-hidden="true">
              {data.rows.map((o) => (
                <span
                  key={o.id}
                  className={"h-2 w-3 min-w-0 rounded-mark transition-colors sm:h-4 " + (claims[o.id] ? "bg-accent" : "bg-line")}
                />
              ))}
            </div>
            <p className="mt-3 text-ui-caption text-ink-3">包含新用户及限时活动。估值不代表实际可领金额。</p>
          </div>
          <Collapse className="sm:col-span-2" open={explain}>
            <p className="text-ui-label leading-relaxed text-ink-2">
              加总有公开折价且尚未标记的活动，原价与折算依据见每项详情。没有明确价格的积分或免费体验不计金额。周期记录以北京时间估算，个人周期从标记时间起算，实际以平台为准。
            </p>
          </Collapse>
        </div>
      )}
      {data.rows.length > 0 && (!personal || count > 0) && (
        <div className="flex flex-wrap items-center gap-2">
          <Search label="搜索平台、模型或用途" value={search} onChange={setSearch} />
          <Toggle active={api} onChange={() => change("api", api ? "" : "1")}>
            支持 API
          </Toggle>
          {!personal && (
            <Toggle active={free} onChange={() => change("unclaimed", free ? "" : "1")}>
              未领取
            </Toggle>
          )}
        </div>
      )}
      <div ref={ref}>
        {!matches.length && (
          <Empty reset={search || api || free ? reset : undefined}>
            {!data.rows.length
              ? "额度清单暂时不可用。"
              : personal && !count
                ? "还没有领取记录。确认到账后，点“标记已领”就会显示在这里。"
                : "没有符合条件的活动。"}
          </Empty>
        )}
        {Object.entries(cycles).map(([cycle, label]) => {
          const items = matches.filter((o) => o.cycle === cycle);
          if (!items.length) return null;
          return (
            <section className="mt-7" key={cycle}>
              <h2 className="mb-3 text-ui-subheading font-semibold text-ink">
                {label}额度{" "}
                <span className="ml-1 text-ui-caption-lg font-normal text-ink-3">
                  <Count>{items.length}</Count> 项
                </span>
              </h2>
              <ul className="divide-y divide-line-soft rounded-panel border border-line bg-surface">
                {items.map((o) => {
                  const at = claims[o.id],
                    next = at ? nextCycle(o, Date.parse(at)) : null,
                    expanded = opened === o.id;
                  return (
                    <li key={o.id} className="p-4 sm:px-5">
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
                        <button
                          className="min-w-0 grow basis-80 text-left hover:text-accent"
                          aria-expanded={expanded}
                          onClick={() => open(expanded ? "" : o.id)}
                        >
                          <span className="flex items-center gap-2 text-ui-body-sm font-semibold">
                            {o.title}
                            <IconChevronDown size={14} className={"turn shrink-0 " + (expanded ? "rotate-180" : "")} />
                          </span>
                          <span className="mt-1 block text-ui-label text-ink-3">
                            {o.conditions || o.vendor} · {o.verified.slice(0, 10)} 核实
                          </span>
                          {at && (
                            <span className="anim-swap-in mt-1 block text-ui-caption-lg text-accent">
                              {monthDayTime(at)} 已标记{next ? " · 预计 " + monthDayTime(new Date(next).toISOString()) + " 刷新" : ""}
                            </span>
                          )}
                        </button>
                        <div className="flex w-full flex-wrap items-center justify-end gap-2 md:w-auto">
                          <b className="num mr-auto text-ui-label text-accent md:mr-3">{o.amount.split("（")[0]}</b>
                          <a className={actionClass + " !px-3"} href={o.url} rel="noreferrer" target="_blank">
                            {at ? "平台" : "去领"} <IconExternal size={13} />
                          </a>
                          <button
                            className="press inline-flex min-h-10 touch:min-h-11 min-w-[86px] items-center justify-center rounded-full bg-accent px-3 text-ui-label font-medium text-accent-contrast aria-pressed:bg-accent-soft aria-pressed:text-accent"
                            aria-pressed={!!at}
                            aria-busy={pending === o.id}
                            disabled={!!pending}
                            onClick={() => mark(o.id)}
                          >
                            {pending === o.id ? (
                              "保存中…"
                            ) : at ? (
                              <>
                                <IconCheck size={15} className="mr-1 anim-swap-in" />
                                已领
                              </>
                            ) : (
                              "标记已领"
                            )}
                          </button>
                        </div>
                      </div>
                      <Collapse open={expanded}>
                        <div className="mt-4 grid gap-2 rounded-control bg-bg-sunk p-4 text-ui-label leading-relaxed text-ink-2">
                          {[
                            ["平台", o.vendor],
                            ["额度", o.amount],
                            ["领取方式", o.steps],
                            ["适用范围", o.usage],
                            ["有效期", o.valid],
                            ["核实记录", o.verified],
                          ].map(
                            ([k, v]) =>
                              v && (
                                <p key={k}>
                                  <b className="mr-3 text-ink">{k}</b>
                                  {v}
                                </p>
                              ),
                          )}
                        </div>
                      </Collapse>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>
      <Presence show={!!message} motion="float">
        <div
          role="status"
          className="fixed inset-x-0 bottom-24 z-40 mx-auto flex w-fit max-w-[90%] items-center gap-3 rounded-full bg-ink px-5 py-2 text-ui-label text-bg shadow-lg lg:bottom-8"
        >
          {message}
          <button
            className="press min-h-8 touch:min-h-11 whitespace-nowrap font-semibold underline"
            onClick={() => {
              if (failed) {
                notify("");
                void revalidate();
              } else if (undo) void mark(undo, true);
            }}
          >
            {failed ? "刷新" : claims[undo] ? "撤销" : "恢复"}
          </button>
        </div>
      </Presence>
    </ToolPage>
  );
}
