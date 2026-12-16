import type { ServerModule } from "@aihot/backend/modules";
import { sql } from "@aihot/backend/db";
import { beijingTime } from "@aihot/contracts/time";
import { accessPrincipal } from "./backend/members.ts";
import { registerAccessGuard } from "./backend/guard.ts";
import { registerAccess } from "./backend/routes.ts";
import type { Supply } from "./backend/feed.ts";
import { registerBriefings } from "./backend/briefings.ts";
import { sendBriefs } from "./backend/delivery.ts";

export function areaAccess(supply?: Supply): ServerModule {
  return {
    name: "access",
    tables: {
      access_market_events: "core", access_source_requests: "core", access_bookmarks: "core", access_members: "core", access_sessions: "bounded", access_dingtalk_users: "core",
      access_brief_areas: "core", access_brief_preferences: "core", access_brief_deliveries: "bounded", access_brief_actions: "bounded",
    },
    accessPrincipal,
    httpBefore: registerAccessGuard,
    http(app) {
      registerAccess(app);
      if (supply) registerBriefings(app, supply);
    },
    schedules: !supply ? [] : [{
      name: "access.briefings", cron: "30 8,17 * * *", missed: "skip",
      run: async () => {
        const now = new Date();
        const result = await sendBriefs(supply, now, beijingTime(now) >= "17:30" ? "urgent" : "morning");
        if ("failed" in result && (result.failed || result.unknown || result.groupChanged)) {
          throw new Error(`片区订阅有 ${result.failed} 条失败、${result.unknown} 条结果不明、${result.groupChanged} 个群变更待确认，请到片区与订阅核对。`);
        }
        return result;
      },
    }],
    indexing: { submit: "deny" },
    backup: { remote: "deny" },
    retention: async () => {
      const removed = await sql`DELETE FROM access_sessions WHERE expires_at <= now()`;
      const actions = await sql`DELETE FROM access_brief_actions WHERE opened_at < now() - interval '180 days'`;
      const old = await sql`DELETE FROM access_brief_deliveries WHERE created_at < now() - interval '180 days'`;
      return { expiredMemberSessions: removed.count, expiredBriefs: old.count, expiredBriefActions: actions.count };
    },
  };
}

export const access = areaAccess();
