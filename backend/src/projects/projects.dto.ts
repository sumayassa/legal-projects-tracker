import { Type } from 'class-transformer';
import {
  ArrayUnique, IsArray, IsBoolean, IsIn, IsInt, IsNotEmpty, IsObject, IsOptional, IsString, Matches, MaxLength, ValidateIf,
} from 'class-validator';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MSG = 'التاريخ يجب أن يكون بصيغة YYYY-MM-DD';
const NATURES = ['LEGISLATIVE', 'NON_LEGISLATIVE'] as const;

export class CreateProjectDto {
  @IsString() @IsNotEmpty() @MaxLength(500) title: string;
  @IsString() @IsNotEmpty() typeCode: string;
  @IsOptional() @IsString() statusCode?: string;
  @IsOptional() @IsInt() entityId?: number;
  @IsOptional() @IsInt() sectorId?: number;
  @IsOptional() @IsInt() channelId?: number;
  /** Department (or sector) inside the legal office handling the project, by code, e.g. DEPT_LOCAL_LEGISLATION. */
  @IsOptional() @IsString() orgUnitCode?: string;
  @IsOptional() @IsIn(NATURES) nature?: (typeof NATURES)[number];
  /** Date the office first received the draft; opens round 1 when given. */
  @IsOptional() @Matches(DAY, { message: DAY_MSG }) firstReceivedAt?: string;
  @IsOptional() @Matches(DAY, { message: DAY_MSG }) targetDate?: string;
  @IsOptional() @IsBoolean() confidential?: boolean;
  @IsOptional() @IsArray() @ArrayUnique() @IsInt({ each: true }) memberIds?: number[];
  @IsOptional() @IsInt() leadMemberId?: number;
  /** Users who may see the project while it is confidential. */
  @IsOptional() @IsArray() @ArrayUnique() @IsInt({ each: true }) accessUserIds?: number[];
  @IsOptional() @IsObject() extra?: Record<string, unknown>;
}

export class UpdateProjectDto {
  @IsOptional() @IsString() @IsNotEmpty() @MaxLength(500) title?: string;
  @IsOptional() @IsString() statusCode?: string;
  /** Corrects the project type; the reference number stays as it is. */
  @IsOptional() @IsString() @IsNotEmpty() typeCode?: string;
  /** Corrects the date first received; the first round starts on it too. */
  @IsOptional() @Matches(DAY, { message: DAY_MSG }) firstReceivedAt?: string;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsInt() entityId?: number | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsInt() sectorId?: number | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsInt() channelId?: number | null;
  /** Moving the project to another department records a TRANSFERRED event. null clears it. */
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsString() orgUnitCode?: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsIn(NATURES) nature?: (typeof NATURES)[number] | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @Matches(DAY, { message: DAY_MSG }) targetDate?: string | null;
  @IsOptional() @IsBoolean() confidential?: boolean;
  @IsOptional() @IsArray() @ArrayUnique() @IsInt({ each: true }) memberIds?: number[];
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsInt() leadMemberId?: number | null;
  @IsOptional() @IsObject() extra?: Record<string, unknown>;
}

export class OpenRoundDto {
  @Matches(DAY, { message: DAY_MSG }) receivedAt: string;
  @IsOptional() @IsString() @MaxLength(2000) note?: string;
}

export class ReplyRoundDto {
  @Matches(DAY, { message: DAY_MSG }) repliedAt: string;
  @IsOptional() @IsString() @MaxLength(2000) note?: string;
}

export class ActionDto {
  @IsString() @IsNotEmpty() @MaxLength(4000) text: string;
}

export class SetAccessDto {
  @IsArray() @ArrayUnique() @IsInt({ each: true }) userIds: number[];
}

export class ListProjectsQuery {
  @IsOptional() @IsString() type?: string;
  @IsOptional() @IsString() status?: string;
  @IsOptional() @IsIn(['OFFICE', 'ENTITY', 'SECTOR', 'STOPPED', 'CLOSED', 'OPEN']) holder?: string;
  @IsOptional() @Type(() => Number) @IsInt() entityId?: number;
  @IsOptional() @IsString() @MaxLength(200) q?: string;
  @IsOptional() @IsIn(['true', 'false']) confidential?: string;
  @IsOptional() @IsIn(['true', 'false']) overdue?: string;
  /** Department or sector code; a sector also matches its departments. */
  @IsOptional() @IsString() unit?: string;
}
