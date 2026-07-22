import { Type } from "class-transformer";
import {
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
  ValidateNested,
} from "class-validator";

export class CreateKnowledgeSpaceDto {
  @IsString()
  @Matches(/^[a-z][a-z0-9-]{2,63}$/)
  code!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(255)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string;

  @IsOptional()
  @IsUUID()
  departmentId?: string;

  @IsIn(["PUBLIC", "RESTRICTED"])
  visibility!: "PUBLIC" | "RESTRICTED";
}

export class UpdateKnowledgeSpaceDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(255)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string | null;

  @IsOptional()
  @IsUUID()
  departmentId?: string | null;

  @IsOptional()
  @IsIn(["PUBLIC", "RESTRICTED"])
  visibility?: "PUBLIC" | "RESTRICTED";

  @IsOptional()
  @IsIn(["ACTIVE", "ARCHIVED"])
  status?: "ACTIVE" | "ARCHIVED";
}

export class UploadKnowledgeDocumentDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(500)
  title?: string;

  @IsOptional()
  @IsIn(["PUBLIC", "INTERNAL", "CONFIDENTIAL"])
  classification?: "PUBLIC" | "INTERNAL" | "CONFIDENTIAL";
}

export class KnowledgeAclEntryDto {
  @IsIn(["ALL_EMPLOYEES", "DEPARTMENT", "ROLE", "USER"])
  principalType!: "ALL_EMPLOYEES" | "DEPARTMENT" | "ROLE" | "USER";

  @IsOptional()
  @IsUUID()
  principalId?: string | null;

  @IsIn(["READ", "MANAGE"])
  permission!: "READ" | "MANAGE";

  @IsIn(["ALLOW", "DENY"])
  effect!: "ALLOW" | "DENY";
}

export class ReplaceKnowledgeAclDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => KnowledgeAclEntryDto)
  entries!: KnowledgeAclEntryDto[];
}
