import { useState } from "react";
import { useSearchParams, useLoaderData, type LoaderFunctionArgs } from "react-router";
import { adminGet } from "@aihot/web/lib/admin.server";
import { useAdminAction } from "@aihot/web/features/admin/action";
import { AdminPage, Button, ButtonLink, Card, ReasonDialog, Select } from "@aihot/web/features/admin/ui";
import { bj } from "@aihot/web/features/admin/format";
import { Link } from "@aihot/web/lib/link";
import { stages, type MarketAdmin } from "../market";

const path = "/api/admin/briefings/market";
export function loader({ request }: LoaderFunctionArgs) { return adminGet<MarketAdmin>(request, path); }
export const meta = () => [{ title: "营销监控与跟进" }, { name: "robots", content: "noindex, nofollow" }];
type Decision = { title: string; detail: string; action: "approve" | "reject" | "release"; id?: number; source?: string; target?: string; revision?: number };

export default function MarketAdminPage() {
  const data = useLoaderData<typeof loader>();
  const { run, busy } = useAdminAction();
  const [decision, ask] = useState<Decision | null>(null);
  const [params] = useSearchParams();
  const [chosen, choose] = useState<Record<number,string>>(() => ({ [Number(params.get("request"))]: params.get("source") ?? "" }));
  const [q, search] = useState("");
  const rows = data.deals.filter(d => [d.title,d.current?.name,stages[d.current!.stage]].join(" ").includes(q.trim()));
  return <AdminPage title="营销监控与跟进" subtitle="核对新增来源，查看各负责人名下的项目和投标结果。"
    actions={<ButtonLink to="/admin/briefings">片区与订阅</ButtonLink>}>
    <div className="space-y-5">
      <Card title={"待审核来源 · " + data.requests.length}>
        {!data.requests.length && <p className="text-ui-label-lg text-ink-3">成员在钉钉订阅中申请的新来源会显示在这里。</p>}
        {data.requests.map(r => {
          const source = data.sources.find(s => s.id === chosen[r.id]);
          return <section key={r.id} className="space-y-2 border-b border-line py-4 first:pt-0 last:border-0">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="break-words font-semibold">{r.name}</h3>
              <span className="text-ui-label text-ink-3">{r.author} · {bj(r.created, true)}</span>
            </div>
            <p className="select-all break-all text-ui-label-lg text-ink-2">{r.address}</p>
            <div className="flex flex-wrap items-center gap-3">
              <div className="w-full max-w-sm"><Select aria-label={"关联信源 " + r.name} value={source?.id ?? ""}
                onChange={e => choose({ ...chosen, [r.id]: e.target.value })}>
                <option value="">选择已启用信源</option>
                {data.sources.map(s => <option key={s.id} value={s.id}>{s.name} · {s.id}</option>)}
              </Select></div>
              <Button size="sm" disabled={!source || busy} onClick={() => source && ask({ action: "approve", id: r.id, source: source.id,
                title: "关联并通过申请", detail: "将“" + r.name + "”关联至“" + source.name + "”。申请人可自行订阅。处理说明对申请人可见。" })}>关联并通过</Button>
              <Link className="text-ui-label font-medium text-accent" to={"/admin/sources/new?request=" + r.id}>新建并试抓</Link>
              <Button size="sm" disabled={busy} onClick={() => ask({ action: "reject", id: r.id, title: "退回申请", detail: "请说明“" + r.name + "”需要补充什么，申请人可以看到这段说明。" })}>退回</Button>
            </div>
          </section>;
        })}
      </Card>
      <Card title={"团队商机 · " + data.deals.length}>
        <input className="mb-3 block h-10 w-full rounded-control border border-line bg-bg px-3 text-ui-body-sm" aria-label="查找团队商机"
          placeholder="项目、负责人或阶段" value={q} onChange={e => search(e.target.value)} />
        {!rows.length && <p className="text-ui-label-lg text-ink-3">{q ? "没有匹配项目。" : "成员认领后可在这里查看进度。"}</p>}
        {rows.map(d => {
          const item = d.current!;
          return <section key={d.target} className="space-y-2 border-t border-line py-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-ui-label">
              <span className="text-accent">{item.name}{d.disabled && "（账号已停用）"} · {stages[item.stage]}</span>
              <time className="text-ink-3">{bj(item.at,true)}</time>
            </div>
            <h3 className="break-words font-semibold">{d.href ? <Link to={d.href}>{d.title} ↗</Link> : d.title}</h3>
            <details className="text-ui-label-lg text-ink-2">
              <summary className="cursor-pointer py-1">跟进记录 · {d.history.length}</summary>
              {d.history.map(r => <p key={r.revision} className="break-words py-1">{bj(r.at,true)} · {r.name} {stages[r.stage]}　{r.note}</p>)}
              {!["won","lost"].includes(item.stage) && <Button size="sm" tone="danger" disabled={busy}
                onClick={() => ask({ action: "release", target: d.target, revision: item.revision, title: "释放商机",
                  detail: "确认解除 " + item.name + " 对“" + d.title + "”的认领？其他成员可重新认领，跟进记录会保留。" })}>释放商机</Button>}
            </details>
          </section>;
        })}
      </Card>
    </div>
    <ReasonDialog open={!!decision} busy={busy} danger={decision?.action !== "approve"} title={decision?.title ?? ""}
      description={decision?.detail} onClose={() => ask(null)} onSubmit={async reason => {
        if (!decision) return false;
        const { title, detail, ...action } = decision;
        const result = await run("POST", path, { ...action, reason }, { success: "已更新" });
        if (result) ask(null);
        return !!result;
      }} />
  </AdminPage>;
}
