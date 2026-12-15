import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { MEMBER_COOKIE, safeReturnPath } from "@aihot/contracts/access";
import { cookie } from "@aihot/backend/admin/auth";
import { Conflict } from "@aihot/backend/audit";
import { serverModules } from "@aihot/backend/modules";
import { cached } from "@aihot/backend/lib/cache";
import { emptyReaderPaths } from "@aihot/backend/publication/scope";
import { config } from "@aihot/backend/config";
import { adminHandler } from "../../../apps/api/src/routes/admin-auth.ts";
import { sendProblem } from "../../../apps/api/src/http/respond.ts";
import { DingtalkRefused, dingtalkLogin, dingtalkUser } from "./dingtalk.ts";
import { AccessError, SESSION_SECONDS, accessPrincipal, assignRole, changeMember, changeOwnPassword, createMember, listMembers, loginDingtalk, loginMember, logoutMember, memberPrincipal } from "./members.ts";
import { savedKeys, savedList, setBookmark } from "./bookmarks.ts";
import { PasswordBusy } from "./password.ts";
import { changeMonitor, monitorAuthorized, monitorCreated, monitorStatus } from "./monitor.ts";

const secure = () => config.siteUrl.startsWith("https://");
function body(req: FastifyRequest): Record<string, unknown> {
  if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) throw new AccessError(400, "invalid_request", "A JSON object is required.");
  return req.body as Record<string, unknown>;
}

export async function respond(req: FastifyRequest, reply: FastifyReply, action: () => Promise<unknown>) {
  try {
    return await action();
  } catch (error) {
    if (error instanceof Conflict) return sendProblem(req, reply, { status: 409, code: "conflict", detail: error.message });
    if (error instanceof AccessError) return sendProblem(req, reply, { status: error.status, code: error.code, detail: error.message });
    if (error instanceof Error && "statusCode" in error && error.statusCode === 400) return sendProblem(req, reply, { status: 400, code: "invalid_request", detail: error.message });
    if (error instanceof PasswordBusy) return sendProblem(req, reply, { status: 429, code: "too_many_requests", detail: "Try again later.", retryAfter: 2 });
    // PostgreSQL errors can contain bound credentials. Neither responses nor logs receive the error.
    req.log.error({ requestId: req.id }, "access request failed");
    return sendProblem(req, reply, { status: 503, code: "temporarily_unavailable", detail: "Temporarily unavailable." });
  }
}

export function registerAccess(app: FastifyInstance): void {
  // Only list availability is shared. A slow publication query must never block sign-in or the admin area.
  const navigation = cached(() => emptyReaderPaths(), { freshMs: 30_000, maxStaleMs: 60_000 });
  app.get("/api/access/navigation", () => navigation.get());
  async function session(req: FastifyRequest) {
    const principal = await accessPrincipal(req.headers.cookie);
    if (!principal) throw new AccessError(401, "unauthorized", "Sign in first.");
    return principal;
  }
  app.get("/api/access/desk", (req, reply) => respond(req, reply, async () => {
    const user = await memberPrincipal(req.headers.cookie);
    if (!user || !user.role || user.role === "reader") throw new AccessError(403, "forbidden", "此账号未开通工作台。");
    const desks = serverModules().filter(m => m.desk?.role === user.role);
    return { owner: user.id, role: user.role, tools: Object.fromEntries(await Promise.all(
      desks.map(async m => [m.name, await m.desk!.read?.() ?? null])
    )) };
  }));
  app.post("/api/access/desk", { bodyLimit: 640 * 1024 }, (req, reply) => respond(req, reply, async () => {
    const user = await memberPrincipal(req.headers.cookie);
    const b = body(req);
    const desk = serverModules().find(m => m.name === b.tool)?.desk;
    if (!desk || !user || user.id !== b.owner || desk.role !== user.role || req.headers["x-csrf-token"] !== user.csrf) {
      throw new AccessError(403, "forbidden", "权限已变动，请刷新后重试。");
    }
    return desk.save(b, user.id);
  }));
  app.get("/api/access/session", (req, reply) => respond(req, reply, () => session(req)));
  app.get("/api/access/bookmarks", (req, reply) => respond(req, reply, async () => {
    const { id } = await session(req);
    return (req.query as { keys?: string }).keys === "1" ? { owner: id, keys: await savedKeys(id) } : await savedList(id);
  }));
  app.post("/api/access/bookmarks", { bodyLimit: 1024 }, (req, reply) => respond(req, reply, async () => {
    const principal = await session(req);
    if (req.headers["x-csrf-token"] !== principal.csrf) throw new AccessError(403, "forbidden", "Session changed.");
    const b = body(req);
    return setBookmark(principal.id, b.key, b.saved);
  }));
  app.post("/api/access/login", { bodyLimit: 8 * 1024 }, (req, reply) => respond(req, reply, async () => {
    const b = body(req);
    const token = await loginMember(b.username, b.password, req.id);
    reply.header("Set-Cookie", cookie(MEMBER_COOKIE, token, SESSION_SECONDS, secure()));
    return { redirect: safeReturnPath(b.returnTo, { loginPath: "/login" }) };
  }));
  // What the sign-in page offers besides the password: DingTalk sign-in when the site has a DingTalk app.
  app.get("/api/access/options", async (_req, reply) => reply.header("Cache-Control", "no-store").send({ dingtalk: dingtalkLogin() }));
  // The sign-in page inside DingTalk posts the code DingTalk gave it; DingTalk says who it is.
  app.post("/api/access/dingtalk", { bodyLimit: 8 * 1024 }, (req, reply) => respond(req, reply, async () => {
    const b = body(req);
    if (typeof b.code !== "string" || !/^[!-~]{1,256}$/.test(b.code)) throw new AccessError(400, "invalid_request", "A DingTalk code is required.");
    if (!dingtalkLogin()) throw new AccessError(404, "not_found", "钉钉登录没有开启。");
    let user: { userId: string; name: string };
    try {
      user = await dingtalkUser(b.code);
    } catch (error) {
      if (!(error instanceof DingtalkRefused)) throw error;
      // DingTalk's own message names the cause (an expired code, a server address missing from the app's allowlist); it holds no credentials.
      req.log.warn({ errcode: error.errcode, err: error.message }, "dingtalk sign-in refused");
      throw new AccessError(401, "unauthorized", "钉钉身份验证没有通过。");
    }
    const token = await loginDingtalk(user, req.id);
    reply.header("Set-Cookie", cookie(MEMBER_COOKIE, token, SESSION_SECONDS, secure()));
    return { redirect: safeReturnPath(b.returnTo, { loginPath: "/login" }) };
  }));
  app.post("/api/access/logout", (req, reply) => respond(req, reply, async () => {
    if (!await memberPrincipal(req.headers.cookie)) throw new AccessError(401, "unauthorized", "Sign in first.");
    await logoutMember(req.headers.cookie, req.id);
    reply.header("Set-Cookie", cookie(MEMBER_COOKIE, "", 0, secure()));
    return { redirect: "/login" };
  }));

  app.get("/api/internal/monitor/status", (req, reply) => respond(req, reply, async () => {
    if (!await monitorAuthorized(req.headers.authorization)) throw new AccessError(401, "unauthorized", "Monitoring credential required.");
    return monitorStatus();
  }));
  app.post("/api/admin/monitor", { bodyLimit: 512 }, adminHandler((req, reply, admin) => respond(req, reply, async () => {
    const b = body(req);
    if (b.action === "create") return changeMonitor(true, null, `admin:${admin.userId}`);
    if (b.action === "revoke" && typeof b.created === "string") return changeMonitor(false, b.created, `admin:${admin.userId}`);
    throw new AccessError(400, "invalid_request", "请选择生成或撤销凭证。");
  })));
  const path = "/api/admin/access/members";
  app.get(path, adminHandler((req, reply) => respond(req, reply, async () => ({ rows: await listMembers(), monitor: await monitorCreated() }))));
  app.post(path, { bodyLimit: 8 * 1024 }, adminHandler((req, reply, admin) => respond(req, reply, async () => {
    const b = body(req);
    if (typeof b.username !== "string" || typeof b.password !== "string" || (b.name !== undefined && typeof b.name !== "string")) {
      throw new AccessError(400, "invalid_request", "Invalid member details.");
    }
    return { member: await createMember({ username: b.username, password: b.password, name: b.name }, `admin:${admin.userId}`, req.id) };
  })));
  app.post("/api/access/password", { bodyLimit: 8 * 1024 }, (req, reply) => respond(req, reply, async () => {
    const b = body(req);
    await changeOwnPassword(req.headers.cookie, b.current, b.next, req.id);
    reply.header("Set-Cookie", cookie(MEMBER_COOKIE, "", 0, secure()));
    return { redirect: "/login" };
  }));
  app.post(`${path}/:id/role`, adminHandler((req, reply, admin) => respond(req, reply, async () => ({
    member: await assignRole(Number((req.params as { id: string }).id), body(req).role, `admin:${admin.userId}`, req.id),
  }))));
  app.post(`${path}/:id/enable`, adminHandler((req, reply, admin) => respond(req, reply, async () => ({
    member: await changeMember(Number((req.params as { id: string }).id), { enable: true }, `admin:${admin.userId}`, req.id),
  }))));
  app.post(`${path}/:id/disable`, adminHandler((req, reply, admin) => respond(req, reply, async () => ({
    member: await changeMember(Number((req.params as { id: string }).id), { disable: true }, `admin:${admin.userId}`, req.id),
  }))));
  app.post(`${path}/:id/reset`, { bodyLimit: 8 * 1024 }, adminHandler((req, reply, admin) => respond(req, reply, async () => {
    const b = body(req);
    if (typeof b.password !== "string") throw new AccessError(400, "invalid_request", "A password is required.");
    return { member: await changeMember(Number((req.params as { id: string }).id), { password: b.password }, `admin:${admin.userId}`, req.id) };
  })));
}
