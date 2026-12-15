import { ACCESS } from "@aihot/web/lib/access";
import { FieldStrip } from "./web/fields";
import { defineWebModule } from "@aihot/web/modules";
import { IconInfo, IconTrendUp } from "@aihot/web/components/icons";

export const channelsWeb = defineWebModule({
  name: "channels",
  ...(ACCESS ? { featured: { path: "/api/site/channels/trends?fields=1", Intro: FieldStrip } } : {}),
  sidebar: [
    { section: "资讯", sectionKey: "content", items: [{ to: "/trends", label: "电力专业", covers: ["/topics"], icon: IconTrendUp }] },
    { section: "商机与资料", items: [{ to: "/policy-news", label: "政策动态", icon: IconInfo }] },
  ],
  tabs: [
    { key: "trends", to: "/trends", label: "专业", icon: IconTrendUp },
  ],
  tools: [{ to: "/trends", label: "电力专业", icon: <IconTrendUp size={18} /> }, { to: "/policy-news", label: "政策动态", icon: <IconInfo size={18} /> }],
  admin: { content: [{ to: "/admin/channels", label: "频道设置" }] },
});
