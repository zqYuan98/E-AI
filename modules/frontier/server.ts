import { serverModules, type ServerModule } from "@aihot/backend/modules";

import { calendar, catalog, detail, mark, wallet } from "./backend/tools.ts";
import { collectionEnabled } from "@aihot/backend/config";
import { memberSite, syncFrontier } from "./backend/sync.ts";
import { bookmarks, briefing, readerLists, adminChecks } from "./backend/read.ts";

function accessPrincipal(header: string | undefined) {
  return serverModules()
    .find((m) => m.accessPrincipal)
    ?.accessPrincipal?.(header);
}

export const frontier: ServerModule = {
  name: "frontier",
  tables: { frontier_claims: "core", frontier_feeds: "core", frontier_news: "core" },
  readerLists,
  adminChecks,
  bookmarks,
  schedules: [
    {
      name: "frontier.sync",
      cron: "* * * * *",
      missed: "skip",
      when: () => memberSite() && collectionEnabled(),
      run: syncFrontier,
      quietHeartbeatMs: 3600_000,
      hasWork: (r) => Object.values(r as Record<string, string>).some((v) => v === "updated" || v === "more"),
      isAnomaly: (r) => Object.values(r as Record<string, string>).some((v) => !["idle", "more", "updated", "unchanged"].includes(v)),
    },
  ],
  http(app) {
    if (!memberSite()) return;
    app.get("/api/site/frontier", async (req) => briefing(req.query as { q?: unknown; page?: unknown; kind?: unknown; newsOnly?: unknown }));
    app.get("/api/site/frontier/models", async () => catalog());
    app.get("/api/site/frontier/models/:id", async (req, reply) => {
      const data = await detail((req.params as { id: string }).id);
      return data ?? reply.code(404).send({ error: "not_available" });
    });
    app.get("/api/site/frontier/calendar", async () => calendar());
    app.get("/api/site/frontier/wallet", async (req, reply) => {
      const user = await accessPrincipal(req.headers.cookie);
      if (!user) return reply.code(401).send({ error: "unauthorized" });
      return wallet(user.id);
    });
    app.post("/api/site/frontier/claim", async (req, reply) => {
      const user = await accessPrincipal(req.headers.cookie);
      if (!user || user.csrf !== req.headers["x-csrf-token"]) return reply.code(403).send({ error: "forbidden" });
      return (await mark(user.id, req.body)) ?? reply.code(409).send({ error: "refresh" });
    });
  },
};

export { frontierUpdates } from "./backend/read.ts";
