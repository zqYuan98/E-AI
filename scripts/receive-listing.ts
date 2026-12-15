// Stdin only, invoked in the worker container. No upload endpoint, no user-supplied destinations.
import { readFileSync } from "node:fs";
import { sql, closeDb } from "@aihot/backend/db";
import { collectionOn } from "@aihot/backend/operations/switches";
import { installModules } from "@aihot/backend/modules";
import { SERVER_MODULES } from "@aihot/site/modules/server";
import { stopBoss } from "@aihot/backend/jobs/queue";
import { collectSource, loadSource } from "@aihot/backend/sources/collect";

const allowed = /^(?:web-ccgp-search-(?:ah|gs|nx|yn|sbd|bkq|zhgd)|web-inen-power-(?:news|item|tech|tegaoya)|rss-(?:powermag|tdworld))$/;
const definitions = JSON.parse(readFileSync(new URL("../industry/sources.json", import.meta.url), "utf8")).sources;
async function eligible(id: string) {
  const def = definitions.find((d: { id: string }) => d.id === id);
  if (!def || !allowed.test(id)) return;
  const s = await loadSource(id);
  if (!s?.enabled || s.kind !== def.kind || s.config.detail || s.config.adapter) return;
  const url = s.config.url ?? s.config.feedUrl;
  if (!url.startsWith("https://") || url !== (def.config.url ?? def.config.feedUrl)) return;
  const minutes = Math.max(s.interval_minutes, s.config._aihot?.minimumIntervalMinutes ?? 0);
  if (s.last_ok_at && Date.now() - +s.last_ok_at < minutes * 60_000) return;
  return { id, url };
}

async function main() {
  installModules(SERVER_MODULES);
  if (!await collectionOn()) return [];
  if (process.argv[2] === "--due") {
    const due = [];
    for (const def of definitions) {
      if (!allowed.test(def.id)) continue;
      const entry = await eligible(def.id);
      if (entry) due.push(entry.id);
    }
    return due;
  }
  const data = JSON.parse(readFileSync(0, "utf8"));
  const entry = await eligible(data.id);
  if (!entry || entry.url !== data.url || !Number.isSafeInteger(data.at) || data.at > Date.now() + 60_000
    || Date.now() - data.at > 30 * 60_000 || typeof data.body !== "string" || data.body.length > 4_000_000) {
    throw new Error("Listing is stale, not due, or does not match the active source.");
  }
  const result = await collectSource(entry.id, { snapshot: { url: entry.url, body: Buffer.from(data.body, "base64") } });
  if (result.status === "ok") {
    // The normal poller takes over if the next relay cycle misses its 30-minute window.
    await sql`UPDATE sources SET next_fetch_at = now() + make_interval(mins => interval_minutes + 30)
      WHERE id = ${entry.id} AND enabled AND health = 'ok'`;
  }
  return result;
}

try {
  console.log(JSON.stringify(await main()));
} finally {
  await stopBoss();
  await closeDb();
}
