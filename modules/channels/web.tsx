import { defineWebModule } from "@aihot/web/modules";
import { IconInfo, IconTrendUp } from "@aihot/web/components/icons";

export const channelsWeb = defineWebModule({
  name: "channels",
  sidebar: [
    { section: "资讯", sectionKey: "content", items: [{ to: "/trends", label: "行业热点", icon: IconTrendUp }] },
    { section: "政策与研究", items: [{ to: "/policy-news", label: "政策动态", icon: IconInfo }] },
  ],
  tabs: [
    { key: "trends", to: "/trends", label: "热点", icon: IconTrendUp },
  ],
  tools: [{ to: "/policy-news", label: "政策动态", icon: <IconInfo size={18} /> }],
  admin: { content: [{ to: "/admin/channels", label: "频道设置" }] },
});
