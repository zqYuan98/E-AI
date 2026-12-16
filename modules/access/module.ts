import { defineModule } from "@aihot/contracts/modules";

export const access = defineModule({
  name: "access",
  pages: [{ path: "market", file: "web/market.tsx" }, { path: "subscriptions", file: "web/subscriptions.tsx" }, { path: "briefs/:token", file: "web/edition.tsx" }, { path: "login", file: "web/login.tsx" }, { path: "account", file: "web/account.tsx" }, { path: "workspace", file: "web/desk.tsx" }],
  // The admin layout in apps/web/app/routes.ts has no path prefix.
  adminPages: [{ path: "admin/briefings/market", file: "web/market-admin.tsx" }, { path: "admin/briefings", file: "web/briefings.tsx" }, { path: "admin/access", file: "web/admin.tsx" }],
  apiPaths: [/^\/api\/admin\/briefings(?:\/|$)/, /^\/api\/access(?:\/|$)/, /^\/api\/admin\/access(?:\/|$)/],
  access: { loginPath: "/login", sessionPath: "/api/access/session" },
});
