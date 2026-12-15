import { defineWebModule } from "@aihot/web/modules";
import { ACCESS } from "@aihot/web/lib/access";
import { IconSparkles, IconChart, IconHistory, IconGrid, IconCheck } from "@aihot/web/components/icons";

const modelTools = [
  { to: "/models", label: "模型榜", icon: IconChart },
  { to: "/resets", label: "重置监控", icon: IconHistory },
  { to: "/free-tokens", label: "免费额度", icon: IconGrid },
];
const personal = [{ to: "/claims", label: "我的领取记录", icon: IconCheck }];

export const frontierWeb = defineWebModule({
  name: "frontier",
  ...(ACCESS
    ? {
        sidebar: [
          { section: "资讯", sectionKey: "content", items: [{ to: "/ai", label: "AI 前沿", icon: IconSparkles }] },
          { section: "模型工具", items: modelTools },
          { section: "个人中心", sectionKey: "personal", items: personal },
        ],
        tools: [
          { to: "/ai", label: "AI 前沿", icon: <IconSparkles size={20} /> },
          ...[...modelTools, ...personal].map(({ icon: Icon, ...entry }) => ({ ...entry, icon: <Icon size={20} /> })),
        ],
        search: { to: "/ai", label: "AI 前沿" },
      }
    : {}),
});
