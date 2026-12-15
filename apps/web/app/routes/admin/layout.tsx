import { notifyAccessChange } from "../../lib/access-browser";
import { ACCESS } from "../../lib/access";
import { useState } from "react";
import { webModules } from "../../site-modules";
import type { AdminNavEntry } from "../../modules";
import { Suspense } from "react";
import { ADMIN, SITE } from "@aihot/site";
import { Await, data, Outlet, useLocation, useNavigation, type ShouldRevalidateFunction } from "react-router";
import { Link } from "../../lib/link";
import type { Route } from "./+types/layout";
import { RingMark } from "@aihot/site/brand/Logo.tsx";
import { NavigationProgress } from "../../components/shell/Chrome";
import type { AdminMe, AdminNavCounts } from "@aihot/contracts/admin";
import { Toaster } from "../../features/admin/toast";
import { adminGet } from "../../lib/admin.server";
import { NavLink } from "../../lib/link";



export async function loader({ request }: Route.LoaderArgs) {
  // A site without admin pages (null ADMIN settings) has no admin API behind them either.
  if (!ADMIN) throw data({ message: "not_found" }, { status: 404 });
  const counts = adminGet<AdminNavCounts>(request, "/api/admin/nav-counts").catch((): AdminNavCounts => ({}));
  const me = await adminGet<AdminMe>(request, "/api/admin/me");
  // Reset the badge boundaries so a navigation transition never keeps the old page waiting on them.
  return { me, counts, countsKey: crypto.randomUUID() };
}

// Verify identity and update badges on every navigation/command; badges do not hold up the page.
export const shouldRevalidate: ShouldRevalidateFunction = () => true;

export const meta: Route.MetaFunction = () => [{ title: `${SITE.name} 后台` }, { name: "robots", content: "noindex, nofollow" }];

export const headers: Route.HeadersFunction = () => ({ "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow", "X-Accel-Buffering": "no" });

/** The modules' admin groups; groups of the same name from several modules are one group, in module order. */
function moduleGroups(): Array<{ group: string; items: AdminNavEntry[] }> {
  const out: Array<{ group: string; items: AdminNavEntry[] }> = [];
  for (const g of webModules().flatMap((m) => m.admin?.groups ?? [])) {
    const same = out.find((o) => o.group === g.group);
    if (same) same.items.push(...g.items);
    else out.push({ group: g.group, items: [...g.items] });
  }
  return out;
}

/** The admin navigation: the modules' own groups first, their content entries after 信源. */
const nav = (): Array<{ group: string; items: AdminNavEntry[] }> => [
  { group: "概览", items: [{ to: "/admin", label: "运行总览" }] },
  ...moduleGroups(),
  {
    group: "内容",
    items: [
      { to: "/admin/content", label: "内容诊断" },
      { to: "/admin/sources", label: "信源", count: "sources", tone: "bad" },
      ...webModules().flatMap((m) => m.admin?.content ?? []),
      { to: "/admin/feedback", label: "反馈", count: "feedback", tone: "accent" },
    ],
  },
  {
    group: "系统",
    items: [
      { to: "/admin/runs", label: "运行", count: "runs", tone: "bad" },
      { to: "/admin/models", label: "采编模型与评测" },
      { to: "/admin/selectbench", label: "精选评测" },
      { to: "/admin/settings", label: "设置" },
      { to: "/admin/audit", label: "审计记录" },
    ],
  },
];

type Counts = Pick<Route.ComponentProps["loaderData"], "counts" | "countsKey">;

function NavCount({ counts, countsKey, name, className }: Counts & { name: keyof AdminNavCounts | undefined; className: string }) {
  if (!name) return null;
  return (
    <Suspense key={countsKey} fallback={null}>
      <Await resolve={counts} errorElement={null}>
        {(resolved: AdminNavCounts) => resolved[name] ? <span className={className}>{resolved[name]}</span> : null}
      </Await>
    </Suspense>
  );
}

function NavItem({ to, label, count, counts, countsKey, tone }: AdminNavEntry & Counts) {
  return (
    <NavLink
      to={to} end={to === "/admin"}
      className={({ isActive }) =>
        `flex items-center justify-between rounded-control px-3 py-[7px] text-ui-label-lg transition-colors ${isActive ? "bg-surface font-medium text-ink shadow-sm ring-1 ring-line" : "text-ink-3 hover:text-ink"}`
      }
    >
      <span>{label}</span>
      <NavCount counts={counts} countsKey={countsKey} name={count} className={`num min-w-5 rounded-full px-1.5 text-center text-ui-caption-sm font-semibold leading-5 ${tone === "bad" ? "bg-hot text-white" : "bg-accent-soft text-accent"}`} />
    </NavLink>
  );
}

export default function AdminLayout({ loaderData }: Route.ComponentProps) {
  const { me, counts, countsKey } = loaderData;
  const navigation = useNavigation();
  const location = useLocation();
  const groups = nav();
  const flat = groups.flatMap((g) => g.items);
  return (
    <div className="flex min-h-dvh bg-bg">
      <NavigationProgress active={navigation.state === "loading"} />
      <aside className="sticky top-0 hidden h-dvh w-[216px] shrink-0 flex-col border-r border-line bg-bg-sunk/50 px-3 py-4 lg:flex">
        <a href="/" className="mb-5 flex items-center gap-2 px-2">
          <RingMark className="size-6 text-accent" />
          <span className="text-ui-body font-semibold tracking-tight text-ink">{`${SITE.name} 后台`}</span>
        </a>
        <nav className="scrollbar-thin flex-1 space-y-4 overflow-y-auto">
          {groups.map((g) => (
            <div key={g.group}>
              <div className="mb-1 px-3 text-ui-caption-md font-medium tracking-wide text-ink-4">{g.group}</div>
              <div className="space-y-0.5">
                {g.items.map((i) => (
                  <NavItem key={i.to} {...i} counts={counts} countsKey={countsKey} />
                ))}
              </div>
            </div>
          ))}
        </nav>
        <div className="mt-3 border-t border-line px-2 pt-3 text-ui-caption-lg text-ink-3">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate">{me.name}</span>
            {me.dev && <span className="rounded-mark bg-amber/15 px-1.5 text-ui-caption-sm font-medium text-amber">开发</span>}
          </div>
          {/* Leaving the admin's sign-in for the reading one: a new document checks the reading identity alone. */}
          <Link to="/" reloadDocument className="mt-1.5 block text-ink-4 hover:text-ink-2">返回阅读站</Link>
          <AdminLogout csrf={me.csrf} />
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="sticky top-0 z-40 border-b border-line bg-bg/85 backdrop-blur lg:hidden">
          <div className="flex items-center gap-2 px-4 pt-3">
            <RingMark className="size-5 text-accent" />
            <span className="text-ui-body-sm font-semibold text-ink">{`${SITE.name} 后台`}</span>
            {me.dev && <span className="rounded-mark bg-amber/15 px-1.5 text-ui-caption-sm font-medium text-amber">开发</span>}
            <div className="ml-auto flex items-baseline gap-3 text-ui-caption-lg"><Link to="/" reloadDocument className="text-ink-4 hover:text-ink-2">返回阅读站</Link><AdminLogout csrf={me.csrf} /></div>
          </div>
          <nav className="scrollbar-none flex gap-1 overflow-x-auto px-3 py-2">
            {flat.map((i) => {
              const active = location.pathname === i.to || (i.to !== "/admin" && location.pathname.startsWith(`${i.to}/`));
              return (
                <NavLink end={i.to === "/admin"} key={i.to} to={i.to} className={`shrink-0 whitespace-nowrap rounded-full px-3 py-1 text-ui-label ${active ? "bg-ink text-bg" : "text-ink-3"}`}>
                  {i.label}
                  <NavCount counts={counts} countsKey={countsKey} name={i.count} className="num ml-1 text-ui-caption-sm opacity-70" />
                </NavLink>
              );
            })}
          </nav>
        </div>
        <main className="min-w-0 flex-1">
          <Outlet />
        </main>
      </div>
      <Toaster />
    </div>
  );
}

function AdminLogout({ csrf }: { csrf: string }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function logout() {
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin", headers: { "x-csrf-token": csrf } });
      if (!response.ok && response.status !== 401) throw new Error("logout failed");
      if (ACCESS) notifyAccessChange();
      window.location.replace("/admin/login");
    } catch { setError("退出失败，请重试。"); setBusy(false); }
  }
  return <div className="mt-1.5"><button type="button" disabled={busy} onClick={logout} className="text-ink-4 hover:text-ink-2">{busy ? "正在退出…" : "退出登录"}</button>{error && <p role="alert" className="text-hot">{error}</p>}</div>;
}
