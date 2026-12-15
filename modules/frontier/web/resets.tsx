import { useLoaderData, useSearchParams } from "react-router";
import { loadOr404 } from "@aihot/web/lib/api.server";
import { PRIVATE_HEADERS } from "@aihot/web/lib/access";
import { pageMeta } from "@aihot/web/lib/seo";
import { PillTabs } from "@aihot/web/components/ui/Tabs";
import { monthDayTime } from "@aihot/web/lib/format";
import type { Calendar } from "../catalog.ts";
import { Empty, ToolPage, useChange } from "./shared";

export const handle = { home: "frontier", name: "重置监控" };
export const headers = () => PRIVATE_HEADERS;
export function meta() {
  return pageMeta({ locale: "zh", title: "重置监控", path: "/resets", noindex: true });
}
export function loader({ request }: { request: Request }) {
  return loadOr404<Calendar>("/api/site/frontier/calendar", { request, signal: request.signal });
}

type Event = Calendar[number]["events"][number];
function stamp(e: Event) {
  return e.occurredOn || e.confirmedAt || e.schedule?.from || e.updatedAt;
}
function when(e: Event) {
  if (e.schedule?.label && e.status === "announced") return e.schedule.label;
  if (e.occurredOn) return e.occurredOn.replace(/-/g, ".");
  if (!e.confirmedAt) return monthDayTime(e.updatedAt) + " 更新";
  return monthDayTime(e.confirmedAt) + " 确认";
}

export default function Resets() {
  const products = useLoaderData<typeof loader>();
  const [params, set] = useSearchParams();
  const current = products.find((p) => p.key === params.get("product")) ?? products[0]!;
  const events = [...current.events].sort((a, b) => Date.parse(stamp(b)) - Date.parse(stamp(a)));
  const last = events.find((e) => e.status === "confirmed");
  const plans = events.filter(
    (e) =>
      e.status === "announced" &&
      (!e.schedule?.through || Date.parse(e.schedule.through) >= Date.parse(current.last ?? current.history ?? e.updatedAt)),
  );
  const ref = useChange(current.key);
  return (
    <ToolPage title="重置监控" intro="北京时间 · 公开消息仅说明适用范围，实际到账请查看个人账户。">
      <PillTabs
        size="sm"
        label="产品"
        items={products.map((p) => ({ key: p.key, label: p.name }))}
        active={current.key}
        onSelect={(k) => set({ product: k }, { replace: true, preventScrollReset: true })}
        layoutId="reset-product"
      />
      <div ref={ref} className="mt-5">
        <div className="grid gap-4 rounded-panel border border-line bg-surface p-5 sm:grid-cols-2 sm:p-6">
          <div>
            <p className="text-ui-label text-ink-3">上次确认</p>
            <h2 className="my-2 text-ui-heading-lg font-semibold text-ink">
              {last ? when(last) : current.last ? "近期无重置记录" : "暂时无法核实"}
            </h2>
            <p className="text-ui-body-sm text-ink-2">{last?.presentation?.audienceZh || last?.scope || last?.title}</p>
          </div>
          <div>
            <p className="text-ui-label text-ink-3">待生效预告</p>
            {plans.length ? (
              plans.map((e) => (
                <div className="mt-2" key={e.id}>
                  <b className="text-accent">{when(e)}</b>
                  <p className="text-ui-body-sm">{e.title}</p>
                </div>
              ))
            ) : (
              <p className="mt-2 font-medium text-ink">{current.last ? "暂无新预告" : "正在等待下一次检查"}</p>
            )}
            <p className="mt-4 text-ui-caption-lg text-ink-3">
              {current.last ? monthDayTime(current.last) + " 已检查" : "近期消息暂未同步"}
              {!current.history && " · 历史记录暂不可用"}
            </p>
          </div>
        </div>
        <h2 className="mb-2 mt-7 text-ui-heading-sm font-semibold">{current.name} 重置记录</h2>
        {!events.length && <Empty>有可核实的消息后会自动更新。</Empty>}
        <ol className="divide-y divide-line-soft">
          {events.map((e) => (
            <li key={e.id} className="grid gap-2 py-4 sm:grid-cols-[180px_minmax(0,1fr)]">
              <div className="text-ui-label text-ink-3">{when(e)}</div>
              <div>
                <span className="mr-2 inline-flex rounded-full bg-accent-soft px-2 py-0.5 text-ui-caption font-medium text-accent">
                  {e.status === "confirmed" ? "已确认" : e.status === "announced" ? "预告" : "更新"}
                </span>
                <strong className="text-ui-body-sm text-ink">{e.title}</strong>
                {(e.presentation?.audienceZh || e.scope) && (
                  <p className="mt-1 text-ui-label leading-relaxed text-ink-3">{e.presentation?.audienceZh || e.scope}</p>
                )}
              </div>
            </li>
          ))}
        </ol>
      </div>
    </ToolPage>
  );
}
