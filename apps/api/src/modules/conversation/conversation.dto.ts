import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { IsIn, IsOptional, IsString, MaxLength } from "class-validator";

export class SaveMessageFeedbackDto {
  @ApiProperty({ enum: ["UP", "DOWN"] })
  @IsIn(["UP", "DOWN"])
  rating!: "UP" | "DOWN";

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  comment?: string;
}
