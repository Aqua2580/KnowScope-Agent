import { ForbiddenException } from "@nestjs/common";

import {
  AclRepository,
  type AuthorizationSnapshot,
  type SpaceAclEntry,
} from "./acl.repository.js";
import { AuthorizationService, canReadSpace } from "./authorization.service.js";

class FakeAclRepository extends AclRepository {
  constructor(private readonly snapshot: AuthorizationSnapshot | null) {
    super();
  }

  async loadByOidcSubject(_subject: string): Promise<AuthorizationSnapshot | null> {
    return this.snapshot;
  }
}

const identity = {
  departmentIds: ["department-hr"],
  organizationId: "organization-nova",
  roleIds: ["role-employee"],
  userId: "user-hr",
};

const spaces = [
  {
    aclVersion: 2,
    id: "space-public",
    organizationId: identity.organizationId,
    sagSourceId: "source-public",
    visibility: "PUBLIC" as const,
  },
  {
    aclVersion: 5,
    id: "space-hr",
    organizationId: identity.organizationId,
    sagSourceId: "source-hr",
    visibility: "RESTRICTED" as const,
  },
  {
    aclVersion: 7,
    id: "space-finance",
    organizationId: identity.organizationId,
    sagSourceId: "source-finance",
    visibility: "RESTRICTED" as const,
  },
  {
    aclVersion: 9,
    id: "space-other-org",
    organizationId: "organization-other",
    sagSourceId: "source-other-org",
    visibility: "PUBLIC" as const,
  },
];

const entries: SpaceAclEntry[] = [
  {
    effect: "ALLOW",
    permission: "READ",
    principalId: "department-hr",
    principalType: "DEPARTMENT",
    spaceId: "space-hr",
  },
  {
    effect: "ALLOW",
    permission: "READ",
    principalId: "role-employee",
    principalType: "ROLE",
    spaceId: "space-finance",
  },
  {
    effect: "DENY",
    permission: "READ",
    principalId: "user-hr",
    principalType: "USER",
    spaceId: "space-finance",
  },
];

describe("AuthorizationService", () => {
  it("allows public and department spaces while deny overrides role allow", async () => {
    const service = new AuthorizationService(
      new FakeAclRepository({ entries, identity, spaces }),
    );

    await expect(service.resolveKnowledgeScope("keycloak-subject-hr")).resolves.toEqual({
      aclVersion: 5,
      allowedSourceIds: ["source-public", "source-hr"],
      allowedSpaceIds: ["space-public", "space-hr"],
      deniedDocumentIds: [],
      organizationId: identity.organizationId,
      userId: identity.userId,
    });
  });

  it("fails closed across organization boundaries even if a repository returns the row", () => {
    expect(canReadSpace(spaces[3]!, [], identity)).toBe(false);
  });

  it("rejects an authenticated but unprovisioned identity", async () => {
    const service = new AuthorizationService(new FakeAclRepository(null));
    await expect(service.resolveKnowledgeScope("unknown-subject")).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });
});
