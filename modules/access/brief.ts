import type { SourceChoice, RequestRow } from "./market.ts";
import type { BookmarkTarget } from "@aihot/contracts/access";

export const channels = { project: "投标商机", policy: "政策与申报", power: "电力资讯", research: "研究报告", ai: "AI 前沿" };
export type Channel = keyof typeof channels;
export type Area = {
  id: number; version: number; name: string; provinces: string[]; members: number[]; lines: string[]; kinds: Channel[];
  groupId: number | null; groupVersion?: string; personal: boolean; weekly: boolean; maybe: boolean; enabled: boolean;
};
export type Watch = {
  provinces: string[]; places: string[]; companies: string[]; competitors: string[]; keywords: string[]; exclude: string[]; sources: string[];
};
export const emptyWatch: Watch = { provinces: [], places: [], companies: [], competitors: [], keywords: [], exclude: [], sources: [] };
export type Preferences = {
  watch?: Watch;
  version: number; frequency: "inherit" | "daily" | "weekly" | "urgent" | "off";
  kinds: Channel[]; lines: string[]; fields: string[]; clients: string[]; muted: string[]; useSaved: boolean;
};
export const defaults: Preferences = { version: 0, frequency: "inherit", kinds: ["project", "policy", "power", "research"], lines: [], fields: [], clients: [], muted: [], useSaved: true };
export interface Person { id: number; name: string; linked: boolean; disabled: boolean }
export interface Directory { provinces: string[]; lines: string[]; fields: string[]; groups: { id: number; name: string; enabled: boolean; enabledAt: string }[] }
export interface Preview {
  groupVersion?: string; counts: number; projects: number; missing: number; recipients: string[]; unavailable: string[]; titles: string[]; period: string;
}
export interface Stats { total: number; sent: number; failed: number; unknown: number; opened: number; readers: number; follows: number; saved: number; paused: number }
export interface Overview extends Directory {
  areas: Area[]; people: Person[]; push: boolean; bot: boolean; stats: Stats;
  byArea: { id: number; sent: number; opened: number; readers: number }[];
  recent: { day: string; destination: string; state: string; problem: string; count: number; opens: number; slot: string }[];
}
export interface Subscription {
  provinces: string[]; sources: SourceChoice[]; requests: RequestRow[];
  owner: string; linked: boolean; bot: boolean; lines: string[]; fields: string[]; saved: string[];
  recent: { day: string; token: string; follows: number }[];
  areas: { name: string; personal: boolean; weekly: boolean; group: boolean }[]; settings: Preferences;
}
export interface Edition {
  owner: string; day: string; title: string; items: (BookmarkTarget & { cluster: string; kind: Channel; why?: string; line?: string; due?: string })[];
  following: string[]; muted: string[]; lines: string[];
}
