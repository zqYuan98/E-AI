import type { FastifyInstance, FastifyRequest } from "fastify";
import { adminHandler } from "../../../apps/api/src/routes/admin-auth.ts";
import { AccessError, memberPrincipal } from "./members.ts";
import { respond } from "./routes.ts";
import { areas, audience, changeArea, directory, people, readArea, readPreferences, savePreferences } from "./areas.ts";
import { activity, edition, recentBriefs, record } from "./editions.ts";
import { enabled, robot } from "./delivery.ts";
import { matches, stories, units } from "./plan.ts";
import type { Overview, Preview, Subscription } from "../brief.ts";
import type { Supply } from "./feed.ts";

const body = (req: FastifyRequest) => (req.body ?? {}) as Record<string, unknown>;
const token = (req: FastifyRequest) => (req.params as { token: string }).token;
async function member(req: FastifyRequest) {
  const user = await memberPrincipal(req.headers.cookie);
  if (!user || (req.method === "POST" && (req.headers["x-csrf-token"] !== user.csrf || body(req).owner !== user.id))) {
    throw new AccessError(403, "forbidden", "请用当前成员账号重新打开。");
  }
  return { owner: user.id, id: Number(user.id.split(":")[1]) };
}

export function registerBriefings(app: FastifyInstance, s: Supply) {
  const adminPath = "/api/admin/briefings";
  app.get(adminPath, adminHandler(async (): Promise<Overview> => {
    const [catalog, members, rules, metrics] = await Promise.all([directory(s), people(), areas(), activity()]);
    const names = new Map<string, string>([...members.map(p => ["member:" + p.id, p.name] as const), ...catalog.groups.map(g => ["group:" + g.id, g.name] as const)]);
    return { ...catalog, ...metrics, people: members, areas: rules, push: enabled(), bot: !!robot(),
      recent: metrics.recent.map(r => ({ ...r, destination: names.get(r.destination) ?? "已移除的接收方" })) };
  }));
  app.post(adminPath, { bodyLimit: 32768 }, adminHandler(async (req, reply, admin) => respond(req, reply, async () => {
    const b = body(req);
    if (b.action !== "preview") return changeArea(b, s, "admin:" + admin.userId);
    const [catalog, members] = await Promise.all([directory(s), people()]);
    const a = readArea(b.area, catalog, members);
    const now = new Date();
    const sample = (await stories(s, now)).filter(r => +r.at >= +now - 7 * 86400000);
    const hits = sample.filter(r => matches(a, r));
    const group = catalog.groups.find(g => g.id === a.groupId);
    const readers = (await audience(s)).filter(r => a.personal && a.members.includes(r.id));
    const active = readers.filter(r => r.userid && r.settings.frequency !== "off");
    const unique = new Map<string, string>();
    for (const r of hits) if (!unique.has(r.cluster)) unique.set(r.cluster, r.title);
    return {
      groupVersion: group?.enabledAt, counts: units(hits), projects: hits.filter(r => r.kind === "project").length,
      missing: sample.filter(r => r.kind === "project" && !r.province).length,
      recipients: [...(group?.enabled ? [group.name + "（群）"] : []), ...active.map(p => p.name)],
      unavailable: [...(group && !group.enabled ? [group.name + "（群停用）"] : []),
        ...readers.filter(r => !active.includes(r)).map(p => p.name + (p.userid ? "（已暂停）" : "（未关联钉钉）"))],
      titles: [...unique.values()].slice(0, 3), period: a.weekly ? "周一 08:30" : "每天 08:30",
    } satisfies Preview;
  })));

  app.get("/api/access/subscriptions", (req, reply) => respond(req, reply, async (): Promise<Subscription> => {
    const { id, owner } = await member(req);
    const [[r], catalog, rules, recent] = await Promise.all([audience(s, id), directory(s), areas(), recentBriefs(id)]);
    if (!r) throw new AccessError(403, "forbidden", "此账号已停用。");
    return { owner, recent, linked: !!r.userid, bot: enabled() && !!robot(), lines: catalog.lines, fields: catalog.fields,
      settings: r.settings, saved: r.saved, areas: rules.filter(a => a.enabled && a.members.includes(id)).map(a => ({
        name: a.name, personal: a.personal, weekly: a.weekly, group: catalog.groups.some(g => g.id === a.groupId && g.enabled && g.enabledAt === a.groupVersion),
      })) };
  }));
  app.post("/api/access/subscriptions", { bodyLimit: 8192 }, (req, reply) => respond(req, reply, async () => {
    const { id } = await member(req);
    return savePreferences(id, readPreferences(body(req).settings, await directory(s)));
  }));
  app.get("/api/access/briefs/:token", (req, reply) => respond(req, reply, async () => edition(token(req), (await member(req)).owner, (await directory(s)).lines)));
  app.post("/api/access/briefs/:token", { bodyLimit: 1024 }, (req, reply) => respond(req, reply, async () => record(token(req), (await member(req)).id, body(req))));
}
