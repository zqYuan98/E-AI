// 招采申报：从招采类资料的原文里认出投标截止、报名截止、金额、采购人、中标人、地区和公告阶段（backend/extract.ts，
// 字段词表借鉴开源项目「招投标大师」），给出按截止时间排好的列表页（/procurement）和条目页上的“标讯要素”。
// 定时任务只读库里已有的正文，不联网、不调模型；页面只读认好的结果。
export { marketNotices } from "./backend/read.ts";
import type { TenderRow } from "./types.ts";
import type { ServerModule } from "@aihot/backend/modules";
import { extractPending } from "./backend/store.ts";
import { readerLists, listTenders, tenderFactsFor } from "./backend/read.ts";

type Projects = (articleIds: string[]) => Promise<Map<string, NonNullable<TenderRow["project"]>>>;

export function tenderModule(projects?: Projects): ServerModule {
  return {
    name: "tender",
    tables: { tender_facts: "core" },
    readerLists,
    schedules: [{ name: "tender.extract", cron: "*/2 * * * *", run: () => extractPending(), missed: "skip" }],
    item: (articleId) => tenderFactsFor(articleId),
    http: (app) => {
      app.get("/api/site/procurement", async (req, reply) => {
        const q = req.query as Record<string, unknown>;
        // Countdowns move: a minute at most.
        reply.header("cache-control", projects ? "private, no-store" : "public, max-age=60, s-maxage=60");
        const page = await listTenders({ view: q.view, region: q.region, q: q.q, past: q.past, page: q.page });
        if (projects && page.rows.length) {
          const links = await projects(page.rows.map(r => r.id));
          for (const row of page.rows) row.project = links.get(row.id);
        }
        return page;
      });
    },
  };
}

export const tender = tenderModule();

export { provinces, singleProvince } from "./backend/extract.ts";
