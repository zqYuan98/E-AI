import { defineWebModule } from "@aihot/web/modules";
import { ACCESS } from "@aihot/web/lib/access";
import { IconSparkles } from "@aihot/web/components/icons";

export const frontierWeb = defineWebModule({
  name: "frontier",
  ...(ACCESS ? {
    sidebar: { section: "资讯", sectionKey: "content", items: [{ to: "/ai", label: "AI 前沿", icon: IconSparkles }] },
    tools: [{ to: "/ai", label: "AI 前沿", icon: <IconSparkles size={20} /> }],
    search: { to: "/ai", label: "AI 前沿" },
  } : {}),
});
