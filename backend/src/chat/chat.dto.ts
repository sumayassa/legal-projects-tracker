import { IsBoolean, IsInt, IsNotEmpty, IsOptional, IsString, MaxLength, Min } from 'class-validator';

/** One question and the assistant's answer, saved to the signed-in user's conversation (a new one without conversationId). */
export class ChatTurnDto {
  @IsOptional() @IsInt() @Min(1) conversationId?: number;
  @IsString() @IsNotEmpty() @MaxLength(500) question: string;
  @IsString() @MaxLength(8000) answer: string;
  @IsOptional() @IsBoolean() failed?: boolean;
  /** The title the assistant gave a new conversation. */
  @IsOptional() @IsString() @MaxLength(80) title?: string;
}

export class ChatRenameDto {
  @IsString() @IsNotEmpty() @MaxLength(80) title: string;
}
