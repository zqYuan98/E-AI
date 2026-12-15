import { useState, type FormEvent } from "react";
import { useLoaderData, type LoaderFunctionArgs } from "react-router";
import { loadOr404 } from "@aihot/web/lib/api.server";
import { PRIVATE_HEADERS, usePrincipal } from "@aihot/web/lib/access";
import { buttonClass } from "@aihot/web/components/ui/Controls";
import { PhoneBar } from "@aihot/web/components/shell/PhoneBar";
import { requireAccess } from "@aihot/web/lib/access.server";
import { pageMeta } from "@aihot/web/lib/seo";
import { roles } from "../types";

export const headers = () => PRIVATE_HEADERS;
export const handle = { home: "me", name: "工作台" };
export function meta() {
  return pageMeta({ locale: "zh", title: "工作台", path: "/workspace", noindex: true });
}
const fields = { personnel: "人员证书", performance: "项目业绩", other: "其他条件" };
type Profile = Record<keyof typeof fields, string[]> & { version: string };
interface Desk {
  role: "business" | "editor";
  owner: string;
  tools: { opportunities?: Profile; policy?: null; research?: null };
}

export async function loader({ request }: LoaderFunctionArgs) {
  const user = await requireAccess(request);
  if (!user?.role || user.role === "reader") return null;
  try {
    const data = await loadOr404<Desk>("/api/access/desk", { request, signal: request.signal });
    return data.owner === user.id ? data : null;
  } catch (e) {
    // A role can be withdrawn between the session check and the private request.
    if (e && typeof e === "object" && "init" in e && (e.init as ResponseInit | undefined)?.status === 403) return null;
    throw e;
  }
}
const input = "mt-1 block w-full rounded-control border border-line-strong bg-surface p-2 text-ui-body text-ink focus:border-accent";
function Task({ tool, title, children }: { tool: keyof Desk["tools"]; title: string; children: React.ReactNode }) {
  const { owner, tools } = useLoaderData<typeof loader>()!;
  const [version, setVersion] = useState(tools.opportunities?.version);
  const principal = usePrincipal();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    if (!principal || owner !== principal.id || busy) return;
    const values = Object.fromEntries(new FormData(form)) as Record<string, string>;
    const body =
      tool === "research"
        ? { report: values }
        : tool === "policy"
          ? values
          : {
              ...Object.fromEntries(Object.keys(fields).map((k) => [k, values[k]!.split(/\r?\n/)])),
              version,
              reason: values.reason,
            };
    setError("");
    setDone("");
    setBusy(true);
    try {
      const res = await fetch("/api/access/desk", {
        method: "POST",
        headers: { "content-type": "application/json", "x-csrf-token": principal.csrf },
        body: JSON.stringify({ ...body, tool, owner }),
      });
      const r = await res.json();
      if (!res.ok) return setError([400, 409, 429].includes(res.status) ? r.detail : "当前账号无法保存，请检查登录和工作台权限。");
      if (r.errors?.length) return setError("请核对研报标题和原文链接。");
      if (tool === "opportunities") setVersion(r.version);
      else form.reset();
      setDone(
        tool === "policy"
          ? "已排队 " + r.queued + " 条，跳过 " + r.skipped + " 条。"
          : tool === "research"
            ? "研报已发布。"
            : "条件已保存，下轮匹配时生效。",
      );
    } catch {
      setError("暂时无法确认保存结果，请检查网络。");
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} className="card my-5 space-y-4 p-5 text-ui-label text-ink-2" onChange={() => setDone("")}>
      <h2 className="text-ui-body-lg font-semibold text-ink">{title}</h2>
      <fieldset className="min-w-0 space-y-4" disabled={busy}>
        {children}
      </fieldset>
      <div className="flex flex-wrap items-center gap-3">
        <button disabled={busy} className={buttonClass("primary")}>
          {busy ? "正在提交…" : tool === "policy" ? "提交链接" : tool === "research" ? "发布研报" : "保存条件"}
        </button>
        {error && (
          <p role="alert" className="text-hot">
            {error}
          </p>
        )}
        {done && (
          <p role="status" className="anim-swap-in text-accent">
            {done}
          </p>
        )}
      </div>
    </form>
  );
}

export default function Workspace() {
  const data = useLoaderData<typeof loader>();
  if (!data)
    return (
      <div className="mx-auto max-w-[var(--page-max-reading)]">
        <PhoneBar title="工作台" back={{ to: "/more", label: "我的" }} />
        <h1 className="text-ui-heading-sm font-semibold">成员工作台</h1>
        <p className="mt-4 text-ink-3">管理员可在后台的“成员管理”中为成员开通商务维护或资料编辑。</p>
      </div>
    );
  const { tools, role, owner } = data;
  const label = roles[role] + "工作台";
  return (
    <div key={owner} className="mx-auto max-w-[var(--page-max-reading)] pb-12">
      <PhoneBar title={label} back={{ to: "/more", label: "我的" }} />
      <h1 data-page-title="" className="text-ui-heading-lg font-bold text-ink">
        {label}
      </h1>
      {tools.opportunities && (
        <Task tool="opportunities" title="投标条件">
          <p>每行写一条，如“公司简称：一级建造师 3 人”。资质证书从宜搭同步，无需重复填写。</p>
          {(Object.keys(fields) as (keyof typeof fields)[]).map((k) => (
            <label className="block" key={k}>
              {fields[k]}
              <textarea rows={4} name={k} defaultValue={tools.opportunities![k].join("\n")} className={input} />
            </label>
          ))}
          <label className="block">
            修改原因
            <input required name="reason" className={input} maxLength={300} />
          </label>
        </Task>
      )}
      {"research" in tools && (
        <Task tool="research" title="添加研报">
          <label className="block">
            研报标题
            <input className={input} required name="title" minLength={2} maxLength={300} />
          </label>
          <label className="block">
            原文链接
            <input className={input} name="url" type="url" required />
          </label>
          <label className="block">
            发布机构
            <input className={input} name="institution" maxLength={100} />
          </label>
          <label className="block">
            摘要
            <textarea className={input} rows={4} name="summary" maxLength={800} />
          </label>
          <p>发布后全体成员可见。已收录的链接会保留原有资料。</p>
        </Task>
      )}
      {"policy" in tools && (
        <Task tool="policy" title="导入政策文件">
          <label className="block">
            政策原文链接，每行一个，每小时最多 20 条<textarea rows={4} required name="urls" className={input} />
          </label>
          <p>系统会自动跳过已收录和近期提交的链接。提交后可以离开。</p>
        </Task>
      )}
    </div>
  );
}
