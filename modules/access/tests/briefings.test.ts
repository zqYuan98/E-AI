import "../../../tests/setup.ts";
import assert from "node:assert/strict";
import { test, after } from "node:test";
import { closeDb, sql } from "@aihot/backend/db";
import { assignments, advance, deals } from "../backend/pipeline.ts";
import { propose, requests, reviewSource, sourceChoices, withdraw } from "../backend/resources.ts";
import { emptyWatch, defaults, type Area } from "../brief.ts";
import { areas, audience, changeArea, directory, readPreferences, savePreferences, type Reader } from "../backend/areas.ts";
import { sendBriefs } from "../backend/delivery.ts";
import { activity, edition, recentBriefs, record } from "../backend/editions.ts";
import { digest, matches, personal, type Story } from "../backend/plan.ts";
import type { Supply } from "../backend/feed.ts";

after(closeDb);

const today = new Date(Date.now() + 86400000);
const region: Area = { id: 0, version: 0, name: "安徽", provinces: ["安徽"], members: [1], lines: [], kinds: ["project","power"],
  groupId: 8, personal: true, weekly: false, maybe: false, enabled: true };
const story: Story = { key: "opportunity:12", cluster: "notice1", kind: "project", line: "运检", title: "合肥巡检", buyer: "合肥供电",
  at: today, location: "安徽", province: "安徽", due: new Date(+today + 86400000).toISOString() };
const direct: string[][] = [];
const group: string[] = [];
const sender = async (userid: string, title: string, text: string) => { direct.push([userid, title, text]); };
const initialGroup = "2020-01-01T00:00:00Z";
const supply: Supply = {
  directory: async () => ({ provinces: ["安徽","陕西"], lines: ["运检","数字化"], groups: [{ id: 8, name: "安徽群", enabled: true, enabledAt: initialGroup }] }),
  specialties: { grid: "配网" }, region: text => text === "全国" ? null : text,
  projects: async () => [story, { ...story, key: "opportunity:13", title: "标包二" },
    { ...story, key: "opportunity:14", cluster: "notice1", location: "陕西", title: "陕西项目" },
    { ...story, key: "opportunity:15", cluster: "notice3", location: "全国", title: "全国项目" },
    { ...story, key: "opportunity:16", cluster: "notice4", maybe: true, title: "未确认项目" },
    { ...story, key: "opportunity:17", cluster: "notice5", at: new Date(+today - 2*86400000), title: "启用前项目" }],
  news: async () => [],
  group: async (_id, _title, text) => { group.push(text); },
  previous: async () => new Set(),
};
const save = (area: Area, confirm = true) => changeArea({ action: "save", reason: "测试配置", area, confirm, groupVersion: initialGroup }, supply, "admin:1");

test("订阅按归属和专业过滤，临期只提醒负责人，暂停和周报生效", () => {
  const reader: Reader = { id: 1, userid: "test-id", name: "甲", version: 0, preferences: null, saved: ["配网"], settings: defaults, updated_at: null };
  const rule = { ...region, since: new Date(+today - 1000) };
  const stories: Story[] = [story, { ...story, province: "陕西", tags: ["配网"], kind: "power" }, { ...story, kind: "power", tags: ["其他"] }];
  const pick = (settings: Reader["settings"], slot: "morning" | "urgent" = "morning") =>
    personal({ ...reader, settings }, [rule], stories, slot, today);
  assert.deepEqual(pick(defaults), [story]);
  const prior = { ...reader, settings: { ...defaults, clients: ["合肥供电"], frequency: "daily" as const } };
  assert.deepEqual(personal(prior, [], [story], "morning", today), [], "只看这些客户不能把旧订阅扩大到片区外");
  const watched = { ...prior, settings: { ...prior.settings, watch: { ...emptyWatch, companies: ["合肥供电"] } } };
  assert.deepEqual(personal(watched, [], [story], "morning", today), [story]);
  const pending = { ...watched, watch_since: new Date(+today + 1) };
  assert.deepEqual(personal(pending, [], [story], "morning", today), []);
  assert.deepEqual(personal(pending, [rule], [story], "morning", today), [story]);
  const unavailable = new Map([[story.key, { stage: "claimed" as const, member: 3, reachable: false }]]);
  assert.deepEqual(personal(reader, [rule], [story], "urgent", today, false, unavailable), [story]);
  assert.deepEqual(personal(reader, [], [story], "urgent", today, false, unavailable), []);
  assert.deepEqual(personal(reader, [rule], [story], "urgent", today, false,
    new Map([[story.key, { stage: "bid", member: 3, reachable: false }]])), []);
  assert.deepEqual(pick({ ...defaults, frequency: "daily", clients: ["西安"] }), [stories[1]]);
  assert.deepEqual(pick({ ...defaults, muted: ["运检"] }), []);
  assert.deepEqual(pick({ ...defaults, frequency: "urgent", muted: ["运检"] }, "urgent"), [story]);
  assert.deepEqual(pick({ ...defaults, frequency: "off" }, "urgent"), []);
  const weekly = { ...reader, settings: { ...defaults, frequency: "weekly" as const } };
  const monday = new Date("2026-12-14T00:30:00Z");
  const mondayItem = { ...story, at: monday };
  const scope = [{ ...rule, weekly: true, since: monday }];
  assert.deepEqual(personal(weekly, scope, [mondayItem], "morning", monday), [mondayItem]);
  assert.deepEqual(personal(weekly, scope, [mondayItem], "morning", new Date(+monday+86400000)), []);
  assert.doesNotMatch(digest("测试", [{ ...story, title: "[@all](bad)" }], "ok"), /@|\(bad\)/);
});

test("片区从启用起生效，分群合并标包和跨片区私信，跟进与打开按账号隔离", async () => {
  await sql`INSERT INTO access_members(id,username,display_name,password_hash) VALUES (1,'test1','甲','none'),(2,'test2','乙','none')`;
  await sql`INSERT INTO access_dingtalk_users(userid,member_id) VALUES ('u1',1),('u2',2)`;
  await assert.rejects(save({ ...region, provinces: [] }), /省份/);
  await assert.rejects(save(region, false), /确认/);
  const ah = await save(region);
  await assert.rejects(save({ ...region, groupId: null, name: "皖" }), /重叠/);
  await assert.rejects(save({ ...region, provinces: ["陕西"], name: "西北" }), /绑定/);
  await save({ ...region, provinces: ["陕西"], name: "西北", groupId: null, members: [1,2] });
  await assert.rejects(save({ ...region, id: ah.id }), /修改/);
  const d = await directory(supply);
  assert.throws(() => readPreferences({ ...defaults, lines: ["不存在"] }, d), /业务方向/);
  await savePreferences(1, { ...defaults, muted: ["数字化"] });
  const [first] = await audience(supply, 1);
  assert.ok(first!.updated_at! < new Date(+today - 2 * 86400000), "初次减少某个方向不清掉其他待发项目");
  const paused = await savePreferences(2, { ...defaults, frequency: "off" });
  await assert.rejects(savePreferences(2, defaults), /修改/);
  process.env.DINGTALK_PUSH_ENABLED = "false";
  assert.deepEqual(await sendBriefs(supply, today, "morning", sender), { skipped: "disabled" });
  process.env.DINGTALK_PUSH_ENABLED = "true"; // Both transports are local arrays.
  await sendBriefs(supply, today, "morning", sender);
  await sendBriefs(supply, today, "morning", sender);
  assert.equal(group.length, 1);
  assert.match(group[0]!, /1 条更新，涉及 2 个项目/);
  assert.doesNotMatch(group[0]!, /陕西|全国|未确认|启用前/);
  assert.equal(direct.length, 1);
  assert.equal(direct[0]![0], "u1");
  assert.match(direct[0]![2]!, /陕西项目/);
  assert.doesNotMatch(direct[0]![2]!, /合肥/);
  const [personal] = await sql`SELECT token FROM access_brief_deliveries WHERE destination='member:1'`;
  const token: string = personal!.token;
  await assert.rejects(edition(token, "member:2", []), /不属于/);
  await assert.rejects(record(token, 2, { action: "open" }), /不属于/);
  await record(token, 1, { action: "open" });
  await record(token, 1, { action: "open" });
  const key = "opportunity:14";
  await assert.rejects(record(token, 1, { action: "follow", key: "opportunity:12", on: true }), /不属于/);
  await record(token, 1, { action: "follow", key, on: true });
  await record(token, 1, { action: "follow", key, on: true });
  assert.deepEqual((await edition(token, "member:1", [])).following, [key]);
  assert.equal((await recentBriefs(1))[0]!.follows, 1);
  assert.equal((await recentBriefs(2)).length, 0);
  await sql`INSERT INTO access_bookmarks(owner,target) VALUES ('member:1',${key})`;
  const { stats } = await activity(today);
  assert.deepEqual({ ...stats }, { total: 2, sent: 2, failed: 0, unknown: 0, opened: 1, readers: 1, follows: 1, saved: 1, paused: 1 });
  await record(token, 1, { action: "follow", key, on: false });
  assert.equal((await activity(today)).stats.follows, 0);
  await sendBriefs(supply, today, "urgent", sender);
  assert.equal(direct.length, 2);
  assert.match(direct[1]![2]!, /合肥/);
  assert.doesNotMatch(direct[1]![2]!, /陕西/);
  await savePreferences(2, { ...paused, frequency: "inherit" });
  await sql`UPDATE access_members SET disabled=true WHERE id=2`;
  assert.equal((await audience(supply)).length, 1);
  const another = { ...supply, projects: async () => [{ ...story, key: "opportunity:90", cluster: "more", location: "陕西" }] };
  const next = new Date(+today + 24*3600000);
  await sendBriefs(another, next, "morning", async () => { throw new Error("unknown"); });
  await sendBriefs(another, new Date(+next + 86400000), "morning", sender);
  assert.equal((await activity(next)).stats.unknown, 1);
  assert.equal(direct.length, 2);
  const prior = (await areas())[0]!;
  await save({ ...prior, name: "安徽片区", members: [1] });
  const updated = (await areas())[0]!;
  assert.equal(+updated.since, +prior.since);
  const moved: Supply = { ...supply, directory: async () => ({ ...await supply.directory(),
    groups: [{ id: 8, name: "变化后", enabled: true, enabledAt: "2021-01-01T00:00:00Z" }] }) };
  await assert.rejects(changeArea({ action: "save", reason: "过期预览", area: updated,
    confirm: true, groupVersion: initialGroup }, moved, "admin:1"), /重新预览/);
  const check = await sendBriefs(moved, new Date(+next+86400000), "morning", sender);
  assert.ok("groupChanged" in check && check.groupChanged === 1);
  assert.equal(group.length, 1);
  await assert.rejects(changeArea({ action: "delete", id: ah.id, version: 2, reason: "测试" }, supply, "admin:1"), /先停用/);
  await changeArea({ action: "pause", id: ah.id, version: 2, reason: "测试" }, supply, "admin:1");
  assert.equal((await areas())[0]!.enabled, false);
});

test("地市和竞对单独匹配，候选与中标明确区分，不扩大群与临期范围", async () => {
  const watch = { ...emptyWatch, provinces: ["安徽"], places: ["合肥"], keywords: ["AI"], competitors: ["甲方科技"], exclude: ["物业"], sources: ["sample"] };
  const catalog = await directory(supply);
  const p = readPreferences({ ...defaults, watch, frequency: "daily" }, catalog, ["sample"]);
  const reader: Reader = { id: 4, name: "丁", version: 0, settings: p, userid: "ding", preferences: p, saved: [], updated_at: null };
  const project = { ...story, title: "合肥ＡＩ调度", location: "合肥肥西" };
  const award: Story = { key: "item:12", cluster: "item:12", title: "合肥变电站中标公告", province: "安徽", kind: "power",
    watchOnly: true, location: "安徽", at: today, winner: "甲方科技有限公司", event: "中标结果" };
  const extra = (id: string, changes: Partial<Story>) => ({ ...award, key: "item:" + id, cluster: id, ...changes });
  const rows = [project, { ...project, key: "opportunity:21", title: "合肥AI物业" }, { ...project, key: "opportunity:22", province: "陕西" },
    { ...project, key: "opportunity:23", maybe: true }, award, extra("candidate", { event: "候选人公示" }),
    extra("unclear", { winner: "", title: "甲方科技 合肥中标公示" }), extra("source", { sourceId: "sample", winner: "" })];
  assert.deepEqual(personal(reader, [], rows, "morning", today).map(r => r.why ?? r.key),
    [project.key, "竞对中标结果", "竞对候选人公示", "公告提及竞对", "关注信源"]);
  const mail = extra("mail", { winner: "", title: "合肥采购公告", detail: "E-mail: Shanghai Hainan", mentions: "AI 物业 甲方科技" });
  assert.deepEqual(personal(reader, [], [mail], "morning", today).map(r => r.why), ["公告提及竞对"]);
  assert.deepEqual(personal(reader, [], [{ ...mail, mentions: "AI" }], "morning", today), []);
  assert.equal(matches(region, award), false);
  assert.deepEqual(personal(reader, [], rows, "urgent", today), []);
  assert.deepEqual(personal({ ...reader, settings: { ...p, frequency: "inherit" } }, [], rows, "morning", today), []);
  assert.throws(() => readPreferences(p, catalog), /信源/);
  assert.throws(() => readPreferences({ ...p, watch: { ...watch, competitors: ["公司"] } }, catalog), /竞争对手/);
  const claimed = new Map([[project.key, { member: reader.id, stage: "claimed" as const }]]);
  assert.deepEqual(personal(reader, [], rows, "urgent", today, false, claimed), [project]);
  assert.deepEqual(personal({ ...reader, settings: { ...p, frequency: "off" } }, [], rows, "urgent", today, false, claimed), []);
  const closed = new Map([[project.key, { member: reader.id, stage: "won" as const }]]);
  assert.deepEqual(personal(reader, [], [project], "morning", today, false, closed), []);
  assert.deepEqual(personal(reader, [], [project], "urgent", today, false, closed), []);
  const company = { ...p, watch: { ...emptyWatch, companies: ["合肥供电"] } };
  const customer = extra("customer", { title: "合肥供电投资计划", event: "招标计划" });
  assert.equal(personal({ ...reader, settings: company }, [], [customer], "morning", today)[0]?.why, "客户招标计划");
  assert.equal(personal({ ...reader, settings: company }, [], [{ ...award, detail: "投标人包含合肥供电" }], "morning", today)[0]?.why, "公告提及客户");
});

test("修改监控条件保留原片区未送内容的起点，新增匹配从修改后开始", async () => {
  await sql`INSERT INTO access_members(id,username,display_name,password_hash) VALUES (40,'sample40','甲','none')`;
  const original = await savePreferences(40, defaults);
  const [before] = await audience(supply,40);
  await savePreferences(40, { ...original, watch: { ...emptyWatch, exclude: ["物业"] } });
  const [after] = await audience(supply,40);
  assert.deepEqual(after!.updated_at, before!.updated_at);
  assert.ok(after!.watch_since! > after!.updated_at!);
});

test("信源申请不发起采集，撤回按成员隔离，审核只可绑定启用的信源", async () => {
  await sql`INSERT INTO access_members(id,username,display_name,password_hash) VALUES (41,'sample41','甲','none'),(42,'sample42','乙','none')`;
  await sql`INSERT INTO sources(id,name,kind,tier,participation_mode) VALUES ('market-check','测试电力','web_list','T1','editorial')`;
  const p = { name: "电力资讯", address: "https://www.example.org/feed/" };
  for (const address of ["http://127.0.0.1", "http://localhost", "file:///draft", "https://example.org/?token=x"]) {
    await assert.rejects(propose(41, { ...p, address }));
  }
  const wechat = await propose(42, { ...p, address: "https://mp.weixin.qq.com/s?__biz=MzA5NA==&mid=123&idx=1&sn=abcd" });
  await withdraw(42, wechat.id);
  const { id } = await propose(41, p);
  await assert.rejects(propose(41, p), /已提交/);
  await assert.rejects(withdraw(42, id), /变化/);
  assert.deepEqual((await requests(42)).map(r => r.state), ["withdrawn"]);
  assert.equal((await requests(41))[0]?.address, p.address);
  const review = { action: "approve", id, source: "market-check", reason: "已核实" };
  await assert.rejects(reviewSource({ ...review, source: "not-found" }, "admin:1"), /信源/);
  await reviewSource(review, "admin:1");
  assert.equal((await requests(41))[0]?.sourceId, "market-check");
  await assert.rejects(reviewSource(review, "admin:1"), /已处理/);
  assert.ok((await sourceChoices()).some(s => s.id === review.source));
  const later = await propose(42, p);
  await withdraw(42, later.id);
  assert.equal((await requests()).length, 0);
});

test("同一标包并发认领只有一人成功，备注隔离，释放、重新认领、投标和撤销均可追溯", async () => {
  await sql`INSERT INTO access_members(id,username,display_name,password_hash) VALUES (51,'member51','甲','none'),(52,'member52','乙','none')`;
  const target = "opportunity:550";
  const s = { ...supply, trackable: async (key: string) => key === target };
  const change = (id: number, revision: number, stage: string, note = "") => advance(s, id, { target, revision, stage, note });
  await assert.rejects(advance(s, 51, { target: "opportunity:551", revision: 0, stage: "claimed" }), /不可认领/);
  const result = await Promise.allSettled([change(51,0,"claimed"), change(52,0,"claimed")]);
  assert.equal(result.filter(r => r.status === "fulfilled").length, 1);
  const a = result[0]!.status === "fulfilled" ? 51 : 52;
  const b = a === 51 ? 52 : 51;
  await assert.rejects(change(b,1,"following"), /负责人/);
  await assert.rejects(change(a,1,"won"), /下一步/);
  await change(a,1,"following","沟通记录");
  const seen = (await deals(s,b,target))[0]!;
  assert.equal(seen.current?.note, "");
  assert.deepEqual(seen.history, []);
  await advance(s,null,{ target, revision: 2, stage: "released", note: "转交项目" },"admin:1");
  await change(b,3,"claimed");
  await change(b,4,"bid");
  await change(b,5,"lost");
  await change(b,6,"bid");
  await change(b,7,"won");
  assert.equal((await assignments([target])).get(target)?.stage, "won");
  assert.equal((await deals(s,b))[0]!.history.length,5);
  assert.equal((await deals(s))[0]!.history.length,8);
  const oldOwner = (await deals(s,a))[0]!;
  assert.equal(oldOwner.mine, false);
  assert.deepEqual(oldOwner.history.map(h => h.note).filter(Boolean), ["沟通记录"]);
  assert.equal((await assignments([target])).get(target)?.reachable, false);
});
