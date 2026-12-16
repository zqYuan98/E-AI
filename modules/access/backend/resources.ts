import { isIP } from "node:net";
import { sql } from "@aihot/backend/db";
import { audit, Conflict } from "@aihot/backend/audit";
import { AccessError } from "./members.ts";
import { bad } from "./areas.ts";
import type { RequestRow, SourceChoice } from "../market.ts";

export async function sourceChoices() {
  return sql<SourceChoice[]>`SELECT id,name FROM sources WHERE enabled AND participation_mode='editorial' ORDER BY name,id`;
}

export async function requests(member?: number) {
  return sql<RequestRow[]>`SELECT r.id, r.name, r.address, r.source_id AS "sourceId", r.reason, r.state, r.created_at AS created,
    m.display_name AS author FROM access_source_requests r JOIN access_members m ON m.id=r.member_id
    WHERE ${member ? sql`r.member_id=${member}` : sql`r.state='pending'`} ORDER BY r.created_at DESC ${member ? sql`LIMIT 50` : sql``}`;
}

// A submission is just a proposal. No DNS, HTTP, credentials or collector configuration from members.
function address(raw: unknown) {
  if (typeof raw === "string" && /^https?:\/\//i.test(raw) && raw.length <= 600 && !/[\s\\]/.test(raw)) {
    let url: URL;
    try { url = new URL(raw); } catch { throw bad("请填写有效的公开网址。"); }
    const host = url.hostname.replace(/\.$/, "");
    if (!url.username && !url.password && !url.hash && (!url.port || ["8080","8443"].includes(url.port)) && !isIP(host) && !host.includes(":") && host.includes(".") &&
      !/\.(localhost|local|lan|internal|home|intranet)$/.test(host) &&
      [...url.searchParams].every(([key,value]) =>
        (/^(id|channel|channelid|category|page|type|column|cat|list|classid|colid)$/i.test(key) && /^[\w-]{1,40}$/.test(value)) ||
        (host === "mp.weixin.qq.com" && url.pathname === "/s" &&
          (/^(__biz|mid|idx|sn)$/.test(key) && /^[\w+-]{1,80}={0,2}$/.test(value))))) {
      url.searchParams.sort();
      return url.href;
    }
  }
  throw bad("请填官网栏目、公开列表或 RSS 地址，去掉登录信息、签名和多余参数。");
}
export async function propose(member: number, b: Record<string, unknown>) {
  const name = typeof b.name === "string" ? b.name.trim() : "";
  if (!name || name.length > 80 || /[\x00-\x1f]/.test(name)) throw bad("请填写 1 至 80 字的来源名称。");
  const url = address(b.address);
  return sql.begin(async tx => {
    await tx`SELECT id FROM access_members WHERE id=${member} FOR UPDATE`;
    const [limits] = await tx`SELECT count(*) FILTER(WHERE state='pending') AS pending,
      count(*) FILTER(WHERE created_at > now()-interval '24 hours') AS recent
      FROM access_source_requests WHERE member_id=${member}`;
    if (Number(limits!.pending) >= 10 || Number(limits!.recent) >= 5) throw new AccessError(429, "too_many_requests", "每人 24 小时最多提交 5 条，待审核最多 10 条。");
    const [row] = await tx`INSERT INTO access_source_requests(member_id,name,address) VALUES(${member},${name},${url})
      ON CONFLICT DO NOTHING RETURNING id`;
    if (!row) throw new Conflict("这个来源已提交，正在等待审核。");
    return { id: row.id };
  });
}

function requestId(id: unknown) {
  if (typeof id !== "number" || !Number.isSafeInteger(id) || id < 1 || id > 2147483647) throw bad("申请编号无效。");
  return id;
}
export async function withdraw(member: number, id: unknown) {
  const [r] = await sql`UPDATE access_source_requests SET state='withdrawn',reviewed_at=now()
    WHERE id=${requestId(id)} AND member_id=${member} AND state='pending' RETURNING id`;
  if (!r) throw new Conflict("申请状态已变化，请刷新后查看。");
  return { ok: true };
}

export async function reviewSource(b: Record<string, unknown>, actor: string) {
  const id = requestId(b.id);
  const reason = typeof b.reason === "string" ? b.reason.trim().slice(0,300) : "";
  if (!reason) throw bad("请填写给申请人的处理说明。");
  const source = b.action === "approve" && typeof b.source === "string" && b.source ? b.source : null;
  if (!source && b.action !== "reject") throw bad("请先完成信源配置，再选择已接入的信源。");
  return sql.begin(async tx => {
    if (source) {
      const [s] = await tx`SELECT id FROM sources WHERE id=${source} AND enabled AND participation_mode='editorial' FOR SHARE`;
      if (!s) throw bad("请选择已启用、可在站内阅读的信源。");
    }
    const [row] = await tx`UPDATE access_source_requests SET state=${source ? "approved" : "rejected"},
      source_id=${source}, reason=${reason},reviewed_at=now() WHERE id=${id} AND state='pending' RETURNING id`;
    if (!row) throw new Conflict("这条申请已处理或已撤回。");
    await audit(actor, "access.resource." + b.action, "request:" + id, reason, "pending", { source }, { db: tx });
    return { ok: true };
  });
}
