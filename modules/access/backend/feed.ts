import type { Channel, Directory } from "../brief.ts";

export interface Entry {
  key: string; cluster: string; kind: Channel; line?: string; due?: string;
}
export interface Candidate extends Entry {
  title: string; location: string; buyer?: string; at: Date; maybe?: boolean; tags?: string[];
}
export interface Supply {
  directory(): Promise<Omit<Directory, "fields">>;
  specialties: Record<string, string>;
  region: (location: string) => string | null;
  projects(now: Date): Promise<Candidate[]>;
  news(since: Date): Promise<Candidate[]>;
  group(id: number, title: string, text: string, enabledAt?: string): Promise<void>;
  previous(id: number, keys: string[]): Promise<Set<string>>;
}
