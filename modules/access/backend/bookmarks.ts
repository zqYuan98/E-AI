import { sql } from "@aihot/backend/db";
import { serverModules } from "@aihot/backend/modules";
import { itemAvailability } from "@aihot/backend/publication/availability";
import type { AccessPrincipal, BookmarkTarget, MemberBookmark } from "@aihot/contracts/access";
import { AccessError } from "./members.ts";

async function resolve(keys: string[]) {
  const targets = new Map<string, BookmarkTarget>();
  const articleIds = keys.filter(k => k.startsWith("item:")).map(k => k.slice(5));
  for (let i = 0; i < articleIds.length; i += 500) {
    const current = await itemAvailability(articleIds.slice(i, i + 500));
    for (const [id, item] of Object.entries(current)) {
      if (item.status === "unavailable" || !item.title) continue;
      const key = "item:" + id;
      targets.set(key, { key, title: item.title, source: item.sourceName ?? "", summary: item.summary, href: "/items/" + id });
    }
  }
  const others = keys.filter(k => !k.startsWith("item:"));
  if (others.length) {
    for (const mod of serverModules()) {
      if (mod.bookmarks) for (const target of await mod.bookmarks(others)) targets.set(target.key, target);
    }
  }
  return targets;
}

export async function savedKeys(owner: AccessPrincipal["id"]) {
  const rows = await sql<{ target: string }[]>`SELECT target FROM access_bookmarks WHERE owner = ${owner}`;
  return rows.map((r) => r.target);
}

export async function savedList(owner: AccessPrincipal["id"]): Promise<MemberBookmark[]> {
  const rows = await sql<{ target: string; saved_at: Date }[]>`
    SELECT target, saved_at FROM access_bookmarks WHERE owner = ${owner} ORDER BY saved_at DESC, target`;
  const targets = await resolve(rows.map(r => r.target));
  return rows.map((r) => ({ key: r.target, savedAt: r.saved_at.toISOString(), target: targets.get(r.target) ?? null }));
}

export async function setBookmark(owner: AccessPrincipal["id"], key: unknown, saved: unknown) {
  if (typeof key !== "string" || !/^[a-z-]{1,24}:[a-zA-Z0-9_.-]{1,150}$/.test(key) || typeof saved !== "boolean") {
    throw new AccessError(400, "invalid_request", "Invalid bookmark.");
  }
  if (saved) {
    if (!(await resolve([key])).has(key)) throw new AccessError(404, "not_found", "Item unavailable.");
    await sql`INSERT INTO access_bookmarks (owner, target) VALUES (${owner}, ${key}) ON CONFLICT DO NOTHING`;
  } else {
    await sql`DELETE FROM access_bookmarks WHERE owner = ${owner} AND target = ${key}`;
  }
  return { key, saved };
}
