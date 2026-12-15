// What the site's modules add to the web pages (site/modules/index.ts).
import type { WebModule } from "@aihot/web/modules";
import { accessWeb } from "@aihot/access/web";
import { frontierWeb } from "@aihot/frontier/web";
import { channelsWeb } from "@aihot/channels/web";
import { opportunitiesWeb } from "@aihot/opportunities/web";
import { policyWeb } from "@aihot/policy/web";
import { researchWeb } from "@aihot/research/web";
import { tenderWeb } from "@aihot/tender/web";
import { usageWeb } from "@aihot/usage/web";

export const WEB_MODULES: readonly WebModule[] = [accessWeb, opportunitiesWeb, tenderWeb, channelsWeb, policyWeb, researchWeb, frontierWeb, usageWeb];
