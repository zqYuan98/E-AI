import { L, useT } from "@aihot/web/lib/i18n";
import { Link } from "@aihot/web/lib/link";
import { useHiddenPaths, usePrincipal } from "@aihot/web/lib/access";
import { PillTabs } from "@aihot/web/components/ui/Tabs";
import { PhoneBar } from "@aihot/web/components/shell/PhoneBar";

const views = [
  { key: "/opportunities", label: L("匹配项目", "Matched projects") },
  { key: "/procurement", label: L("市场公告", "Market notices") },
];

export function BusinessHeader({ path, q }: { path: string; q: string | null }) {
  const t = useT();
  const member = usePrincipal()?.kind === "member";
  const hidden = useHiddenPaths();
  const items = views.filter(v => !hidden.includes(v.key) || v.key === path)
    .map(v => ({ ...v, label: t(v.label), to: v.key + (q ? "?q=" + encodeURIComponent(q) : "") }));
  const title = items.length > 1 ? t("商机中心", "Opportunities") : items[0]!.label;
  return (
    <>
      <PhoneBar title={title} />
      <header className="space-y-3 pb-2 pt-3 lg:pt-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 data-page-title="" className="text-ui-heading-lg font-semibold leading-[1.3] text-ink">{title}</h1>
          {member && <div className="flex items-center gap-3"><Link className="press text-ui-label font-medium text-accent" to="/market">{t("我的商机", "My opportunities")}</Link><Link to="/subscriptions" className="press text-ui-label font-medium text-accent">{t("钉钉订阅", "DingTalk alerts")}</Link></div>}
        </div>
        {items.length > 1 && <PillTabs layoutId="business" label={t("商机视图", "Opportunity views")} items={items} active={path} />}
        <p className="text-ui-label leading-relaxed text-ink-3">
          {path === "/opportunities"
            ? t("按公司业务筛出项目和标包。资质匹配仅供初筛，投标前请核对原公告。", "Projects and lots screened against our business. Check eligibility in the original notice before bidding.")
            : t("查招标公告、中标结果、项目前期和申报通知。这里不按公司资质筛选。", "Browse tenders, results, plans and calls for applications without company screening.")}
        </p>
      </header>
    </>
  );
}
