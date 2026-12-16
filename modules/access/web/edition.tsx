import { useEffect, useState } from "react";
import { useLoaderData, type LoaderFunctionArgs } from "react-router";
import { beijingDate, beijingTime } from "@aihot/contracts/time";
import { Link } from "@aihot/web/lib/link";
import { pageMeta } from "@aihot/web/lib/seo";
import { loadOr404 } from "@aihot/web/lib/api.server";
import { requireAccess } from "@aihot/web/lib/access.server";
import { PRIVATE_HEADERS, usePrincipal } from "@aihot/web/lib/access";
import { PhoneBar } from "@aihot/web/components/shell/PhoneBar";
import { MemberStar } from "@aihot/web/features/feed/MemberBookmarks";
import { channels, type Edition, type Subscription } from "../brief";

export const headers = () => ({ ...PRIVATE_HEADERS, "Referrer-Policy": "no-referrer" });
export const handle = { home: "me", name: "钉钉简报" };
export function meta() {
  return pageMeta({ locale: "zh", title: "钉钉简报", path: "/subscriptions", noindex: true });
}
export async function loader({ request, params }: LoaderFunctionArgs) {
  const principal = await requireAccess(request);
  if (principal?.kind !== "member") return null;
  const path = "/api/access/briefs/" + encodeURIComponent(params.token!);
  const edition = await loadOr404<Edition>(path, { request, signal: request.signal });
  return edition.owner === principal.id ? { ...edition, path } : null;
}

type Item = Edition["items"][number];
function Brief({ data }: { data: Edition & { path: string } }) {
  const principal = usePrincipal();
  const [following, setFollowing] = useState(data.following);
  const [muted, setMuted] = useState(data.muted);
  const [pending, setPending] = useState("");
  const [note, setNote] = useState("");
  const csrf = principal?.id === data.owner ? principal.csrf : "";
  const { owner, path } = data;
  useEffect(() => {
    if (!csrf) return;
    let timer: number | undefined;
    const schedule = () => {
      window.clearTimeout(timer);
      if (document.visibilityState === "visible") timer = window.setTimeout(() => {
        document.removeEventListener("visibilitychange", schedule);
        void fetch(path, { method: "POST", headers: { "content-type": "application/json", "x-csrf-token": csrf },
          body: JSON.stringify({ owner, action: "open" }) }).catch(() => {});
      }, 500);
    };
    schedule();
    document.addEventListener("visibilitychange", schedule);
    return () => { window.clearTimeout(timer); document.removeEventListener("visibilitychange", schedule); };
  }, [path, owner, csrf]);
  async function act(item: Item, mute = false) {
    if (pending || !csrf) return;
    setPending(item.key); setNote("");
    const post = async (url: string, body: Record<string, unknown>) => {
      const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json", "x-csrf-token": csrf },
        body: JSON.stringify({ owner, ...body }) });
      if (!res.ok) throw new Error();
      return res.json();
    };
    try {
      if (mute && item.line) {
        const endpoint = "/api/access/subscriptions";
        const res = await fetch(endpoint);
        if (!res.ok) throw new Error();
        const current: Subscription = await res.json();
        if (current.owner !== owner) throw new Error();
        const p = current.settings;
        const remove = muted.includes(item.line);
        const next = p.muted.filter(l => l !== item.line);
        if (!remove) next.push(item.line);
        const updated = await post(endpoint, { settings: { ...p, muted: next } });
        setMuted(updated.muted);
        setNote(remove ? "已恢复原订阅。" : "个人简报将跳过这个方向，临期提醒不变。");
      } else {
        const result = await post(path, { action: "follow", key: item.key, on: !following.includes(item.key) });
        setFollowing(result.following);
        setNote(result.following.includes(item.key) ? "已加入本期关注。认领后可登记团队进度。" : "已取消关注。");
      }
    } catch { setNote("未能保存，请刷新页面后重试。"); }
    finally { setPending(""); }
  }
  const groups = new Map<string, Item[]>();
  for (const item of data.items) {
    const rows = groups.get(item.cluster) ?? [];
    rows.push(item);
    groups.set(item.cluster, rows);
  }
  function row(item: Item) {
    const due = item.due && new Date(item.due);
    const on = following.includes(item.key);
    return <article key={item.key} className="py-3">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="mb-1 text-ui-label text-ink-3">{item.why || channels[item.kind]} · {item.source}
            {due && <span className="ml-2 text-hot">{beijingDate(due).slice(5)} {beijingTime(due).slice(0, 5)} 截止</span>}</p>
          <h2 className="break-words text-ui-body font-semibold leading-snug hover:text-accent">
            {!item.href ? item.title : item.external
              ? <a href={item.href} rel="noopener noreferrer" target="_blank">{item.title} ↗</a>
              : <Link to={item.href}>{item.title}</Link>}
          </h2>
        </div>
        <MemberStar target={item.key} label={item.title} />
      </div>
      {item.summary && <p className="mt-1 line-clamp-2 break-words text-ui-body-sm text-ink-2">{item.summary}</p>}
      {item.kind === "project" && <div className="mt-2 flex flex-wrap items-center gap-3 text-ui-label">
        <Link className="press inline-flex min-h-9 items-center font-semibold text-accent" to={"/market?target=" + encodeURIComponent(item.key)}>认领与进度 →</Link>
        <button disabled={!!pending} className="press min-h-9 rounded-full bg-accent-soft px-3 font-medium text-accent" aria-pressed={on}
          onClick={() => act(item)}>{pending === item.key ? "正在保存…" : on ? "已关注 · 取消" : "关注本项"}</button>
        {item.line && data.lines.includes(item.line) && <button className="press min-h-9 text-ink-3 hover:text-accent" disabled={!!pending}
          onClick={() => act(item, true)}>{muted.includes(item.line) ? "恢复" : "少推"}“{item.line}”</button>}
      </div>}
    </article>;
  }
  return <>
    <header className="flex flex-wrap items-center justify-between gap-2 pb-4">
      <div><h1 data-page-title="" className="text-ui-heading-lg font-semibold">{data.title}</h1>
        <p className="mt-1 text-ui-label text-ink-3">{data.day} · {groups.size} 条更新</p></div>
      <Link to="/subscriptions" className="press text-ui-label-lg text-accent">管理订阅</Link>
    </header>
    {note && <div className="sticky top-14 z-10 flex justify-between gap-3 rounded-control bg-bg-sunk px-3 py-2 text-ui-label" role="status">
      {note}<button onClick={() => setNote("")}>关闭</button></div>}
    {!groups.size && <p className="my-6 text-ink-3">本期内容已下架或过期。</p>}
    <div className="divide-y divide-line">{[...groups].map(([key, rows]) =>
      <section key={key}>{row(rows[0]!)}
        {rows.length > 1 && <details className="pb-3"><summary className="cursor-pointer py-2 text-ui-label text-accent">{rows[0]!.kind === "project" ? `同一公告另有 ${rows.length - 1} 个标包` : `另有 ${rows.length - 1} 篇相关报道`}</summary>
          <div className="divide-y divide-line border-l-2 border-line pl-3">{rows.slice(1).map(row)}</div></details>}
      </section>
    )}</div>
  </>;
}

export default function BriefPage() {
  const data = useLoaderData<typeof loader>();
  return <div className="mx-auto max-w-[var(--page-max-reading)] py-3">
    <PhoneBar title="钉钉简报" back={{ to: "/subscriptions", label: "钉钉订阅" }} />
    {data ? <Brief key={data.path + data.owner} data={data} /> : <p className="my-4 text-ink-3">请用接收简报的成员账号打开。</p>}
  </div>;
}
