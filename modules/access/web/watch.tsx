import { useState } from "react";
import { useRevalidator } from "react-router";
import { usePrincipal } from "@aihot/web/lib/access";
import type { Subscription, Watch } from "../brief";
import { Picks, Section } from "./picks";
import { postMarket } from "./market-action";

const input = "mt-1 block min-h-11 w-full rounded-control border border-line-strong bg-surface px-3 text-ui-body text-ink";
const fields = [
  ["places", "地市、区县或供电单位", "合肥、肥西、安庆供电"],
  ["keywords", "业务关键词", "无人机、图像识别、负荷预测"],
  ["exclude", "排除词", "食堂、物业"],
  ["companies", "关注客户项目和动态", "国网安徽、合肥供电"],
  ["competitors", "竞争对手", "公司全称或常用简称，至少 3 个字"],
] as const;
export const split = (s: string) => s.split(/[,，、\n；;]/).map(v => v.trim()).filter(Boolean);
export function WatchEditor({ w, data, patch, explicit }: {
  w: Watch; data: Subscription; patch: (v: Partial<Watch>) => void; explicit: boolean;
}) {
  const [search, find] = useState("");
  const sources = data.sources.filter(s => s.name.toLowerCase().includes(search.trim().toLowerCase()));
  const selected = w.sources.map(id => data.sources.find(s => s.id === id)?.name ?? "信源已停用");
  return <Section title="个人监控" hint="多个词用顿号分隔。同一栏命中一个即可，排除词优先。">
    <div className="space-y-4 rounded-panel border border-line bg-surface p-4">
      {explicit && <details>
        <summary className="cursor-pointer text-ui-label-lg font-medium text-accent">关注省份 · {w.provinces.join("、") || "按负责片区和关注内容"}</summary>
        <p className="my-2 text-ui-caption-lg text-ink-3">可跨片区选择。选定后，个人早报只看这些省份，负责人临期提醒照常。</p>
        <Picks values={data.provinces} selected={w.provinces} onChange={provinces => patch({ provinces })} />
      </details>}
      {fields.map(([key, label, example]) => !explicit && (key === "companies" || key === "competitors") ? null :
        <label key={key} className="block text-ui-label-lg text-ink-2">{label}
          <input className={input} placeholder={example} maxLength={800} value={w[key].join("、")}
            onChange={e => patch({ [key]: e.target.value ? e.target.value.split("、") : [] })} />
        </label>)}
      {explicit ? <>
        <p className="text-ui-caption-lg leading-relaxed text-ink-3">地市、区县和省份会筛选全部早报内容，包括政策和研报。地点按标题、项目和采购单位匹配。业务词筛选商机，也可关注相关报道。关注客户可增加其采购项目，客户和竞对动态从所选资讯中匹配，市场公告需勾选电力资讯。候选公示与中标结果分别标明。“公告提及竞对”只说明名称出现，需打开原文核实。</p>
        <details>
          <summary className="cursor-pointer text-ui-label-lg font-medium text-accent">关注信源 · {selected.length ? selected.length + " 个" : "从已接入来源选择"}</summary>
          <input className={input} type="search" aria-label="搜索信源" value={search} onChange={e => find(e.target.value)} placeholder="搜索网站或平台" />
          <div className="mt-2 max-h-60 overflow-y-auto">
            {sources.slice(0,50).map(s => <label key={s.id} className="flex min-h-10 items-center gap-2 text-ui-label-lg">
              <input type="checkbox" checked={w.sources.includes(s.id)} className="size-4 accent-accent"
                onChange={e => patch({ sources: e.target.checked ? [...w.sources, s.id] : w.sources.filter(id => id !== s.id) })} />{s.name}</label>)}
            {sources.length > 50 && <p className="text-ui-label text-ink-3">还有更多来源，请输入名称查找。</p>}
            {!sources.length && <p className="py-2 text-ui-label text-ink-3">没有匹配信源，可在下方申请接入。</p>}
          </div>
        </details>
        {selected.length > 0 && <div className="flex flex-wrap gap-2">{w.sources.map((id,i) =>
          <button className="press min-h-9 rounded-full bg-accent-soft px-3 text-ui-label text-accent" key={id}
            onClick={() => patch({ sources: w.sources.filter(k => k !== id) })}>{selected[i]} ×</button>)}</div>}
      </> : <p className="text-ui-caption-lg text-ink-3">切换到“每天”或“每周一”，可自主选择省份、客户、竞对和信源。</p>}
    </div>
  </Section>;
}

const states = { pending: "待审核", rejected: "已退回", approved: "已接入", withdrawn: "已撤回" };
export function Proposals({ data, select }: { data: Subscription; select: (id: string) => void }) {
  const principal = usePrincipal();
  const [name, rename] = useState("");
  const [address, write] = useState("");
  const [note, show] = useState("");
  const [busy, wait] = useState(false);
  const router = useRevalidator();
  async function send(id?: number) {
    if (busy || !principal || principal.id !== data.owner) return;
    wait(true); show("");
    try {
      await postMarket(data.owner, principal.csrf, id ? { action: "withdraw", id } : { action: "propose", name, address: address.trim() });
      if (!id) { rename(""); write(""); }
      await router.revalidate();
      show(id ? "已撤回。" : "已提交给管理员，审核结果会显示在这里。");
    } catch (e) { show((e as Error).message); }
    finally { wait(false); }
  }
  return <details className="my-5 rounded-control border border-line p-4 text-ui-label-lg">
    <summary className="cursor-pointer font-semibold">申请新信源{data.requests.length ? " · 查看处理结果" : ""}</summary>
    <p className="my-2 text-ui-caption-lg text-ink-3">提供公开栏目、招标列表、公众号文章或 RSS，管理员核实并接入后可订阅。请勿提交登录链接和密钥。</p>
    <label>来源名称<input className={input} value={name} maxLength={80} onChange={e => rename(e.target.value)} /></label>
    <label className="mt-3 block">公开网址<input type="url" className={input} placeholder="https://" value={address} maxLength={600} onChange={e => write(e.target.value)} /></label>
    <button className="press my-3 min-h-10 rounded-full bg-accent-soft px-4 font-medium text-accent disabled:opacity-50"
      disabled={busy || !name.trim() || !address.trim()} onClick={() => send()}>{busy ? "正在处理…" : "提交审核"}</button>
    {note && <p role="status" className="mb-2 text-ink-2">{note}</p>}
    {data.requests.map(r => <div key={r.id} className="border-t border-line py-2">
      <div className="flex flex-wrap items-center gap-2"><span className="break-words font-medium">{r.name}</span>
        <span className="text-ink-3">{states[r.state]}</span>
        {r.state === "pending" && <button disabled={busy} className="min-h-9 text-accent" onClick={() => send(r.id)}>撤回申请</button>}
        {r.sourceId && data.sources.some(s => s.id === r.sourceId) && <button className="min-h-9 text-accent" onClick={() => select(r.sourceId!)}>加入关注</button>}
      </div>
      {r.reason && <p className="break-words text-ink-3">{r.reason}</p>}
    </div>)}
  </details>;
}
