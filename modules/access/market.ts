export type SourceChoice = { id: string; name: string };
export type RequestRow = {
  id: number; name: string; address: string; state: "pending" | "approved" | "rejected" | "withdrawn";
  sourceId: string | null; reason: string; author?: string; created: string;
};
export const stages = { claimed: "已认领", following: "跟进中", bid: "已投标", won: "已中标", lost: "未中标", released: "已释放" };
export type Stage = keyof typeof stages;
export interface Progress {
  stage: Stage; revision: number; at: string; note: string; name: string;
}
export type Deal = {
  target: string; title: string; href?: string; mine: boolean; available: boolean;
  current: Progress | null; history: Progress[]; disabled: boolean;
};
export interface Desk { owner: string; linked: boolean; deals: Deal[]; focused: string | null }
export interface MarketAdmin { sources: SourceChoice[]; requests: RequestRow[]; deals: Deal[] }
export interface MatchPreview {
  count: number; projects: number; items: { key: string; title: string; href: string; why: string }[];
}
export const nextStages: Record<Stage, Stage[]> = {
  claimed: ["following", "bid", "released"], following: ["following", "bid", "released"],
  bid: ["won", "lost", "following"], won: ["bid"], lost: ["bid"], released: ["claimed"],
};
