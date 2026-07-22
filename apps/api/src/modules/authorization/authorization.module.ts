import { Module } from "@nestjs/common";

import { AclRepository } from "./acl.repository.js";
import { AuthorizationService } from "./authorization.service.js";
import { MysqlAclRepository } from "./mysql-acl.repository.js";

@Module({
  providers: [
    AuthorizationService,
    MysqlAclRepository,
    { provide: AclRepository, useExisting: MysqlAclRepository },
  ],
  exports: [AuthorizationService],
})
export class AuthorizationModule {}
