import {
  Body,
  BadRequestException,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiTags,
} from "@nestjs/swagger";
import type {
  KnowledgeAclEntry,
  KnowledgeAdminOverview,
  KnowledgeDocumentSummary,
  KnowledgeSpaceSummary,
} from "@enterprise-qa/contracts";

import { CurrentPrincipal } from "../auth/current-principal.decorator.js";
import type { AuthenticatedPrincipal } from "../auth/auth.types.js";
import { OidcAuthGuard } from "../auth/oidc-auth.guard.js";
import {
  CreateKnowledgeSpaceDto,
  ReplaceKnowledgeAclDto,
  UpdateKnowledgeSpaceDto,
  UploadKnowledgeDocumentDto,
} from "./knowledge-management.dto.js";
import { KnowledgeManagementService } from "./knowledge-management.service.js";
import type { UploadedKnowledgeFile } from "./text-extraction.service.js";

@ApiTags("knowledge-admin")
@ApiBearerAuth()
@UseGuards(OidcAuthGuard)
@Controller("admin/knowledge")
export class KnowledgeManagementController {
  constructor(private readonly service: KnowledgeManagementService) {}

  @Get("overview")
  @ApiOperation({ summary: "List the current organization's knowledge spaces and metrics" })
  overview(@CurrentPrincipal() principal: AuthenticatedPrincipal): Promise<KnowledgeAdminOverview> {
    return this.service.overview(principal.subject);
  }

  @Post("spaces")
  createSpace(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body() input: CreateKnowledgeSpaceDto,
  ): Promise<KnowledgeSpaceSummary> {
    return this.service.createSpace(principal.subject, input);
  }

  @Patch("spaces/:spaceId")
  updateSpace(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param("spaceId", ParseUUIDPipe) spaceId: string,
    @Body() input: UpdateKnowledgeSpaceDto,
  ): Promise<KnowledgeSpaceSummary> {
    return this.service.updateSpace(principal.subject, spaceId, input);
  }

  @Post("spaces/:spaceId/provision")
  retryProvision(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param("spaceId", ParseUUIDPipe) spaceId: string,
  ): Promise<KnowledgeSpaceSummary> {
    return this.service.retryProvision(principal.subject, spaceId);
  }

  @Get("spaces/:spaceId/documents")
  listDocuments(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param("spaceId", ParseUUIDPipe) spaceId: string,
  ): Promise<KnowledgeDocumentSummary[]> {
    return this.service.listDocuments(principal.subject, spaceId);
  }

  @Post("spaces/:spaceId/documents")
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: 10 * 1024 * 1024, files: 1 } }))
  @ApiConsumes("multipart/form-data")
  @ApiBody({
    schema: {
      type: "object",
      required: ["file"],
      properties: {
        classification: { enum: ["PUBLIC", "INTERNAL", "CONFIDENTIAL"], type: "string" },
        file: { format: "binary", type: "string" },
        title: { type: "string" },
      },
    },
  })
  uploadDocument(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param("spaceId", ParseUUIDPipe) spaceId: string,
    @Body() input: UploadKnowledgeDocumentDto,
    @UploadedFile() file?: UploadedKnowledgeFile,
  ): Promise<KnowledgeDocumentSummary> {
    if (!file) throw new BadRequestException("必须上传文档文件");
    return this.service.uploadDocument(principal.subject, spaceId, input, file);
  }

  @Get("spaces/:spaceId/acl")
  listAcl(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param("spaceId", ParseUUIDPipe) spaceId: string,
  ): Promise<KnowledgeAclEntry[]> {
    return this.service.listAcl(principal.subject, spaceId);
  }

  @Put("spaces/:spaceId/acl")
  replaceAcl(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param("spaceId", ParseUUIDPipe) spaceId: string,
    @Body() input: ReplaceKnowledgeAclDto,
  ): Promise<KnowledgeAclEntry[]> {
    return this.service.replaceAcl(principal.subject, spaceId, input);
  }

  @Post("documents/:documentId/retry")
  retryDocument(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param("documentId", ParseUUIDPipe) documentId: string,
  ): Promise<KnowledgeDocumentSummary> {
    return this.service.retryDocument(principal.subject, documentId);
  }

  @Post("documents/:documentId/archive")
  archiveDocument(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param("documentId", ParseUUIDPipe) documentId: string,
  ): Promise<KnowledgeDocumentSummary> {
    return this.service.archiveDocument(principal.subject, documentId);
  }

  @Delete("documents/:documentId")
  @HttpCode(204)
  async deleteDocument(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param("documentId", ParseUUIDPipe) documentId: string,
  ): Promise<void> {
    await this.service.deleteDocument(principal.subject, documentId);
  }
}
