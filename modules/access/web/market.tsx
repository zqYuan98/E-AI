import { useState } from "react";
import { useLoaderData, useRevalidator, type LoaderFunctionArgs } from "react-router";
import { beijingDate, beijingTime } from "@aihot/contracts/time";
import { Link } from "@aihot/web/lib/link";
import { loadOr404 } from "@aihot/web/lib/api.server";
import { requireAccess } from "@aihot/web/lib/access.server";
import { PRIVATE_HEADERS, usePrincipal } from "@aihot/web/lib/access";
import { PhoneBar } from "@aihot/web/components/shell/PhoneBar";
import { pageMeta } from "@aihot/web/lib/seo";
import { nextStages, stages, type Deal, type Desk, type Stage } from "../market";
import { postMarket } from "./market-action";

export const headers = () => PRIVATE_HEADERS;
export const handle = { home: "me", name: "我的商机" };
export const meta = () => pageMeta({ locale: "zh", title: "我的商机", path: "/market", noindex: true });
export async function loader({ request }: LoaderFunctionArgs) {
  const principal = await requireAccess(request);
  if (principal?.kind !== "member") return null;
  const key = new URL(request.url).searchParams.get("target") ?? "";
  const query = /^opportunity:[1-9]\d{0,17}$/.test(key) ? "?target=" + encodeURIComponent(key) : "";
  const data = await loadOr404<Desk>("/api/access/market" + query, { request, signal: request.signal });
  return data.owner === principal.id ? data : null;
}

const labels: Record<Stage, string> = { claimed: "我来认领", following: "开始跟进", bid: "登记投标", won: "登记中标", lost: "登记失标", released: "释放商机" };
const date = (value: string) => beijingDate(new Date(value)) + " " + beijingTime(new Date(value)).slice(0, 5);
function Project({ deal: d, owner, linked }: { deal: Deal; owner: string; linked: boolean }) {
  const principal = usePrincipal();
  const revalidator = useRevalidator();
  const [note, write] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirm, ask] = useState<Stage | null>(null);
  const stage = d.current?.stage ?? "released";
  const open = stage === "released";
  const locked = busy || revalidator.state === "loading";
  const actions = d.mine || (open && d.available) ? nextStages[stage] : [];
  const label = (s: Stage) => s === "following" && stage === s ? "添加跟进记录" :
    s === "following" && stage === "bid" ? "撤回投标登记" : s === "bid" && ["won","lost"].includes(stage) ? "撤回结果" : labels[s];
  async function change(s: Stage) {
    if (locked || !principal || principal.id !== owner) return;
    if (s !== confirm && (["released","won","lost"].includes(s) || label(s).startsWith("撤回"))) return ask(s);
    setBusy(true); setError("");
    try {
      await postMarket(owner, principal.csrf, { action: "advance", target: d.target, revision: d.current?.revision ?? 0, stage: s, note });
      await revalidator.revalidate();
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }
  return <article className="card min-w-0 space-y-3 p-4 sm:p-5">
    <div className="flex flex-wrap items-center justify-between gap-2 text-ui-label">
      <span className="font-medium text-accent">{open ? d.available ? "待认领" : "暂不可认领" : (d.mine ? "我" : d.current?.name) + " · " + stages[stage]}</span>
      {d.current && <time className="text-ink-3">{date(d.current.at)}</time>}
    </div>
    <h2 className="break-words text-ui-body-lg font-semibold leading-snug">{d.href ? <Link to={d.href} className="hover:text-accent">{d.title} ↗</Link> : d.title}</h2>
    {d.history.length > 0 && <details className="text-ui-label-lg text-ink-2">
      <summary className="cursor-pointer py-1">跟进记录 · {d.history.length}</summary>
      <ol className="ml-1 border-l border-line pl-3">{d.history.map(r => <li key={r.revision} className="py-1.5">
        <span className="text-ink-3">{date(r.at)} · </span>{stages[r.stage]}
        {r.note && <p className="whitespace-pre-wrap break-words py-1">{r.note}</p>}</li>)}</ol>
    </details>}
    {open && d.available && <p className="text-ui-label text-ink-3">同事可看到负责人和阶段，备注仅本人和管理员可见。{linked ? "认领后，17:30 的临期提醒转给你，可在钉钉订阅中暂停。" : "当前账号未关联钉钉。认领后请从钉钉工作台登录，关联前临期提醒仍按片区发送。"}</p>}
    {d.mine && <textarea className="min-h-16 w-full rounded-control border border-line bg-bg p-3 text-ui-body-sm" maxLength={500}
      aria-label="跟进备注" placeholder={stage === "bid" ? "可记录中标单位、结果依据或失标原因" : "记录沟通进展或下一步安排（选填）"}
      value={note} disabled={locked} onChange={e => write(e.target.value)} />}
    {!!actions.length && <div className="flex flex-wrap items-center gap-2 text-ui-label-lg">
      {confirm && <p className="w-full text-ink-2">{confirm === "released" ? "释放后其他同事可以认领，已有记录会保留。" : "请核对项目和进度，确认后将写入记录。"}</p>}
      {(confirm ? [confirm] : actions).map((s,i) => <button key={s} disabled={locked || (s === stage && !note.trim())}
        className={"press min-h-10 rounded-full px-4 font-medium disabled:opacity-50 " + (s === "released" || s === "lost" ? "text-hot" : i ? "text-accent" : "bg-accent-soft text-accent")}
        onClick={() => change(s)}>{confirm && "确认"}{label(s)}</button>)}
      {confirm && <button className="min-h-10 px-3 text-ink-2" disabled={locked} onClick={() => ask(null)}>取消</button>}
      {locked && <span role="status">正在更新…</span>}
    </div>}
    {error && <p role="alert" className="text-ui-label text-hot">{error} <button onClick={() => revalidator.revalidate()} className="underline">刷新进度</button></p>}
  </article>;
}

export default function Market() {
  const data = useLoaderData<typeof loader>();
  const [filter, select] = useState("全部");
  const options = ["全部","跟进中","已投标","已结案","曾跟进"];
  const rows = data?.deals.filter(d => filter === "全部" || filter === (!d.mine && d.history.length ? "曾跟进" : d.current?.stage === "bid" ? "已投标" :
    ["won","lost"].includes(d.current?.stage ?? "") ? "已结案" : "跟进中")) ?? [];
  return <div className="mx-auto max-w-[var(--page-max-reading)] space-y-4 py-3">
    <PhoneBar title="我的商机" back={{ to: "/opportunities", label: "商机中心" }} />
    <header className="flex items-center justify-between gap-3">
      <h1 data-page-title="" className="text-ui-heading-lg font-semibold">我的商机</h1>
      <Link to="/opportunities" className="text-ui-label-lg text-accent">查找项目 →</Link>
    </header>
    {!!data && data.deals.length > 1 && <div className="flex flex-wrap gap-2">{options.map(v => <button key={v}
      aria-pressed={v === filter} onClick={() => select(v)} className={"press min-h-10 rounded-full px-3 text-ui-label " +
        (v === filter ? "bg-accent-soft font-semibold text-accent" : "text-ink-2")}>{v}</button>)}</div>}
    {data ? rows.map(d => <Project key={data.owner + d.target + ":" + d.current?.revision} deal={d} owner={data.owner} linked={data.linked} />) :
      <p>请使用成员账号查看自己的商机。</p>}
    {data && !rows.length && <p className="py-8 text-ui-body-sm text-ink-2">{data.deals.length ? "这个阶段暂时没有项目。" : "在商机详情或钉钉简报中认领项目后，可以在这里记录进度和投标结果。"}</p>}
  </div>;
}
