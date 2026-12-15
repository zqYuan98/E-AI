import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useLocation, useSearchParams } from "react-router";
import { Link } from "@aihot/web/lib/link";
import { MOTION, reducedMotion } from "@aihot/web/lib/motion";
import { useHiddenPaths } from "@aihot/web/lib/access";
import { PhoneBar } from "@aihot/web/components/shell/PhoneBar";
import { IconSearch, IconCheck } from "@aihot/web/components/icons";

export function ToolLinks() {
  const hidden = useHiddenPaths();
  const { pathname } = useLocation();
  const tools = Object.entries({ "/ai": "AI 动态", "/models": "模型榜", "/resets": "重置监控", "/free-tokens": "免费额度" }).filter(([path]) => !hidden.includes(path));
  if (tools.length === 1 && pathname === tools[0]![0]) return null;
  return (
    <nav aria-label="模型工具" className="flex flex-wrap gap-x-5 gap-y-1 text-ui-label font-medium text-ink-3">
      {tools
        .map(([path, name]) => (
          <Link
            key={path}
            to={path}
            viewTransition
            aria-current={pathname === path ? "page" : undefined}
            className="press inline-flex min-h-10 touch:min-h-11 items-center hover:text-accent aria-[current=page]:text-accent"
          >
            {name}
          </Link>
        ))}
    </nav>
  );
}

export function ToolPage({
  title,
  intro,
  action,
  children,
}: {
  title: string;
  intro: ReactNode;
  action?: ReactNode;
  children: ReactNode;
}) {
  const hidden = useHiddenPaths();
  return (
    <div className="mx-auto min-w-0 max-w-[var(--page-max-wide)] pb-16">
      <PhoneBar back={hidden.includes("/ai") ? { to: "/more", label: "我的" } : { to: "/ai", label: "AI 前沿" }} title={title} />
      <div className="mb-4 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 pt-2 sm:mb-5 sm:pt-3">
        <h1 data-page-title="" className="text-ui-heading-sm font-bold tracking-tight text-ink sm:text-ui-heading-lg">
          {title}
        </h1>
        {action}
        <p className="col-span-2 text-ui-label leading-relaxed text-ink-3">{intro}</p>
      </div>
      <ToolLinks />
      {children}
    </div>
  );
}

export const actionClass =
  "press inline-flex min-h-10 touch:min-h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-full border border-line bg-surface px-3 sm:px-4 text-ui-label font-medium text-ink-2 hover:border-accent hover:text-accent";
export function Search({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="flex h-10 min-w-0 grow touch:h-11 items-center gap-2 rounded-full border border-line bg-surface px-3.5 text-ink-3 transition-colors focus-within:border-accent sm:max-w-xs">
      <IconSearch size={16} />
      <input
        type="search"
        placeholder={label}
        aria-label={label}
        value={value}
        maxLength={60}
        onChange={(e) => onChange(e.target.value)}
        className="min-w-0 flex-1 bg-transparent text-ui-label text-ink outline-none"
      />
    </label>
  );
}
export function Toggle({ active, onChange, children }: { active: boolean; onChange: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      className={actionClass + " gap-2 aria-pressed:border-accent/40 aria-pressed:bg-accent-soft aria-pressed:text-accent"}
      onClick={onChange}
    >
      <span className="flex size-4 items-center justify-center rounded-full border border-current">
        {active && <IconCheck size={13} className="anim-swap-in" />}
      </span>
      {children}
    </button>
  );
}

export function useFilters() {
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState(params.get("q")?.slice(0, 60) ?? "");
  const q = (params.get("q") ?? "").slice(0, 60);
  useLayoutEffect(() => setSearch(q), [q]);
  // Typing filters the loaded list immediately. Only commit a settled query to the URL.
  useEffect(() => {
    if (search === q) return;
    const timer = setTimeout(() => change("q", search), 260);
    return () => clearTimeout(timer);
  }, [search, q, params]);
  const change = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (search) next.set("q", search);
    else next.delete("q");
    if (key === "view") {
      next.delete("board");
      next.delete("sort");
    }
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true, preventScrollReset: true });
  };
  return {
    params,
    change,
    search,
    setSearch,
    reset: () => {
      setSearch("");
      setParams({}, { replace: true, preventScrollReset: true });
    },
  };
}

export function Empty({ reset, children }: { reset?: () => void; children: ReactNode }) {
  return (
    <div role="status" className="anim-fade-in grid justify-items-center gap-4 px-5 py-12 text-center text-ui-body-sm text-ink-3">
      {children}
      {reset && (
        <button className={actionClass} onClick={reset}>
          清除筛选
        </button>
      )}
    </div>
  );
}

export function Count({ children }: { children: ReactNode }) {
  return (
    <span aria-live="polite" className="num inline-grid">
      <span className="anim-swap-in" key={String(children)}>
        {children}
      </span>
    </span>
  );
}

/** Animate only the changed surface. Retarget instead of queuing animations on fast input. */
export function useChange(value: string) {
  const ref = useRef<HTMLDivElement>(null);
  const previous = useRef(value);
  useLayoutEffect(() => {
    if (previous.current === value) return;
    previous.current = value;
    // Keep a long feed out of the compositor. Its changed heading carries the feedback.
    const el = ref.current?.firstElementChild;
    if (!el || reducedMotion() || !el.animate) return;
    const effect = el.animate(
      [
        { opacity: 0.75, transform: "translateY(3px)" },
        { opacity: 1, transform: "none" },
      ],
      { duration: MOTION.feedback, easing: MOTION.easeOut },
    );
    return () => effect.cancel();
  }, [value]);
  return ref;
}
