import { Type } from 'class-transformer';
import { IsISO8601, IsNotEmpty, IsObject, IsOptional, IsString, MaxLength, ValidateNested } from 'class-validator';

export class EmailMetaDto {
  @IsString() @IsNotEmpty() @MaxLength(500) messageId: string;
  @IsString() @MaxLength(320) from: string;
  @IsString() @MaxLength(1000) subject: string;
  @IsISO8601() receivedAt: string;
  @IsOptional() @IsString() bodyText?: string;
}

/** What n8n sends for each email it read. `extraction` is the model's JSON, checked by the service. */
export class EmailUpdateDto {
  @ValidateNested() @Type(() => EmailMetaDto) email: EmailMetaDto;
  @IsOptional() @IsObject() extraction?: Record<string, unknown>;
  @IsOptional() @IsString() @MaxLength(200) model?: string;
  /** Set by n8n when the model's answer was not valid JSON. */
  @IsOptional() @IsString() @MaxLength(4000) error?: string;
}

export class ReviewApplyDto {
  /** The extraction as corrected by the assistant; omit to apply the model's proposal as is. */
  @IsOptional() @IsObject() extraction?: Record<string, unknown>;
}
