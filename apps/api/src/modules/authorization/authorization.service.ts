import { ForbiddenException, Injectable } from "@nestjs/common";
import type { AuthorizationScope } from "@enterprise-qa/contracts";

import {
  AclRepository,
  type ActiveKnowledgeSpace,
  type ActiveUserIdentity,
  type SpaceAclEntry,
} from "./acl.repository.js";

function matchesPrincipal(entry: SpaceAclEntry, identity: ActiveUserIdentity): boolean {
  switch (entry.principalType) {
    case "ALL_EMPLOYEES":
      return entry.principalId === null;
    case "USER":
      return entry.principalId === identity.userId;
    case "DEPARTMENT":
      return entry.principalId !== null && identity.departmentIds.includes(entry.principalId);
    case "ROLE":
      return entry.principalId !== null && identity.roleIds.includes(entry.principalId);
  }
}

export function canReadSpace(
  space: ActiveKnowledgeSpace,
  entries: readonly SpaceAclEntry[],
  identity: ActiveUserIdentity,
): boolean {
  if (space.organizationId !== identity.organizationId) return false;
  const matching = entries.filter(
    (entry) => entry.spaceId === space.id && matchesPrincipal(entry, identity),
  );
  if (matching.some((entry) => entry.permission === "READ" && entry.effect === "DENY")) {
    return false;
  }
  if (space.visibility === "PUBLIC") return true;
  return matching.some(
    (entry) => entry.effect === "ALLOW" && ["READ", "MANAGE"].includes(entry.permission),
  );
}

@Injectable()
export class AuthorizationService {
  constructor(private readonly repository: AclRepository) {}

  async resolveKnowledgeScope(oidcSubject: string): Promise<AuthorizationScope> {
    const snapshot = await this.repository.loadByOidcSubject(oidcSubject);
    if (!snapshot) {
      throw new ForbiddenException("Authenticated identity is not provisioned in this organization");
    }

    const allowedSpaces = snapshot.spaces.filter(
      (space) =>
        Boolean(space.sagSourceId) && canReadSpace(space, snapshot.entries, snapshot.identity),
    );
    return {
      aclVersion: allowedSpaces.reduce(
        (latest, space) => Math.max(latest, space.aclVersion),
        0,
      ),
      allowedSourceIds: [...new Set(allowedSpaces.flatMap((space) => space.sagSourceId ?? []))],
      allowedSpaceIds: allowedSpaces.map((space) => space.id),
      deniedDocumentIds: [],
      organizationId: snapshot.identity.organizationId,
      userId: snapshot.identity.userId,
    };
  }
}
