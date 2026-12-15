import { defineModule } from "@aihot/contracts/modules";

export const frontier = defineModule({
  name: "frontier",
  pages: [{ path: "ai", file: "web/list.tsx" }],
  apiPaths: [/^\/api\/site\/frontier$/],
});
