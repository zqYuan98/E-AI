import type { Channel, Directory } from "../brief.ts";

export interface Entry {
  key: string; cluster: string; kind: Channel; why?: string; line?: string; due?: string;
}
export interface Candidate extends Entry {
  sourceId?: string; detail?: string; mentions?: string; winner?: string; event?: string; watchOnly?: boolean;
  title: string; location: string; buyer?: string; at: Date; maybe?: boolean; tags?: string[];
}
export interface Supply {
  directory(): Promise<Omit<Directory, "fields">>;
  specialties: Record<string, string>;
  region: (location: string) => string | null;
  trackable?(key: string): Promise<boolean>;
  projects(now: Date): Promise<Candidate[]>;
  news(since: Date, includeMentions?: boolean): Promise<Candidate[]>;
  group(id: number, title: string, text: string, enabledAt?: string): Promise<void>;
  previous(id: number, keys: string[]): Promise<Set<string>>;
}
