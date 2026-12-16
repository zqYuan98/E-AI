import { useState } from "react";
import { useLoaderData, type LoaderFunctionArgs } from "react-router";
import { adminGet } from "@aihot/web/lib/admin.server";
import { useAdminAction } from "@aihot/web/features/admin/action";
import { AdminPage, Badge, Button, ButtonLink, Card, Input, ReasonDialog, Stat } from "@aihot/web/features/admin/ui";
import { channels, type Area, type Channel, type Overview, type Preview } from "../brief";
import { Picks, Section, Toggle } from "./picks";

const api = "/api/admin/briefings";
export async function loader({ request }: LoaderFunctionArgs) { return adminGet<Overview>(request, api); }
export const meta = () => [{ title: "片区与订阅" }, { name: "robots", content: "noindex, nofollow" }];

const presets: Record<string, string[]> = { 安徽: ["安徽"], 西北: ["陕西", "甘肃", "宁夏", "青海", "新疆"], 云南: ["云南"] };
const blank: Area = { id: 0, version: 0, name: "", provinces: [], members: [], lines: [], groupId: null,
  kinds: ["project", "policy", "power"], personal: false, weekly: false, maybe: false, enabled: false };
const status: Record<string, string> = { sent: "已受理", sending: "待核实", unknown: "结果不明", failed: "失败" };
type Action = { key: "save" | "pause" | "delete"; area: Area };

export default function Briefings() {
  const d = useLoaderData<typeof loader>();
  const { busy, pending, run } = useAdminAction();
  const [draft, setDraft] = useState<Area | null>(null);
  const [search, setSearch] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [action, setAction] = useState<Action | null>(null);
  const [issue, setIssue] = useState("");
  const edit = (next: Area | null) => {
    setDraft(next); setPreview(null); setIssue(""); setSearch("");
    window.scrollTo({ top: 0 });
  };
  const patch = (v: Partial<Area>) => { if (draft) setDraft({ ...draft, ...v }); setPreview(null); setIssue(""); };
  const selected = (a: Area) => d.people.filter(p => a.members.includes(p.id));
  const robot = (a: Area) => d.groups.find(g => g.id === a.groupId);
  const stats = d.stats;
  const members = d.people.filter(p => (!p.disabled || draft?.members.includes(p.id)) && (!search.trim() || p.name.includes(search.trim()) || String(p.id) === search.trim()));
  const invalid = !draft ? "" : !draft.name.trim() ? "先给片区取个名字" : !draft.provinces.length ? "至少选一个省份" : !draft.kinds.length ? "至少选一种内容" : "";
  const creating = (name = "") => edit({ ...blank, name, provinces: presets[name] ?? [] });
  async function inspect() {
    if (!draft) return;
    const result = await run<Preview>("POST", api, { action: "preview", area: draft }, { label: "preview", revalidate: false });
    setPreview(result);
    if (!result) setIssue("未能预览，请检查配置后重试。");
  }
  const activating = action?.key === "save" && action.area.enabled;
  return <AdminPage title="片区与订阅" subtitle="按项目所在地分发。地点不明或跨省的项目留在商机中心。"
    actions={!draft && <><ButtonLink to="/admin/briefings/market">信源申请与商机进度</ButtonLink><Button tone="primary" onClick={() => creating()}>新建片区</Button></>}>
    <div className="space-y-5">
      {(!d.push || !d.bot) && <div role="status" className="rounded-control bg-bg-sunk px-4 py-3 text-ui-label text-ink-2">
        {!d.push ? "钉钉推送总开关已关闭，仍可保存和预览。" : "尚未配置企业应用，个人消息暂不可用。"}
      </div>}
      {draft ? <Card title={draft.id ? "编辑片区" : "新建片区"} right={<Button size="sm" disabled={busy} onClick={() => edit(null)}>取消</Button>}>
        <fieldset disabled={busy} className="min-w-0 space-y-5">
          <div className="grid gap-4 md:grid-cols-2">
            <Section title="片区名称">
              <Input aria-label="片区名称" placeholder="例如 安徽" maxLength={30} value={draft.name} onChange={e => patch({ name: e.target.value })} />
            </Section>
            <Section title="发送时间">
              <select aria-label="发送时间" className="h-10 w-full rounded-control border border-line bg-surface px-2 text-ui-body-sm text-ink" value={draft.weekly ? "weekly" : "daily"} onChange={e => patch({ weekly: e.target.value === "weekly" })}>
                <option value="daily">片区早报 · 每天 08:30</option><option value="weekly">管理周报 · 周一 08:30</option>
              </select>
            </Section>
          </div>
          <Section title={"覆盖省份 · 已选 " + draft.provinces.length} hint="每省只归一个已启用的早报片区。管理周报可跨片区。">
            <div className="mb-2 flex flex-wrap gap-3 text-ui-label text-accent">
              {Object.keys(presets).map(k => <button type="button" key={k} onClick={() => patch({ provinces: presets[k], name: draft.name || k })}>套用{k}</button>)}
              {draft.weekly && <button type="button" onClick={() => patch({ provinces: d.provinces })}>全选省份</button>}
              <button type="button" onClick={() => patch({ provinces: [] })}>清空</button>
            </div>
            <Picks values={d.provinces} selected={draft.provinces} onChange={provinces => patch({ provinces })} />
          </Section>
          <Section title="接收群" hint="在投标商机的推送群里设置为片区专用。每个机器人只绑定一个片区。">
            <select aria-label="接收群" className="h-10 w-full rounded-control border border-line bg-surface px-2 text-ui-body-sm text-ink" value={draft.groupId ?? ""}
              onChange={e => patch({ groupId: Number(e.target.value) || null })}>
              <option value="">不发群消息</option>
              {d.groups.map(g => <option key={g.id} value={g.id}>{g.name}{g.enabled ? "" : "（已停用）"}</option>)}
            </select>
          </Section>
          <Section title={"负责人 · 已选 " + draft.members.length} hint="允许一人负责多个片区。请按实际群成员分配，系统不会读取群名单。">
            <div className="mb-2 max-w-sm"><Input aria-label="查找成员" placeholder="按姓名或编号查找" value={search} onChange={e => setSearch(e.target.value)} /></div>
            <Picks values={members.map(p => p.id)} selected={draft.members} label={id => {
              const m = members.find(p => p.id === id)!;
              return m.name + " · " + id + (m.disabled ? " 已停用" : m.linked ? "" : " 未关联");
            }} onChange={ids => patch({ members: ids })} />
            {!members.length && <p className="text-ui-label text-ink-3">没有找到可选成员</p>}
            <Toggle on={draft.personal} onChange={personal => patch({ personal })}>向负责人推送个人订阅{draft.weekly ? "" : "，17:30 提醒 48 小时内截止的相关项目"}</Toggle>
          </Section>
          <Section title="内容类型">
            <Picks values={Object.keys(channels) as Channel[]} selected={draft.kinds} label={k => channels[k]} onChange={kinds => patch({ kinds })} />
          </Section>
          {draft.kinds.includes("project") && <Section title="商机业务方向" hint="不限制方向时，包含本片区全部相关项目。">
            <Picks values={[...new Set([...d.lines, ...draft.lines])]} selected={draft.lines}
              label={line => d.lines.includes(line) ? line : line + "（旧方向，点按移除）"} onChange={lines => patch({ lines })} />
            <Toggle on={draft.maybe} onChange={maybe => patch({ maybe })}>包含国网待确认项目</Toggle>
          </Section>}
          <div className="border-t border-line pt-3">
            <Toggle on={draft.enabled} onChange={enabled => patch({ enabled })}>启用定时推送</Toggle>
            <p className="text-ui-caption-lg text-ink-3">启用或更换范围后只发新发现的内容。只换负责人时保留待发内容。群里已有的内容不重复私信，临期提醒除外。</p>
          </div>
          {preview && <div role="status" className="space-y-2 rounded-control border border-line bg-bg-sunk p-4 text-ui-label-lg text-ink-2">
            <p className="font-semibold text-ink">近 7 天试算 · {preview.counts} 条更新，涉及 {preview.projects} 个项目或标包</p>
            {preview.titles.map((t,i) => <p key={i} className="break-words">{i+1}. {t}</p>)}
            <p>{preview.period} · {preview.recipients.join("、") || "还没有接收方"}</p>
            {preview.unavailable.length > 0 && <p>跳过 {preview.unavailable.join("、")}</p>}
            <p className="text-ui-caption-lg text-ink-3">全站有 {preview.missing} 个候选项目地点不明确，未分发。实际私信还会按个人兴趣、暂停设置和群记录去重。预览不会发送消息。</p>
          </div>}
          <div className="flex flex-wrap items-center justify-end gap-3">
            <span className="mr-auto text-ui-label text-ink-3">{invalid || issue || (draft.enabled && !preview ? "请先核对预览" : "")}</span>
            <Button disabled={!!invalid} busy={pending === "preview"} onClick={inspect}>预览，不发送</Button>
            <Button tone="primary" disabled={!!invalid || (draft.enabled && (!preview || !preview.recipients.length))}
              onClick={() => setAction({ key: "save", area: draft })}>{draft.enabled ? "保存并启用" : "保存为停用"}</Button>
          </div>
        </fieldset>
      </Card> : <>
        <Card title="片区安排" right={<ButtonLink size="sm" to="/admin/opportunities#push-groups">管理推送群</ButtonLink>}>
          {!d.areas.length && <div className="space-y-3">
            <p className="text-ui-body-sm text-ink-2">选择常用范围开始配置。模板不指定人员或群，保存前可预览。</p>
            <div className="flex flex-wrap gap-2">{Object.keys(presets).map(name => <Button key={name} onClick={() => creating(name)}>{name} · {presets[name]!.length} 省区</Button>)}</div>
          </div>}
          <div className="divide-y divide-line">{d.areas.map(a => {
            const summary = d.byArea.find(r => r.id === a.id);
            const group = robot(a);
            return <div key={a.id} className="flex flex-wrap items-center justify-between gap-3 py-4 first:pt-0 last:pb-0">
              <div className="min-w-0 space-y-1.5 text-ui-label text-ink-3">
                <div className="flex flex-wrap items-center gap-2"><b className="text-ui-body text-ink">{a.name}</b>
                  <Badge tone={a.enabled ? "ok" : "muted"}>{a.enabled ? "已启用" : "停用"}</Badge>{a.weekly ? "周一 08:30" : "每天 08:30"}</div>
                <p>{a.provinces.join("、")} · {a.groupId ? group?.enabled ? group.name : "群已停用或移除" : "未绑定群"}</p>
                {a.enabled && group?.enabled && a.groupVersion !== group.enabledAt &&
                  <p className="font-medium text-hot">群机器人已变更，群消息暂停。请编辑片区，重新预览并启用。</p>}
                {a.lines.some(l => !d.lines.includes(l)) && <p className="text-hot">业务方向有变化，请编辑并重新选择。</p>}
                <p>负责人　{selected(a).map(p => p.name + (p.disabled ? "（停用）" : !p.linked ? "（未关联）" : "")).join("、") || "未指定"}{a.personal && " · 个人提醒"}</p>
                {summary && <p>近 30 天受理 {summary.sent} 期 · 有人打开 {summary.opened} 期 · {summary.readers} 人访问</p>}
              </div>
              <div className="flex gap-2"><Button size="sm" onClick={() => edit(a)}>编辑</Button>
                <Button size="sm" tone={a.enabled ? "secondary" : "danger"} onClick={() => setAction({ key: a.enabled ? "pause" : "delete", area: a })}>{a.enabled ? "暂停" : "删除"}</Button></div>
            </div>;
          })}</div>
        </Card>
        <Card title="推送效果 · 近 30 天">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="钉钉已受理" value={stats.sent} hint={stats.failed + " 失败 · " + stats.unknown + " 待核实"} />
            <Stat label="简报打开率" value={stats.sent ? Math.round(stats.opened * 100 / stats.sent) + "%" : "—"} hint={stats.readers + " 名成员打开"} />
            <Stat label="个人关注" value={stats.follows} hint={stats.saved + " 条打开后收藏"} />
            <Stat label="当前暂停订阅" value={stats.paused} hint="成员主动暂停" />
          </div>
          <p className="mt-3 text-ui-caption-lg text-ink-3">打开率按至少一人打开过的受理消息计算，不代表群成员已读率。跨区合并的私信会计入涉及的片区。</p>
          {!!d.recent.length && <div className="mt-4 divide-y divide-line">{d.recent.map((r,i) => <div key={i} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-ui-label">
            <span>{r.day} · {r.destination} · {r.slot === "urgent" ? "临期" : "简报"}</span>
            <span className="text-ink-3">{r.opens} 人打开　{r.problem || status[r.state]}</span>
          </div>)}</div>}
        </Card>
      </>}
    </div>
    <ReasonDialog open={!!action} busy={busy} danger={action?.key === "delete"} onClose={() => setAction(null)}
      title={(action?.key === "delete" ? "删除" : action?.key === "pause" ? "暂停" : activating ? "启用" : "保存为停用") + " · " + (action?.area.name || "")}
      description={activating ? "可能接收消息的群和成员为 " + preview?.recipients.join("、") + "。请核对群和负责人。更换推送范围不补发存量。" : "本次调整会写入审计记录。"}
      onSubmit={async reason => {
        if (!action) return false;
        const { area, key } = action;
        const ok = await run("POST", api, { action: key, reason, area, id: area.id, version: area.version, confirm: activating, groupVersion: preview?.groupVersion }, { success: "片区配置已更新" });
        if (ok) { setAction(null); edit(null); }
        return !!ok;
      }} />
  </AdminPage>;
}
