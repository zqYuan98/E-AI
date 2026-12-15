// The backend of the site's modules, installed by the api and the worker when they start (site/modules/index.ts).
import type { ServerModule } from "@aihot/backend/modules";
import { access } from "@aihot/access/server";
import { frontier } from "@aihot/frontier/server";
import { channels } from "@aihot/channels/server";
import { siteAccess } from "@aihot/contracts/access";
import { MODULES } from "./index.ts";
import { opportunities, articleProjects } from "@aihot/opportunities/server";
import { policy } from "@aihot/policy/server";
import { tenderModule } from "@aihot/tender/server";
import { research } from "@aihot/research/server";
import { tenders } from "@aihot/tenders/server";
import { usage } from "@aihot/usage/server";
import { wechat } from "@aihot/wechat/server";

const tender = tenderModule(siteAccess(MODULES) ? articleProjects : undefined);

export const SERVER_MODULES: readonly ServerModule[] = [access, opportunities, tender, channels, policy, research, frontier, tenders, usage, wechat];
