export type AclPrincipalType = "ALL_EMPLOYEES" | "DEPARTMENT" | "ROLE" | "USER";
export type AclPermission = "READ" | "MANAGE";
export type AclEffect = "ALLOW" | "DENY";

export interface ActiveUserIdentity {
  userId: string;
  organizationId: string;
  departmentIds: readonly string[];
  roleIds: readonly string[];
}

export interface ActiveKnowledgeSpace {
  id: string;
  organizationId: string;
  sagSourceId: string | null;
  visibility: "PUBLIC" | "RESTRICTED";
  aclVersion: number;
}

export interface SpaceAclEntry {
  spaceId: string;
  principalType: AclPrincipalType;
  principalId: string | null;
  permission: AclPermission;
  effect: AclEffect;
}

export interface AuthorizationSnapshot {
  identity: ActiveUserIdentity;
  spaces: readonly ActiveKnowledgeSpace[];
  entries: readonly SpaceAclEntry[];
}

export abstract class AclRepository {
  abstract loadByOidcSubject(subject: string): Promise<AuthorizationSnapshot | null>;
}
