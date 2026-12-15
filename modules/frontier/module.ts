import { defineModule } from "@aihot/contracts/modules";

export const frontier = defineModule({
  name: "frontier",
  pages: [
    { path: "ai", file: "web/list.tsx" },
    { path: "models", file: "web/models.tsx" },
    { path: "resets", file: "web/resets.tsx" },
    { path: "free-tokens", file: "web/offers.tsx" },
    { path: "claims", file: "web/offers.tsx", id: "frontier-claims" },
  ],
  apiPaths: [/^\/api\/site\/frontier(?:\/|$)/],
});
