import { useLoaderData, useRevalidator, type LoaderFunctionArgs } from "react-router";
import type { AdminOverview } from "@aihot/contracts/admin";
import { SITE } from "@aihot/site";
import { adminGet } from "../../lib/admin.server";
import { Link } from "../../lib/link";
import { AdminPage, Badge, Button, Card, Stat } from "../../features/admin/ui";
import { monthDayTime } from "../../lib/format";

export const meta = () => [{ title: "运行总览 · " + SITE.name }];
export function loader({ request }: LoaderFunctionArgs) {
  return adminGet<AdminOverview>(request, "/api/admin/overview");
}

export default function AdminIndex() {
  const { counts, collecting, paused, checks } = useLoaderData<typeof loader>();
  const { state, revalidate } = useRevalidator();
  const order = { bad: 0, warn: 1, muted: 2, ok: 3 };
  const cards = [
    ["失败信源", counts.sources, "/admin/sources?health=failing", "检查连接和采集规则"],
    ["暂停信源", paused, "/admin/sources?health=paused", "不计入采集异常"],
    ["待核对", counts.runs, "/admin/runs", "付费请求与消息投递"],
    ["新反馈", counts.feedback, "/admin/feedback", "查看成员反馈"],
  ] as const;
  return (
    <AdminPage
      title="运行总览"
      subtitle="先处理需要核对的事项，再检查各栏目是否正常更新。"
      actions={
        <Button disabled={state !== "idle"} onClick={() => void revalidate()}>
          {state === "idle" ? "刷新状态" : "刷新中…"}
        </Button>
      }
    >
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {cards.map(([label, value, to, hint]) => (
          <Link to={to} key={to} className="press rounded-panel hover:ring-1 hover:ring-accent">
            <Stat
              label={label}
              value={value}
              hint={hint}
              tone={value && (label === "失败信源" || label === "待核对") ? "bad" : undefined}
            />
          </Link>
        ))}
      </div>
      {!collecting && (
        <p role="status" className="mt-5 rounded-control bg-amber/10 p-4 text-ui-label text-ink-2">
          采集已暂停。AI 前沿和模型工具超过 24 小时未核验时会暂时隐藏。{" "}
          <Link to="/admin/settings" className="text-accent">
            查看开关 →
          </Link>
        </p>
      )}
      {checks.length > 0 && (
        <Card title="栏目同步" className="mt-5" pad={false} right="北京时间">
          <ul className="divide-y divide-line">
            {[...checks]
              .sort((a, b) => order[a.state] - order[b.state])
              .map((row) => (
                <li
                  key={row.label}
                  className="grid items-center gap-2 px-4 py-3 text-ui-label text-ink-3 xl:grid-cols-[1fr_1.4fr_2.4fr]"
                >
                  <span className="font-medium text-ink">
                    {row.link ? (
                      <Link className="text-accent hover:underline" to={row.link}>
                        {row.label} ↗
                      </Link>
                    ) : (
                      row.label
                    )}
                  </span>
                  <div>
                    <Badge tone={row.state}>{row.note}</Badge>
                  </div>
                  <div className="num flex flex-wrap gap-x-4 gap-y-1 text-ui-caption-lg">
                    {row.checked && <span>核验 {monthDayTime(row.checked)}</span>}
                    {row.updated && <span>写入 {monthDayTime(row.updated)}</span>}
                    {row.next && <span>下次 {monthDayTime(row.next)}</span>}
                  </div>
                </li>
              ))}
          </ul>
        </Card>
      )}
      <p className="mt-5 text-ui-label text-ink-3">刷新只读取运行记录。核对付费请求前，请先向服务商确认是否扣费。</p>
    </AdminPage>
  );
}
