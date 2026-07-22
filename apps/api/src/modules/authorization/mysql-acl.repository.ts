import { Injectable, OnModuleDestroy } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { createPool, type Pool, type RowDataPacket } from "mysql2/promise";

import {
  AclRepository,
  type ActiveKnowledgeSpace,
  type ActiveUserIdentity,
  type AuthorizationSnapshot,
  type SpaceAclEntry,
} from "./acl.repository.js";

interface UserRow extends RowDataPacket {
  user_id: string;
  organization_id: string;
}

interface IdRow extends RowDataPacket {
  id: string;
}

interface SpaceRow extends RowDataPacket {
  id: string;
  organization_id: string;
  sag_source_id: string | null;
  visibility: "PUBLIC" | "RESTRICTED";
  acl_version: number | string;
}

interface AclRow extends RowDataPacket {
  space_id: string;
  principal_type: SpaceAclEntry["principalType"];
  principal_id: string | null;
  permission: SpaceAclEntry["permission"];
  effect: SpaceAclEntry["effect"];
}

@Injectable()
export class MysqlAclRepository extends AclRepository implements OnModuleDestroy {
  private readonly pool: Pool;

  constructor(config: ConfigService) {
    super();
    this.pool = createPool({
      enableKeepAlive: true,
      maxIdle: 4,
      queueLimit: 0,
      uri: config.getOrThrow<string>("DATABASE_URL"),
      waitForConnections: true,
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }

  async loadByOidcSubject(subject: string): Promise<AuthorizationSnapshot | null> {
    const connection = await this.pool.getConnection();
    try {
      await connection.beginTransaction();
      const [users] = await connection.execute<UserRow[]>(
        `SELECT u.id AS user_id, u.organization_id
           FROM users u
           JOIN organizations o ON o.id = u.organization_id AND o.status = 'ACTIVE'
          WHERE u.oidc_subject = ? AND u.status = 'ACTIVE'
          LIMIT 1`,
        [subject],
      );
      const user = users[0];
      if (!user) {
        await connection.commit();
        return null;
      }

      const [departments] = await connection.execute<IdRow[]>(
        `SELECT dm.department_id AS id
           FROM department_memberships dm
           JOIN departments d ON d.id = dm.department_id
          WHERE dm.user_id = ?
            AND d.organization_id = ?
            AND d.status = 'ACTIVE'`,
        [user.user_id, user.organization_id],
      );
      const [roles] = await connection.execute<IdRow[]>(
        `SELECT ur.role_id AS id
           FROM user_roles ur
           JOIN roles r ON r.id = ur.role_id
          WHERE ur.user_id = ? AND r.organization_id = ?`,
        [user.user_id, user.organization_id],
      );
      const [spaceRows] = await connection.execute<SpaceRow[]>(
        `SELECT id, organization_id, sag_source_id, visibility, acl_version
           FROM knowledge_spaces
          WHERE organization_id = ? AND status = 'ACTIVE'
          ORDER BY id`,
        [user.organization_id],
      );

      let aclRows: AclRow[] = [];
      if (spaceRows.length > 0) {
        const placeholders = spaceRows.map(() => "?").join(", ");
        const [rows] = await connection.execute<AclRow[]>(
          `SELECT space_id, principal_type, principal_id, permission, effect
             FROM space_acl_entries
            WHERE space_id IN (${placeholders})
            ORDER BY space_id, id`,
          spaceRows.map((space) => space.id),
        );
        aclRows = rows;
      }
      await connection.commit();

      const identity: ActiveUserIdentity = {
        departmentIds: departments.map((row) => row.id),
        organizationId: user.organization_id,
        roleIds: roles.map((row) => row.id),
        userId: user.user_id,
      };
      const spaces: ActiveKnowledgeSpace[] = spaceRows.map((row) => ({
        aclVersion: Number(row.acl_version),
        id: row.id,
        organizationId: row.organization_id,
        sagSourceId: row.sag_source_id,
        visibility: row.visibility,
      }));
      const entries: SpaceAclEntry[] = aclRows.map((row) => ({
        effect: row.effect,
        permission: row.permission,
        principalId: row.principal_id,
        principalType: row.principal_type,
        spaceId: row.space_id,
      }));
      return { entries, identity, spaces };
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }
}
