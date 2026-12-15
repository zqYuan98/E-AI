// The modules this site runs (modules/<name>/, see docs/architecture.md). A module has a line in each list
// it has an entry for: here for its addresses (module.ts), in server.ts for its backend, in web.ts for its
// pages' parts. Each list keeps the order its entries appear in on the site.
import type { ModuleDeclaration } from "@aihot/contracts/modules";
import { access } from "@aihot/access/module";
import { frontier } from "@aihot/frontier/module";
import { channels } from "@aihot/channels/module";
import { opportunities } from "@aihot/opportunities/module";
import { policy } from "@aihot/policy/module";
import { tender } from "@aihot/tender/module";
import { research } from "@aihot/research/module";
import { usage } from "@aihot/usage/module";

export const MODULES: readonly ModuleDeclaration[] = [access, opportunities, tender, channels, policy, research, frontier, usage];
