import type { ServerModule } from "@aihot/backend/modules";
import { collectionEnabled } from "@aihot/backend/config";
import { memberSite, syncFrontier } from "./backend/sync.ts";
import { bookmarks, briefing, readerLists } from "./backend/read.ts";

export const frontier: ServerModule = {
  name: "frontier",
  tables: { frontier_feeds: "core", frontier_news: "core" },
  readerLists,
  bookmarks,
  schedules: [{
    name: "frontier.sync", cron: "* * * * *", missed: "skip",
    when: () => memberSite() && collectionEnabled(), run: syncFrontier,
    quietHeartbeatMs: 3600_000,
    hasWork: (r) => Object.values(r as Record<string, string>).some(v => v === "updated" || v === "more"),
    isAnomaly: (r) => Object.values(r as Record<string, string>).some(v => !["idle", "more", "updated", "unchanged"].includes(v)),
  }],
  http(app) {
    if (!memberSite()) return;
    app.get("/api/site/frontier", async req => briefing(req.query as { q?: unknown; page?: unknown }));
  },
};
