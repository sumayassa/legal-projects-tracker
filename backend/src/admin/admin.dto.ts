import { ArrayMaxSize, IsBoolean, IsEmail, IsIn, IsInt, IsNotEmpty, IsOptional, IsString, Matches, MaxLength, Min, ValidateIf } from 'class-validator';

export class HolidayDto {
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'التاريخ يجب أن يكون بصيغة YYYY-MM-DD' }) date: string;
  @IsString() @IsNotEmpty() @MaxLength(200) nameAr: string;
}

/** A department's response-time target for one request kind (null = any kind). */
export class SlaRuleDto {
  @IsString() orgUnitCode: string;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsIn(['LEGISLATIVE', 'NON_LEGISLATIVE']) nature?: 'LEGISLATIVE' | 'NON_LEGISLATIVE' | null;
  @IsInt() @Min(1) workingDays: number;
}

export class ListItemDto {
  @IsString() @IsNotEmpty() @MaxLength(300) nameAr: string;
}

/** One external sector with its departments, for importing the list in one go. */
export class SectorTreeItemDto {
  @IsString() @IsNotEmpty() @MaxLength(300) nameAr: string;
  @IsOptional() @IsString({ each: true }) departments?: string[];
}

export class TeamMemberDto {
  @IsString() @IsNotEmpty() @MaxLength(200) nameAr: string;
  @IsOptional() @IsString() email?: string;
  @IsOptional() @IsInt() userId?: number;
}

/** A shared mailbox of the legal affairs (Legal Operations, a department's team mailbox, the DG office). */
export class MailboxDto {
  @IsEmail({}, { message: 'أدخل عنوان بريد صالحاً' }) address: string;
  @IsIn(['OPERATIONS', 'DEPARTMENT_TEAM', 'DG_OFFICE'], { message: 'اختر نوع صندوق البريد' }) role: 'OPERATIONS' | 'DEPARTMENT_TEAM' | 'DG_OFFICE';
  @ValidateIf((o) => o.role === 'DEPARTMENT_TEAM') @IsString() @IsNotEmpty({ message: 'اختر الإدارة التي يتبعها صندوق البريد' }) orgUnitCode?: string | null;
  @IsOptional() @IsString({ each: true }) @ArrayMaxSize(10) names?: string[];
  @IsOptional() @IsBoolean() active?: boolean;
}
