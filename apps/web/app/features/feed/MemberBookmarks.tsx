import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { AccessPrincipal } from "@aihot/contracts/access";
import { useT } from "../../lib/i18n";
import { Presence } from "../../components/ui/Presence";
import { IconBookmark } from "../../components/icons";

interface Bookmarks {
  keys: Set<string> | null;
  pending: Set<string>;
  toggle: (key: string) => Promise<boolean>;
}
const Context = createContext<Bookmarks | null>(null);

/** Only IDs live in memory, scoped to this principal. An older read must not overwrite a later click. */
export function MemberBookmarks({ principal, children }: { principal: AccessPrincipal; children: ReactNode }) {
  const t = useT();
  const [keys, setKeys] = useState<Set<string> | null>(null);
  const [pending, setPending] = useState(new Set<string>());
  const changing = useRef(new Set<string>());
  const generation = useRef(0);
  const [notice, setNotice] = useState("");

  async function refresh(interactive = false) {
    if (changing.current.size) return;
    const before = ++generation.current;
    try {
      const res = await fetch("/api/access/bookmarks?keys=1", { cache: "no-store" });
      if (!res.ok) throw new Error();
      const data = await res.json();
      if (before !== generation.current) return;
      if (data.owner !== principal.id || !Array.isArray(data.keys)) throw new Error();
      const loaded = new Set<string>(data.keys);
      setKeys(loaded);
      return loaded;
    } catch {
      if (interactive && before === generation.current) setNotice(t("收藏暂时不可用，点书签可重试", "Saved is unavailable. Tap a bookmark to retry."));
    }
  }
  useEffect(() => {
    void refresh();
    const focus = () => { void refresh(); };
    window.addEventListener("focus", focus);
    return () => { generation.current++; window.removeEventListener("focus", focus); };
  }, [principal.id]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 2400);
    return () => clearTimeout(timer);
  }, [notice]);

  async function toggle(key: string) {
    if (changing.current.has(key)) return false;
    // A click while the initial read is still in flight should work on the first attempt.
    const current = keys ?? await refresh(true);
    if (!current || changing.current.has(key)) return false;
    const saved = !current.has(key);
    changing.current.add(key);
    generation.current++;
    setPending(new Set(changing.current));
    try {
      const res = await fetch("/api/access/bookmarks", {
        method: "POST", headers: { "content-type": "application/json", "x-csrf-token": principal.csrf },
        body: JSON.stringify({ key, saved }),
      });
      if (!res.ok) {
        setNotice(res.status === 401 ? t("登录已过期，请重新登录", "Sign in again to save.") : res.status === 404 ? t("这条内容暂时无法收藏", "This item is unavailable.") : t("收藏未更新，请稍后重试", "Could not update Saved. Try again later."));
        return false;
      }
      setKeys((current) => {
        const next = new Set(current);
        if (saved) next.add(key); else next.delete(key);
        return next;
      });
      setNotice(saved ? t("已收藏", "Saved") : t("已取消收藏，再点可恢复", "Removed. Tap again to restore."));
      return saved;
    } catch {
      setNotice(t("连接中断，请确认收藏状态", "Connection lost. Check Saved."));
      return false;
    }
    finally {
      changing.current.delete(key);
      setPending(new Set(changing.current));
    }
  }

  return (
    <Context.Provider value={{ keys, pending, toggle }}>
      {children}
      <Presence show={!!notice} motion="float"><div role="status" className="pointer-events-none fixed inset-x-0 bottom-24 z-50 flex justify-center lg:bottom-8">
        <span key={notice} className="anim-swap-in rounded-full bg-ink px-4 py-2 text-ui-label text-bg shadow-[var(--shadow-pop)]">{notice}</span>
      </div></Presence>
    </Context.Provider>
  );
}

export function useSavedKeys() { return useContext(Context)?.keys; }
export function useSavedCount() { return useContext(Context)?.keys?.size; }

export function useMemberStar(target: string, initial = false) {
  const state = useContext(Context);
  const [pulse, setPulse] = useState(0);
  const pending = !!state?.pending.has(target);
  return {
    enabled: !!state, on: state?.keys?.has(target) ?? initial, pending,
    toggle: async () => { if (await state?.toggle(target)) setPulse(n => n + 1); },
    pulse,
  };
}

interface StarProps { target: string; initial?: boolean; label?: string; className?: string }

/** Keep the whole card clickable without putting a button inside its link. */
export function BookmarkCard({ target, label, children }: { target: string; label: string; children: ReactNode }) {
  return (
    <li className="relative min-w-0">
      {children}
      <MemberStar target={target} label={label} className="absolute right-2 top-1.5" />
    </li>
  );
}

export function MemberStar({ target, initial, label, className = "" }: StarProps) {
  const star = useMemberStar(target, initial);
  const t = useT();
  if (!star.enabled) return null;
  const action = star.on ? t("取消收藏", "Remove from Saved") : t("收藏", "Save");
  return (
    <button type="button" aria-pressed={star.on} title={action} aria-label={label ? `${action} · ${label}` : action}
      disabled={star.pending} aria-busy={star.pending} onClick={star.toggle}
      className={`${className} inline-flex size-11 shrink-0 items-center justify-center rounded-full hover:bg-bg-sunk press disabled:opacity-40 ${star.on ? "text-accent" : "text-ink-3"}`}>
      <span key={star.pulse} className={star.pulse && star.on ? "anim-bump" : ""}><IconBookmark size={18} filled={star.on} /></span>
    </button>
  );
}
