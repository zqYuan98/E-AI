import "../../../tests/setup.ts";
import assert from "node:assert/strict";
import { test, after } from "node:test";
import { closeDb, sql } from "@aihot/backend/db";
import { defaults, type Area } from "../brief.ts";
import { areas, audience, changeArea, directory, readPreferences, savePreferences, type Reader } from "../backend/areas.ts";
import { sendBriefs } from "../backend/delivery.ts";
import { activity, edition, recentBriefs, record } from "../backend/editions.ts";
import { digest, personal, type Story } from "../backend/plan.ts";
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
