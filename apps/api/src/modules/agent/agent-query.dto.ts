import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { IsOptional, IsString, IsUUID, MaxLength, MinLength } from "class-validator";

export class AgentQueryDto {
  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  conversationId?: string;

  @ApiProperty({ example: "公司的差旅报销标准是什么？", maxLength: 4000, minLength: 2 })
  @IsString()
  @MinLength(2)
  @MaxLength(4000)
  question!: string;
}
