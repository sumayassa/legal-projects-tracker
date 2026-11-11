import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsIn, IsInt, IsISO8601, IsNotEmpty, IsObject, IsOptional, IsString, IsUrl, MaxLength, Min, ValidateNested } from 'class-validator';

/** Someone the email was sent to. */
export class RecipientDto {
  @IsString() @MaxLength(320) address: string;
  @IsOptional() @IsString() @MaxLength(200) name?: string;
  @IsOptional() @IsIn(['to', 'cc']) kind?: 'to' | 'cc';
}

/** An attachment's name and size; the file itself stays in Outlook. */
export class AttachmentMetaDto {
  @IsString() @MaxLength(500) name: string;
  @IsOptional() @IsString() @MaxLength(200) contentType?: string;
  @IsOptional() @IsInt() @Min(0) size?: number;
}

export class EmailMetaDto {
  @IsString() @IsNotEmpty() @MaxLength(500) messageId: string;
  @IsString() @MaxLength(320) from: string;
  @IsString() @MaxLength(1000) subject: string;
  @IsISO8601() receivedAt: string;
  @IsOptional() @IsString() bodyText?: string;
  /** Outlook on the web link that opens the email (and its attachments) for people with access to the mailbox. */
  @IsOptional() @IsUrl({ protocols: ['https'], require_protocol: true }) @MaxLength(2000) webLink?: string | null;
  @IsOptional() @IsArray() @ArrayMaxSize(100) @ValidateNested({ each: true }) @Type(() => AttachmentMetaDto) attachments?: AttachmentMetaDto[];
  @IsOptional() @IsArray() @ArrayMaxSize(500) @ValidateNested({ each: true }) @Type(() => RecipientDto) recipients?: RecipientDto[];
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
