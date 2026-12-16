// The member module owns recipients and delivery history. Each source owns visibility and its credentials.
import { areaAccess } from "@aihot/access/server";
import { regionalDirectory, regionalProjects, trackableProject, sendRegional, previousSheets } from "@aihot/opportunities/server";
import { marketNotices, provinces, singleProvince } from "@aihot/tender/server";
import { PROFESSIONS } from "@aihot/channels/server";
import { policyUpdates } from "@aihot/policy/server";
import { researchUpdates } from "@aihot/research/server";
import { frontierUpdates } from "@aihot/frontier/server";

export const access = areaAccess({
  directory: async () => ({ ...await regionalDirectory(), provinces }),
  specialties: PROFESSIONS, region: singleProvince, projects: regionalProjects, trackable: trackableProject,
  news: async (since, includeMentions) => (await Promise.all([policyUpdates(since), researchUpdates(since), frontierUpdates(since), marketNotices(since, includeMentions)])).flat(),
  group: sendRegional, previous: previousSheets,
});
