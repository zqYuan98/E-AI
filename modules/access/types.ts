import type { MemberRole } from "@aihot/contracts/access";
export const roles: Record<MemberRole, string> = { reader: "普通成员", business: "商务维护", editor: "资料编辑" };
/** Public member metadata. Credentials and session hashes never leave the backend. */
export interface Member {
  id: number;
  username: string;
  name: string;
  disabled: boolean;
  role: MemberRole;
  createdAt: string;
  updatedAt: string;
}

export interface CreateMember {
  username: string;
  name?: string;
  password: string;
}

export interface ResetMember {
  password: string;
}
