// A bookmark stays available as long as its item page does. Both browser and account bookmarks
// resolve the current wording and visibility from the same publication records.
import { ARTICLE_ID_PATTERN } from "@aihot/contracts/taxonomy";
import type { ItemAvailability } from "@aihot/contracts/site";
import { sql } from "../db.ts";
import { hasItemPage, publicSourceName } from "./rules.ts";

function validIds(ids: string[]) {
  return [...new Set(ids.filter(id => ARTICLE_ID_PATTERN.test(id)))].slice(0, 500);
}

export async function availableItems(ids: string[]) {
  return readItems(validIds(ids));
}

async function readItems(clean: string[]) {
  if (!clean.length) return [];
  const rows = await sql<{ id: string; category: string; visibility: string; source_mode: string; source_name: string; title: string; summary: string | null }[]>`
    SELECT p.article_id AS id, p.category, p.visibility, s.participation_mode AS source_mode, s.name AS source_name, p.title, p.summary
    FROM publications p JOIN sources s ON s.id = p.source_id WHERE p.article_id IN ${sql(clean)}`;
  return rows.filter(r => hasItemPage({ visibility: r.visibility, sourceMode: r.source_mode })).map(r => ({
    id: r.id, category: r.category, title: r.title, summary: r.summary, sourceName: publicSourceName(r.source_name),
    status: r.visibility === "summary-only" ? "summary-only" as const : "public" as const,
  }));
}

export async function itemAvailability(ids: string[]): Promise<Record<string, ItemAvailability>> {
  const clean = validIds(ids);
  const out: Record<string, ItemAvailability> = {};
  for (const id of clean) out[id] = { status: "unavailable" };
  for (const { id, category: _, ...item } of await readItems(clean)) out[id] = item;
  return out;
}
