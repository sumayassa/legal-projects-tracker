import { BadRequestException, Body, Controller, Delete, Get, HttpCode, Param, Post, Put } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { AuthUser } from '../auth/auth.types';
import { CurrentUser, Roles } from '../auth/decorators';
import { parseDay } from '../common/calendar.service';
import { toDay } from '../common/working-days';
import { PrismaService } from '../prisma/prisma.service';
import { ParseArrayPipe } from '@nestjs/common';
import { HolidayDto, ListItemDto, SectorTreeItemDto, SlaRuleDto, TeamMemberDto } from './admin.dto';

const LISTS = { entities: 'entity', channels: 'channel', sectors: 'sector' } as const;

@Controller('admin')
export class AdminController {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  /** Official holidays are visible to everyone (they explain the day counts); only admins change them. */
  @Get('holidays')
  async holidays() {
    const rows = await this.prisma.holiday.findMany({ orderBy: { date: 'asc' } });
    return rows.map((h) => ({ date: toDay(h.date), nameAr: h.nameAr }));
  }

  @Put('holidays')
  @Roles('ADMIN')
  async putHoliday(@CurrentUser() user: AuthUser, @Body() dto: HolidayDto) {
    const row = await this.prisma.holiday.upsert({
      where: { date: parseDay(dto.date) }, update: { nameAr: dto.nameAr }, create: { date: parseDay(dto.date), nameAr: dto.nameAr },
    });
    await this.audit.log(this.prisma, { userId: user.id, action: 'holiday.put', entity: 'Holiday', entityId: dto.date, after: dto });
    return { date: toDay(row.date), nameAr: row.nameAr };
  }

  @Delete('holidays/:date')
  @Roles('ADMIN')
  @HttpCode(204)
  async deleteHoliday(@CurrentUser() user: AuthUser, @Param('date') date: string) {
    await this.prisma.holiday.deleteMany({ where: { date: parseDay(date) } });
    await this.audit.log(this.prisma, { userId: user.id, action: 'holiday.delete', entity: 'Holiday', entityId: date });
  }

  @Put('sla-rules')
  @Roles('ADMIN')
  async putRule(@CurrentUser() user: AuthUser, @Body() dto: SlaRuleDto) {
    const type = await this.prisma.projectType.findUnique({ where: { code: dto.typeCode } });
    if (!type) throw new BadRequestException('نوع المشروع غير معروف');
    const nature = dto.nature ?? null;
    if (nature && !type.hasNature) throw new BadRequestException('هذا النوع لا يفرّق بحسب الطبيعة');
    const existing = await this.prisma.slaRule.findFirst({ where: { typeId: type.id, nature } });
    const rule = existing
      ? await this.prisma.slaRule.update({ where: { id: existing.id }, data: { workingDays: dto.workingDays } })
      : await this.prisma.slaRule.create({ data: { typeId: type.id, nature, workingDays: dto.workingDays } });
    await this.audit.log(this.prisma, { userId: user.id, action: 'sla.put', entity: 'SlaRule', entityId: rule.id, before: existing, after: rule });
    return rule;
  }

  @Post('lists/:list')
  @Roles('ADMIN')
  async addListItem(@CurrentUser() user: AuthUser, @Param('list') list: string, @Body() dto: ListItemDto) {
    const model = LISTS[list as keyof typeof LISTS];
    if (!model) throw new BadRequestException('قائمة غير معروفة');
    const nameAr = dto.nameAr.trim().replace(/\s+/g, ' ');
    const delegate = this.prisma[model] as unknown as { upsert: (a: object) => Promise<{ id: number }> };
    const row = await delegate.upsert({ where: { nameAr }, update: { active: true }, create: { nameAr } });
    await this.audit.log(this.prisma, { userId: user.id, action: 'list.add', entity: model, entityId: row.id, after: { nameAr } });
    return row;
  }

  /**
   * Adds or updates external sectors and their departments, e.g.
   * [{ "nameAr": "قطاع الشؤون التشغيلية", "departments": ["إدارة جودة الحياة"] }]. Nothing is deleted.
   */
  @Put('sectors')
  @Roles('ADMIN')
  async putSectors(@CurrentUser() user: AuthUser, @Body(new ParseArrayPipe({ items: SectorTreeItemDto })) items: SectorTreeItemDto[]) {
    const clean = (s: string) => s.trim().replace(/\s+/g, ' ');
    let order = 0;
    await this.prisma.$transaction(async (tx) => {
      for (const item of items) {
        const nameAr = clean(item.nameAr);
        const top = await tx.sector.upsert({
          where: { nameAr }, update: { level: 'SECTOR', parentId: null, sortOrder: ++order, active: true },
          create: { nameAr, level: 'SECTOR', sortOrder: order },
        });
        for (const d of item.departments ?? []) {
          const dn = clean(d);
          await tx.sector.upsert({
            where: { nameAr: dn }, update: { level: 'DEPARTMENT', parentId: top.id, sortOrder: ++order, active: true },
            create: { nameAr: dn, level: 'DEPARTMENT', parentId: top.id, sortOrder: order },
          });
        }
      }
      await this.audit.log(tx, { userId: user.id, action: 'sectors.put', entity: 'Sector', entityId: 'tree', after: items });
    });
    return this.prisma.sector.findMany({ where: { active: true }, orderBy: { sortOrder: 'asc' }, select: { id: true, nameAr: true, level: true, parentId: true } });
  }

  @Post('team-members')
  @Roles('ADMIN')
  async addTeamMember(@CurrentUser() user: AuthUser, @Body() dto: TeamMemberDto) {
    const row = await this.prisma.teamMember.create({ data: { nameAr: dto.nameAr.trim(), email: dto.email?.toLowerCase(), userId: dto.userId } });
    await this.audit.log(this.prisma, { userId: user.id, action: 'team.add', entity: 'TeamMember', entityId: row.id, after: dto });
    return row;
  }
}
