import type { ServerModule } from "@aihot/backend/modules";
import { sql } from "@aihot/backend/db";
import { accessPrincipal } from "./backend/members.ts";
import { registerAccessGuard } from "./backend/guard.ts";
import { registerAccess } from "./backend/routes.ts";

export const access: ServerModule = {
  name: "access",
  tables: { access_bookmarks: "core", access_members: "core", access_sessions: "bounded", access_dingtalk_users: "core" },
  accessPrincipal,
  httpBefore: registerAccessGuard,
  http: registerAccess,
  indexing: { submit: "deny" },
  backup: { remote: "deny" },
  retention: async () => {
    const removed = await sql`DELETE FROM access_sessions WHERE expires_at <= now()`;
    return { expiredMemberSessions: removed.count };
  },
};
