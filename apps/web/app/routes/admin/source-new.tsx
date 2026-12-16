import { SITE, SOURCE_DEFAULTS } from "@aihot/site";
import { ACCESS } from "../../lib/access";
import { adminGet } from "../../lib/admin.server";
import { useState } from "react";
import type { Route } from "./+types/source-new";
import type { AdminSourceCreated, AdminSourcePreview } from "@aihot/contracts/admin";
import { useAdminAction } from "../../features/admin/action";
import { bj } from "../../features/admin/format";
import { KIND_LABEL, MODE_LABEL, SELECTION_CLASS_LABEL, TIER_LABEL } from "../../features/admin/labels";
import { AdminPage, Button, Card, Empty, Field, Input, Select, Textarea } from "../../features/admin/ui";
import { Link, useNavigate } from "../../lib/link";

export const meta: Route.MetaFunction = () => [{ title: `新建信源 · ${SITE.name} 后台` }];

const TEMPLATES: Record<string, Record<string, unknown>> = {
  rss: { feedUrl: "https://example.com/feed.xml" },
  web_list: { url: "https://example.com/blog", baseUrl: "https://example.com", itemSelector: "article", linkSelector: "a", titleSelector: "h2", allowUrlPrefixes: ["https://example.com/blog/"] },
  json_list: { url: "https://example.com/api/posts", mode: "json_api", method: "GET", itemsPath: "data.items", titlePaths: ["title"], urlTemplate: "{raw:url}", summaryPaths: ["summary"] },
  x_search: { query: "from:handle -filter:replies", searchType: "Latest" },
  mp_account: { ghid: "gh_", nickname: "" },
  external: {},
};
const template = (kind: string) => JSON.stringify(TEMPLATES[kind] ?? {}, null, 2);

export async function loader({ request }: Route.LoaderArgs) {
  const id = new URL(request.url).searchParams.get("request");
  if (!ACCESS || !id || !/^\d+$/.test(id)) return null;
  const queue = await adminGet<{ requests: { id: number; address: string; name: string }[] }>(request, "/api/admin/briefings/market");
  return queue.requests.find(r => r.id === Number(id)) ?? null;
}

export default function NewSource({ loaderData: proposal }: Route.ComponentProps) {
  const kind = proposal && !/(?:rss|feed|\.xml)(?:[/?]|$)/i.test(proposal.address) ? "web_list" : "rss";
  const navigate = useNavigate();
  const { run, pending } = useAdminAction();
  const [form, setForm] = useState({ id: proposal ? "watch-" + proposal.id : "", name: proposal?.name ?? "", kind, tier: "T2", selection_class: "", participation_mode: "editorial", interval_minutes: 30, site_fulltext: SOURCE_DEFAULTS.siteFulltext, syndicate_fulltext: false, tags: "" });
  const [config, setConfig] = useState(() => !proposal ? template("rss") : JSON.stringify(kind === "rss" ? { feedUrl: proposal.address } :
    { ...TEMPLATES.web_list, url: proposal.address, baseUrl: new URL(proposal.address).origin, allowUrlPrefixes: [new URL(proposal.address).origin + "/"] }, null, 2));
  const [error, setError] = useState<string | null>(null);
  const [checked, setPreview] = useState<{ id: string; kind: string; config: string; result: AdminSourcePreview } | null>(null);
  const preview = checked && checked.id === form.id && checked.kind === form.kind && checked.config === config ? checked.result : null;
  const [duplicate, setDuplicate] = useState<{ id: string; name: string } | null>(null);
  // A type picked while the config holds edits: switching would replace them with the new type's template.
  const [kindAsked, setKindAsked] = useState<string | null>(null);

  const switchKind = (kind: string, keepConfig = false) => {
    setForm((f) => ({ ...f, kind }));
    if (!keepConfig) setConfig(template(kind));
    setPreview(null);
    setKindAsked(null);
  };
  const configUntouched = () => {
    try {
      return JSON.stringify(JSON.parse(config)) === JSON.stringify(TEMPLATES[form.kind] ?? {});
    } catch {
      return false;
    }
  };

  const parsed = () => {
    try {
      setError(null);
      return JSON.parse(config) as Record<string, unknown>;
    } catch (e) {
      setError(`配置不是合法 JSON：${(e as Error).message}`);
      return null;
    }
  };

  return (
    <AdminPage title="新建信源" subtitle="先判重、先预览：优先 RSS/JSON 等稳定协议；首抓成功且有真实条目才算接入完成。一手身份要有运营主体或官方交叉链接证据。">
      {proposal && <p className="mb-4 break-all text-ui-label-lg text-ink-2">申请地址 {proposal.address} · 请核对来源授权、选择器和标签，预览成功后再创建并<Link className="text-accent" to="/admin/briefings/market">返回关联申请</Link>。</p>}
      <div className="grid gap-5 xl:grid-cols-[1fr_420px]">
        <Card title="信源定义">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="ID" hint="小写字母、数字和连字符，创建后不可改">
              <Input value={form.id} onChange={(e) => setForm({ ...form, id: e.target.value.toLowerCase() })} placeholder="web-sgcc-hb-gsyw" />
            </Field>
            <Field label="名称">
              <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="国网湖北电力·公司要闻" />
            </Field>
            <Field label="类型">
              <Select value={form.kind} onChange={(e) => (configUntouched() ? switchKind(e.target.value) : setKindAsked(e.target.value))}>
                {Object.entries(KIND_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </Select>
            </Field>
            <Field label="采集间隔（分钟）">
              <Input type="number" min={1} max={1440} value={form.interval_minutes} onChange={(e) => setForm({ ...form, interval_minutes: Number(e.target.value) })} />
            </Field>
            <Field label="参与方式">
              <Select value={form.participation_mode} onChange={(e) => setForm({ ...form, participation_mode: e.target.value })}>
                {Object.entries(MODE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </Select>
            </Field>
            <Field label="等级" hint="仅 T1 为一手信源">
              <Select value={form.tier} onChange={(e) => setForm({ ...form, tier: e.target.value })}>
                {Object.entries(TIER_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </Select>
            </Field>
            <Field label="类别" hint="抬高精选门槛，一手身份不变">
              <Select value={form.selection_class} onChange={(e) => setForm({ ...form, selection_class: e.target.value })}>
                <option value="">无（按等级）</option>
                {Object.entries(SELECTION_CLASS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </Select>
            </Field>
            <Field label="标签（逗号分隔）">
              <Input value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} />
            </Field>
            <div className="flex flex-col justify-end gap-2 text-ui-label text-ink-2">
              {([
                ["site_fulltext", "站内可展示全文"],
                ["syndicate_fulltext", "对外接口可带全文"],
              ] as const).map(([k, label]) => (
                <label key={k} className="inline-flex items-center gap-2">
                  <input type="checkbox" className="size-4 accent-[var(--accent)]" checked={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.checked })} />
                  {label}
                </label>
              ))}
            </div>
          </div>
          {kindAsked && (
            <div className="mt-4 flex flex-wrap items-center gap-2 rounded-card bg-amber/10 px-4 py-2.5 text-ui-label text-ink-2 ring-1 ring-amber/25">
              <span className="mr-auto">采集配置改过了。换成「{KIND_LABEL[kindAsked] ?? kindAsked}」时，要用它的模板替换配置吗？替换后改过的内容不保留。</span>
              <Button size="sm" tone="danger" onClick={() => switchKind(kindAsked)}>换成模板</Button>
              <Button size="sm" onClick={() => switchKind(kindAsked, true)}>只改类型</Button>
              <Button size="sm" tone="ghost" onClick={() => setKindAsked(null)}>取消</Button>
            </div>
          )}
          <div className="mt-4">
            <Field label="采集配置（JSON）">
              <Textarea className="font-mono !text-ui-caption" rows={10} value={config} onChange={(e) => setConfig(e.target.value)} spellCheck={false} />
            </Field>
            {error && <div className="mt-1 text-ui-caption-lg text-hot">{error}</div>}
          </div>
          {duplicate && (
            <div className="mt-4 rounded-card bg-amber/10 px-4 py-3 text-ui-label text-ink-2 ring-1 ring-amber/25">
              这个地址已经在监控：<Link className="font-medium text-accent" to={`/admin/sources/${encodeURIComponent(duplicate.id)}`}>{duplicate.name}</Link>（{duplicate.id}）。没有新建。
            </div>
          )}
          <div className="mt-5 flex justify-end gap-2">
            <Button
              busy={pending === "preview"}
              onClick={async () => {
                const c = parsed();
                if (!c) return;
                setPreview(null);
                const r = await run<AdminSourcePreview>("POST", "/api/admin/sources/preview", { id: form.id || "draft", kind: form.kind, config: c }, { label: "preview", revalidate: false });
                if (r) setPreview({ id: form.id, kind: form.kind, config, result: r });
              }}
            >
              预览抓取
            </Button>
            <Button
              tone="primary"
              busy={pending === "create"}
              disabled={!form.id || !form.name || (!!proposal && !preview?.count)}
              onClick={async () => {
                const c = parsed();
                if (!c) return;
                const r = await run<AdminSourceCreated>(
                  "POST",
                  "/api/admin/sources",
                  { ...form, selection_class: form.selection_class || null, tags: form.tags.split(/[,，]/).map((t) => t.trim()).filter(Boolean), config: c },
                  { label: "create", revalidate: false },
                );
                if (!r) return;
                if (r.created) navigate(proposal ? "/admin/briefings/market?request=" + proposal.id + "&source=" + encodeURIComponent(r.source.id) : `/admin/sources/${encodeURIComponent(r.source.id)}`);
                else setDuplicate(r.duplicate);
              }}
            >
              创建
            </Button>
          </div>
        </Card>
        <Card title={preview ? `预览：${preview.count} 条（${preview.ms}ms）` : "预览"}>
          {!preview ? (
            <Empty>填好配置后点“预览抓取”，这里显示将会采集到的条目（不入库）。</Empty>
          ) : preview.items.length ? (
            <ul className="space-y-3">
              {preview.items.map((i) => (
                <li key={i.url} className="text-ui-label">
                  <a href={i.url} target="_blank" rel="noreferrer" className="font-medium text-ink hover:text-accent">{i.title}</a>
                  <div className="text-ui-caption text-ink-4">{i.publishedAt ? bj(i.publishedAt, true) : "无发布时间"}</div>
                  {i.excerpt && <div className="mt-0.5 line-clamp-2 text-ui-caption-lg text-ink-3">{i.excerpt}</div>}
                </li>
              ))}
            </ul>
          ) : (
            <Empty>没有抓到条目。</Empty>
          )}
        </Card>
      </div>
    </AdminPage>
  );
}
