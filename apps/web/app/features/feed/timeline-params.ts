import type { TimelineFilters } from "@aihot/contracts/site";
import { CATEGORY_KEYS } from "@aihot/contracts/taxonomy";
import { NAV } from "@aihot/site";
import { ACCESS } from "../../lib/access";
import { filterParams } from "../../lib/seo";

// Apply before grouping and pagination. Explicit categories and tag links still reach every selection.
export function timelineParams(filters: TimelineFilters) {
  const categories = ACCESS && !filters.category && !filters.tag && NAV.separateFromHome.length
    ? CATEGORY_KEYS.filter(k => !NAV.separateFromHome.includes(k)).join(",") : null;
  return { ...filterParams(filters), categories };
}
