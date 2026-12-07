import { IsIn, IsInt, IsNotEmpty, IsOptional, IsString, Matches, Max, MaxLength, Min, MinLength } from 'class-validator';

export const FEEDBACK_KINDS = ['PROBLEM', 'SUGGESTION'] as const;
export const FEEDBACK_PRIORITIES = ['HIGH', 'MEDIUM', 'LOW'] as const;
export const FEEDBACK_STATUSES = ['NEW', 'IN_PROGRESS', 'DONE'] as const;

/** «إرسال ملاحظة»: feedback about the app from any page. The screenshot is a data URL (PNG, JPEG or WEBP, up to 5 MB). */
export class FeedbackDto {
  @IsIn(FEEDBACK_KINDS) kind: string;
  @IsIn(FEEDBACK_PRIORITIES) priority: string;
  @IsString() @IsNotEmpty() @MaxLength(300) page: string;
  @IsOptional() @IsString() @MaxLength(1000) url?: string;
  @IsOptional() @IsString() @MaxLength(40) projectRef?: string;
  @IsOptional() @IsInt() @Min(1) @Max(33) checkNo?: number;
  @IsString() @MinLength(3) @MaxLength(4000) comment: string;
  @IsOptional() @IsString() @Matches(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/, { message: 'screenshot must be a PNG, JPEG or WEBP data URL' })
  @MaxLength(7_000_000) screenshot?: string;
}

/** «ملاحظات الاختبار»: status and the answer the tester sees. */
export class FeedbackUpdateDto {
  @IsIn(FEEDBACK_STATUSES) status: string;
  @IsOptional() @IsString() @MaxLength(2000) reply?: string;
}
