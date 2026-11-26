import { ArrayMaxSize, IsArray, IsBoolean, IsIn, IsInt, IsNotEmpty, IsOptional, IsString, MaxLength, Min } from 'class-validator';

/** One question and the assistant's answer, saved to the signed-in user's conversation (a new one without conversationId). */
export class ChatTurnDto {
  @IsOptional() @IsInt() @Min(1) conversationId?: number;
  @IsString() @IsNotEmpty() @MaxLength(500) question: string;
  @IsString() @MaxLength(8000) answer: string;
  @IsOptional() @IsBoolean() failed?: boolean;
  /** The title the assistant gave a new conversation. */
  @IsOptional() @IsString() @MaxLength(80) title?: string;
  /** Up to three follow-up questions the assistant suggested with this answer. */
  @IsOptional() @IsArray() @ArrayMaxSize(3) @IsString({ each: true }) @MaxLength(120, { each: true }) suggestions?: string[];
  /** «إعادة المحاولة»: the failed answer (message id) this turn replaces. */
  @IsOptional() @IsInt() @Min(1) retryOf?: number;
}

export class ChatRenameDto {
  @IsString() @IsNotEmpty() @MaxLength(80) title: string;
}

/** 👍 1, 👎 -1, or 0 to clear; feeds the agent quality tracker. */
export class ChatRateDto {
  @IsInt() @IsIn([-1, 0, 1]) rating: number;
}
