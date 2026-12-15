// Real policy, submission and scheduler code, with all I/O dependencies replaced in memory.
// No config/credentials/database/provider module is loaded and fetch never reaches the network.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { after, test, mock } from "node:test";
import type { PgBoss } from "pg-boss";
import { indexSubmissionDenied, installModules, remoteBackupDenied, serverModules } from "../packages/backend/src/modules.ts";

const now = new Date("2026-10-16T06:00:00Z");
const state = {
  queries: [] as string[], links: [] as string[], discovery: 0, queues: [] as string[],
  config: { indexNowSubmitEnabled: true, indexNowKey: "0123456789abcdef0123456789abcdef", siteUrl: "https://internal-fixture.invalid" },
  sql: Object.assign(async (parts: TemplateStringsArray) => {
    const query = parts.join("?");
    state.queries.push(query);
    return [];
  }, { json: (value: unknown) => value }),
};
const key = Symbol.for("internal-outlets-fixture");
(globalThis as unknown as Record<symbol, unknown>)[key] = state;
const shared = 'const s = globalThis[Symbol.for("internal-outlets-fixture")];';
const data = (source: string) => `data:text/javascript,${encodeURIComponent(source)}`;
const modulesUrl = new URL("../packages/backend/src/modules.ts", import.meta.url).href;
const indexUrl = new URL("../packages/backend/src/operations/indexnow.ts", import.meta.url).href;
const accessUrl = new URL("../modules/access/server.ts", import.meta.url).href;
const scheduleUrl = new URL("../apps/worker/src/schedules.ts", import.meta.url).href;
const stubs: Record<string, string> = {
  "@aihot/backend/config": "export const collectionEnabled = () => false;",
  "@aihot/backend/jobs/events": "export const publishDelayedUngrouped = async () => {};",
  "@aihot/backend/editorial/english": "export const translateEnglish = async () => {};",
  "@aihot/contracts/english": "export const ENGLISH = null;",
  "@aihot/backend/notify/reports": "export const pushDueReports = async () => {}; export const reportPushConfigured = () => false;",
  "@aihot/backend/notify/feishu": "export const feishuBusyUntil = () => false;",
  "@aihot/backend/operations/baidu-push": "export const submitBaiduPush = async () => {};",
  "@aihot/backend/jobs/scheduler": "export const startScheduler = async (_, jobs) => jobs.map(j => j.name);",
  "@aihot/backend/jobs/queue": `${shared} export const ensureQueue = async (name) => { s.queues.push(name); }; export const recordRun = async (_, run) => run();`,
  "@aihot/backend/jobs/content": "export const sweepUnprocessed = async () => {};",
  "@aihot/backend/editorial/translate": "export const translatePending = async () => {};",
  "@aihot/backend/sources/collect": "export const adaptIntervals = async () => {}; export const scheduleDueSources = async () => {};",
  "@aihot/backend/sources/mp": "export const scheduleMpReconcile = async () => {};",
  "@aihot/backend/sources/x-renames": "export const followXRenames = async () => {};",
  "@aihot/backend/providers/dajiala": "export const dajialaConfigured = () => false;",
  "@aihot/backend/sources/icons": "export const refreshSourceIcons = async () => {};",
  "@aihot/backend/events/hot": "export const computeHotRanking = async () => {}; export const snapshotHeat = async () => {};",
  "@aihot/backend/events/related": "export const linkRelatedStories = async () => {};",
  "@aihot/backend/reports/compose": "export const composeDueReports = async () => {};",
  "@aihot/backend/operations/retention": "export const dailyRetention = async () => {};",
  "@aihot/backend/operations/alerts": "export const checkAlerts = async () => {}; export const sendDigest = async () => {};",
  "@aihot/backend/operations/recover": "export const recoverStaleWork = async () => {};",
  "@aihot/backend/operations/feedback": "export const forwardPendingFeedback = async () => {};",
  "@aihot/backend/operations/backup": "export const backupConfigured = () => false; export const runBackup = async () => {};",
  "@aihot/backend/operations/reports": "export const sourceHealthWeekly = async () => {};",
  "@aihot/backend/operations/switches": "export const collectionOn = async () => false;",
};
const hook = registerHooks({
  resolve(specifier, context, next) {
    let source: string | undefined;
    if (context.parentURL === indexUrl) {
      if (specifier === "./discovery-push-state.ts") source = `${shared} export const readPushState = async () => { s.queries.push("read"); return null; }; export const savePushState = async () => { s.queries.push("write"); };`;
      if (specifier === "../config.ts") source = `${shared} export const config = s.config;`;
      if (specifier === "../db.ts") source = `${shared} export const sql = s.sql;`;
      if (specifier === "../publication/links.ts") source = `${shared} export const siteUrl = (path) => { s.links.push(path); return s.config.siteUrl + path; };`;
      if (specifier === "../publication/sitemap.ts") source = `${shared} export const loadDiscoveryEntries = async () => { s.discovery++; return [
        { loc: '/items/fixture-item', revision: 1, lastmod: new Date('2026-10-16T05:00:00Z') },
        { loc: '/daily/2026-10-16', lastmod: new Date('2026-10-16T00:00:00Z') },
        { loc: '/topics/fixture-topic', lastmod: new Date('2026-10-16T05:00:00Z') },
      ]; };`;
    }
    if (context.parentURL === accessUrl) {
      if (specifier === "@aihot/backend/db") source = `${shared} export const sql = s.sql;`;
      if (specifier === "./backend/guard.ts") source = "export const registerAccessGuard = () => {};";
      if (specifier === "./backend/routes.ts") source = "export const registerAccess = () => {};";
    }
    if (context.parentURL === scheduleUrl) {
      if (specifier === "@aihot/backend/modules") return { url: modulesUrl, shortCircuit: true };
      if (specifier === "@aihot/backend/operations/indexnow") return { url: indexUrl, shortCircuit: true };
      source = stubs[specifier];
      if (!source) throw new Error(`Unmocked scheduler dependency ${specifier}`);
    }
    return source ? { url: data(source), shortCircuit: true } : next(specifier, context);
  },
});
const original = serverModules();
const fetched: Array<{ url: string; body: unknown }> = [];
const network = mock.method(globalThis, "fetch", async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
  fetched.push({ url: String(input), body: JSON.parse(String(init?.body)) });
  return new Response(null, { status: 200 });
});
const { access } = await import("../modules/access/server.ts");
const { submitIndexNow } = await import("../packages/backend/src/operations/indexnow.ts");
const { registerSchedules } = await import("../apps/worker/src/schedules.ts");
after(() => { installModules(original); network.mock.restore(); hook.deregister(); delete (globalThis as unknown as Record<symbol, unknown>)[key]; });

function reset() { state.queries.length = 0; state.links.length = 0; state.discovery = 0; state.queues.length = 0; fetched.length = 0; }

test("index submission defaults to allowed, one veto wins and backup policy is independent", () => {
  installModules([]);
  assert.equal(indexSubmissionDenied(), false);
  installModules([{ name: "backup-only", backup: { remote: "deny" } }]);
  assert.equal(indexSubmissionDenied(), false);
  installModules([{ name: "index-only", indexing: { submit: "deny" } }]);
  assert.equal(indexSubmissionDenied(), true);
  assert.equal(remoteBackupDenied(), false);
  for (const list of [[{ name: "public" }, access], [access, { name: "public" }]]) {
    installModules(list);
    assert.equal(indexSubmissionDenied(), true);
  }
});

test("internal submission denies before reads, URL construction and fetch, despite key, switch and eligible URLs", async () => {
  reset(); installModules([access]);
  assert.match(state.config.indexNowKey, /^[0-9a-f]{32}$/);
  assert.equal(state.config.indexNowSubmitEnabled, true);
  assert.deepEqual(await submitIndexNow(now), { status: "denied", httpStatus: null, urls: 0, more: false, sample: [] });
  assert.equal(state.queries.length, 0);
  assert.equal(state.links.length, 0);
  assert.equal(state.discovery, 0);
  assert.equal(fetched.length, 0);
});

test("public submission still computes and submits eligible URLs using the same key and switch", async () => {
  reset(); installModules([]);
  const out = await submitIndexNow(now);
  assert.equal(out.status, "sent");
  assert.equal(out.urls, 3);
  assert.equal(fetched.length, 1);
  assert.equal(fetched[0].url, "https://api.indexnow.org/indexnow");
  const body = fetched[0].body as { key: string; urlList: string[] };
  assert.equal(body.key, state.config.indexNowKey);
  assert.equal(body.urlList.length, 3);
  assert.equal(state.queries.filter((q) => q === "write").length, 1);
});

test("installing access removes both search-engine submission jobs before scheduling", async () => {
  reset();
  const names = async () => await registerSchedules({} as PgBoss) as unknown as string[];
  installModules([]);
  const publicJobs = await names();
  installModules([access]);
  const privateJobs = await names();
  for (const name of ["seo.indexnow", "seo.baidu-push"]) {
    assert.ok(publicJobs.includes(name));
    assert.ok(!privateJobs.includes(name));
  }
  assert.ok(privateJobs.includes("ops.backup"));
  assert.equal(fetched.length, 0);
});
