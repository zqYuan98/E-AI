import { useState } from "react";
import { useLoaderData, type LoaderFunctionArgs } from "react-router";
import { Link } from "@aihot/web/lib/link";
import { pageMeta } from "@aihot/web/lib/seo";
import { loadOr404 } from "@aihot/web/lib/api.server";
import { requireAccess } from "@aihot/web/lib/access.server";
import { PRIVATE_HEADERS, usePrincipal } from "@aihot/web/lib/access";
import { buttonClass } from "@aihot/web/components/ui/Controls";
import { PhoneBar } from "@aihot/web/components/shell/PhoneBar";
import { Proposals, split, WatchEditor } from "./watch";
import type { MatchPreview } from "../market";
import { channels, emptyWatch, type Channel, type Preferences, type Subscription } from "../brief";
import { Picks, Section, Toggle } from "./picks";

export const headers = () => PRIVATE_HEADERS;
export const handle = { home: "me", name: "钉钉订阅" };
export function meta() {
  return pageMeta({ locale: "zh", title: "钉钉订阅", path: "/subscriptions", noindex: true });
}
const endpoint = "/api/access/subscriptions";
export async function loader({ request }: LoaderFunctionArgs) {
  const principal = await requireAccess(request);
  if (principal?.kind !== "member") return null;
  const result = await loadOr404<Subscription>(endpoint, { request, signal: request.signal });
  return result.owner === principal.id ? result : null;
}
const frequency = { inherit: "按片区安排", daily: "每天", weekly: "每周一", urgent: "仅临期", off: "暂停" };
const primary = buttonClass("primary");

function Settings({ data }: { data: Subscription }) {
  const principal = usePrincipal();
  const [saved, setSaved] = useState(data.settings);
  const [preview, show] = useState<MatchPreview | null>(null);
  const [p, set] = useState(saved);
  const [clients, setClients] = useState(saved.clients.join("、"));
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const patch = (v: Partial<Preferences>) => { set({ ...p, ...v }); setNote(""); show(null); };
  const w = p.watch ?? emptyWatch;
  const obsolete = [...new Set([...p.lines,...p.muted].filter(k => !data.lines.includes(k)))];
  const missing = w.sources.filter(k => !data.sources.some(s => s.id === k));
  const active = !["off", "urgent"].includes(p.frequency);
  const assigned = data.areas.some(a => a.personal);
  const optedIn = p.frequency === "daily" || p.frequency === "weekly";
  const hasField = p.fields.length > 0 || (p.useSaved && data.saved.length > 0);
  const needsInterest = optedIn && !assigned && ![w.provinces,w.places,w.companies,w.competitors,w.keywords,w.sources].some(v => v.length) && !p.kinds.includes("ai") &&
    (!hasField || !p.kinds.some(k => k !== "project"));
  const dirty = JSON.stringify(p) !== JSON.stringify(saved) || clients !== saved.clients.join("、");
  async function save(inspect = false) {
    if (principal?.id !== data.owner || busy) return;
    setBusy(true); setNote("");
    try {
      const watch = { ...w, ...Object.fromEntries((["places","companies","competitors","keywords","exclude"] as const)
        .map(key => [key, split(w[key].join("、"))])) };
      const settings = !active ? { ...saved, frequency: p.frequency } : { ...p, watch, clients: split(clients) };
      const res = await fetch(endpoint, { method: "POST", headers: { "content-type": "application/json", "x-csrf-token": principal.csrf },
        body: JSON.stringify({ owner: data.owner, settings, action: inspect ? "preview" : undefined }) });
      const value = await res.json();
      if (!res.ok) return setNote(res.status === 400 || res.status === 409 || res.status === 429 ? value.detail : "登录状态已变化，请重新打开。");
      if (inspect) { show(value); return; }
      setSaved(value); set(value); setClients(value.clients.join("、"));
      setNote(value.frequency === "off" ? "个人消息已暂停，群消息不受影响。" : "订阅已保存，下次推送时生效。");
    } catch { setNote("暂时无法确认，请检查网络后重试。"); }
    finally { setBusy(false); }
  }
  return <>
    <div className="mt-3 flex flex-wrap gap-4 text-ui-label-lg font-medium text-accent">
      <Link to="/market">我的商机 →</Link><Link to="/opportunities">查找项目 →</Link>
    </div>
    <div className="my-4 space-y-2 rounded-control bg-bg-sunk px-4 py-3 text-ui-label-lg leading-relaxed text-ink-2">
      <p className="font-semibold text-ink">{data.areas.length ? "我负责的片区" : "还没有分配片区"}</p>
      {data.areas.map(a => <p key={a.name}>{a.name} · {a.weekly ? "管理周报" : "片区早报"}{a.group && " · 群内推送"}{a.personal && " · 个人提醒"}</p>)}
      {!data.areas.length && <p>选择每天或每周一，就能自己关注地区、客户和信源。</p>}
      {!data.linked ? <p>当前账号未关联钉钉。请从公司钉钉工作台进入，用钉钉账号设置订阅。</p>
        : !data.bot ? <p>企业机器人暂不可用，可先保存偏好。</p> : null}
    </div>
    {data.recent.length > 0 && <details className="mb-5 rounded-control border border-line px-4 py-3 text-ui-label-lg">
      <summary className="cursor-pointer font-medium">简报与关注 · {data.recent.filter(r => r.follows > 0).length} 期已关注</summary>
      <div className="mt-2 divide-y divide-line">{data.recent.map(r => <Link key={r.token} to={"/briefs/" + r.token}
        className="flex justify-between gap-2 py-2.5 text-accent">{r.day} <span>{r.follows ? r.follows + " 项已关注" : "查看简报"} →</span></Link>)}</div>
    </details>}
    <fieldset disabled={busy} className="min-w-0 space-y-6">
      <Section title="个人消息" hint={p.frequency === "off" ? "暂停所有个人消息，包括临期提醒，不影响群消息。" :
        p.frequency === "urgent" ? "17:30 只提醒你已认领或负责片区内待认领、48 小时内截止的项目。其余偏好沿用上次保存的设置。" :
        "08:30 有更新才发。负责片区群已发的内容不重复私信。17:30 的临期提醒不受兴趣筛选影响。"}>
        <Picks values={Object.keys(frequency) as Preferences["frequency"][]} selected={[p.frequency]} label={v => frequency[v]}
          onChange={v => patch({ frequency: v.at(-1) ?? p.frequency })} />
      </Section>
      {needsInterest && <p role="status" className="text-ui-label text-ink-2">请在下方选择关注省份、客户、业务词或电力专业。</p>}
      {!assigned && p.frequency === "urgent" && <p className="text-ui-label text-ink-2">你已认领的项目仍可收到临期提醒。</p>}
      {active && <>
        <Section title="我想收到" hint={p.frequency === "inherit" ? "按片区安排时，只收管理员分配的内容。" : "主动订阅可跨片区接收所选专业动态。AI 前沿只推电力相关内容。"}>
          <Picks values={Object.keys(channels) as Channel[]} selected={p.kinds} label={k => channels[k]} onChange={kinds => patch({ kinds })} />
        </Section>
        <WatchEditor w={w} data={data} explicit={optedIn} patch={changes => patch({ watch: { ...w, ...changes } })} />
        {!!obsolete.length && <p className="text-ui-label text-hot">已停用的方向会保留，但不再匹配 · {obsolete.join("、")}
          <button className="ml-2 underline" onClick={() => patch({ lines: p.lines.filter(k => !obsolete.includes(k)), muted: p.muted.filter(k => !obsolete.includes(k)) })}>移除旧方向</button></p>}
        {!!missing.length && <p className="text-ui-label text-hot">部分信源已停用，保留关注可在恢复后继续接收。
          <button className="underline" onClick={() => patch({ watch: { ...w, sources: w.sources.filter(k => !missing.includes(k)) } })}>移除停用信源</button></p>}
        {p.kinds.includes("project") && <Section title="商机方向" hint="不选时保留所有方向。填写客户后，个人简报仅保留名称匹配的商机。多个关键词用顿号分开。">
          <Picks values={data.lines} selected={p.lines} onChange={lines => patch({ lines, muted: p.muted.filter(l => !lines.includes(l)) })} />
          <label className="mt-4 block text-ui-label text-ink-2">只看这些客户（选填）
            <input className="mt-1 block h-11 w-full rounded-control border border-line-strong bg-surface px-3 text-ui-body text-ink"
              value={clients} maxLength={500} placeholder="例如 国网安徽、合肥供电" onChange={e => { setClients(e.target.value); setNote(""); show(null); }} />
          </label>
          {p.muted.length > 0 && <div className="mt-3 text-ui-label text-ink-3">已减少推荐，点按恢复
            <Picks values={p.muted} selected={p.muted} onChange={muted => patch({ muted })} /></div>}
        </Section>}
        {p.kinds.some(k => k !== "project" && k !== "ai") && <Section title="电力专业" hint="选择方向后，按专业标签和标题过滤资讯、政策和研报。">
          <Picks values={data.fields} selected={p.fields} onChange={fields => patch({ fields })} />
          <Toggle on={p.useSaved} onChange={useSaved => patch({ useSaved })}>同步已收藏的专业{data.saved.length ? " · " + data.saved.join("、") : ""}</Toggle>
        </Section>}
      </>}
      {active && <section className="space-y-2">
        <button className="press min-h-10 rounded-full bg-accent-soft px-4 text-ui-label-lg font-medium text-accent" disabled={busy || !p.kinds.length}
          onClick={() => save(true)}>试算近 7 天 · 不发送</button>
        {preview && <div role="status" className="rounded-control bg-bg-sunk p-4 text-ui-label-lg">
          <p className="font-semibold">匹配 {preview.count} 条更新 · {preview.projects} 个项目或标包</p>
          <p className="mt-1 text-ui-caption-lg text-ink-3">{preview.count > 30 ? "更新较多，可加地市或排除词。这里只显示部分示例，正式推送会去重。" : preview.count ? "下列为部分示例。正式推送会去重，新增关注只收之后的内容。" : "试试减少筛选条件，或检查所选内容和地区。"}</p>
          {preview.items.map(row => <a key={row.key} className="mt-2 block break-words text-accent" href={row.href} target="_blank" rel="noreferrer">{row.why} · {row.title} ↗</a>)}
        </div>}
      </section>}
    </fieldset>
    <Proposals data={data} select={id => {
      patch({ frequency: optedIn ? p.frequency : "daily", kinds: [...new Set<Channel>([...p.kinds,"power"])], watch: { ...w, sources: [...new Set([...w.sources, id])] } });
      setNote("已加入关注。请核对频率并保存订阅。");
    }} />
    <p className="mt-5 text-ui-caption-lg leading-relaxed text-ink-3">偏好随账号保存。简报打开、跟进和收藏用于统计推送效果，简报记录保留 180 天。</p>
    <div className="sticky bottom-[calc(50px+env(safe-area-inset-bottom))] lg:bottom-0 mt-6 flex flex-wrap items-center justify-end gap-3 border-t border-line bg-bg py-3">
      <span className="mr-auto text-ui-label text-ink-2" role="status">{note || (dirty ? "有未保存的更改" : "当前 · " + frequency[saved.frequency])}</span>
      {dirty && <button disabled={busy} className="text-ui-label text-ink-3" onClick={() => { show(null); set(saved); setClients(saved.clients.join("、")); setNote(""); }}>撤销</button>}
      <button className={primary} disabled={!dirty || busy || (active && !p.kinds.length)} onClick={() => save()}>{busy ? "保存中…" : "保存订阅"}</button>
    </div>
  </>;
}

export default function Subscriptions() {
  const data = useLoaderData<typeof loader>();
  return <div className="mx-auto max-w-[var(--page-max-reading)] pb-16">
    <PhoneBar title="钉钉订阅" back={{ to: "/more", label: "我的" }} />
    <h1 data-page-title="" className="mt-2 text-ui-heading-lg font-bold">钉钉订阅</h1>
    {data ? <Settings key={data.owner} data={data} /> : <p className="my-4 text-ink-3">请用成员账号设置个人订阅。</p>}
  </div>;
}
