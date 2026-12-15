import { serverModules } from "../modules.ts";
import { collectionOn } from "../operations/switches.ts";
import type { AdminOverview, AdminNavCounts } from "@aihot/contracts/admin";
import { sql } from "../db.ts";
import { awaitingRelease } from "../providers/receipts.ts";

/** Items waiting for the admin, on the navigation: new feedback, failing sources, receipts and deliveries in doubt. */
export async function navCounts(): Promise<AdminNavCounts> {
  const [c] = await sql<AdminNavCounts[]>`
    SELECT (SELECT count(*)::int FROM feedback WHERE status = 'new') AS feedback,
           (SELECT count(*)::int FROM sources WHERE enabled AND health = 'failing') AS sources,
           (SELECT count(*)::int FROM receipts WHERE ${awaitingRelease()} AND purpose <> 'model_check') + (SELECT count(*)::int FROM deliveries WHERE status = 'unknown') AS runs`;
  return c!;
}

export async function overview(): Promise<AdminOverview> {
  const [counts, collecting, [summary], modules] = await Promise.all([
    navCounts(), collectionOn(), sql<{ paused: number }[]>`SELECT count(*)::int AS paused FROM sources WHERE NOT enabled`,
    Promise.all(serverModules().filter(m => m.adminChecks).map(async m => {
      try { return await m.adminChecks!(); }
      catch { return [{ label: m.name, state: "bad" as const, note: "状态读取失败，请查看服务日志" }]; }
    })),
  ]);
  return { counts, collecting, paused: summary!.paused, checks: modules.flat() };
}
