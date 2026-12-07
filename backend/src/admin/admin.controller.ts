import { BadRequestException, Body, Controller, Delete, Get, HttpCode, Param, Post, Put } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { AuthUser } from '../auth/auth.types';
import { CurrentUser, Roles } from '../auth/decorators';
import { parseDay } from '../common/calendar.service';
import { toDay } from '../common/working-days';
import { PrismaService } from '../prisma/prisma.service';
import { ParseArrayPipe } from '@nestjs/common';
import { HolidayDto, ListItemDto, MailboxDto, SectorTreeItemDto, SlaRuleDto, TeamMemberDto } from './admin.dto';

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
    const unit = await this.prisma.orgUnit.findUnique({ where: { code: dto.orgUnitCode } });
    if (!unit) throw new BadRequestException('الإدارة غير معروفة');
    const nature = dto.nature ?? null;
    const existing = await this.prisma.slaRule.findFirst({ where: { orgUnitId: unit.id, nature } });
    const rule = existing
      ? await this.prisma.slaRule.update({ where: { id: existing.id }, data: { workingDays: dto.workingDays } })
      : await this.prisma.slaRule.create({ data: { orgUnitId: unit.id, nature, workingDays: dto.workingDays } });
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
    if (dto.email && (await this.prisma.mailboxRole.findFirst({ where: { address: dto.email.toLowerCase(), active: true } }))) {
      throw new BadRequestException('هذا عنوان بريد مشترك (صندوق بريد إدارة أو العمليات القانونية)، وليس عضواً في الفريق');
    }
    const row = await this.prisma.teamMember.create({ data: { nameAr: dto.nameAr.trim(), email: dto.email?.toLowerCase(), userId: dto.userId } });
    await this.audit.log(this.prisma, { userId: user.id, action: 'team.add', entity: 'TeamMember', entityId: row.id, after: dto });
    return row;
  }

  /** Shared mailboxes («صناديق البريد المشتركة»): inside the legal affairs for the «منجز» rule, never team members. */
  @Get('mailboxes')
  async mailboxes() {
    return this.prisma.mailboxRole.findMany({ where: { role: { in: ['OPERATIONS', 'DEPARTMENT_TEAM', 'DG_OFFICE'] } }, orderBy: [{ active: 'desc' }, { address: 'asc' }] });
  }

  @Post('mailboxes')
  @Roles('ADMIN')
  async addMailbox(@CurrentUser() user: AuthUser, @Body() dto: MailboxDto) {
    const data = await this.mailboxData(dto);
    if (await this.prisma.mailboxRole.findUnique({ where: { address: data.address } })) throw new BadRequestException('هذا العنوان مسجّل مسبقاً');
    const row = await this.prisma.mailboxRole.create({ data });
    await this.audit.log(this.prisma, { userId: user.id, action: 'mailbox.add', entity: 'MailboxRole', entityId: row.id, after: data });
    return row;
  }

  /** Edits a mailbox; send active false to switch it off (it is never deleted, so history stays). */
  @Put('mailboxes/:id')
  @Roles('ADMIN')
  async editMailbox(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: MailboxDto) {
    const before = await this.prisma.mailboxRole.findUnique({ where: { id: Number(id) } });
    if (!before) throw new BadRequestException('صندوق البريد غير موجود');
    const data = await this.mailboxData(dto);
    const clash = await this.prisma.mailboxRole.findUnique({ where: { address: data.address } });
    if (clash && clash.id !== before.id) throw new BadRequestException('هذا العنوان مسجّل مسبقاً');
    const row = await this.prisma.mailboxRole.update({ where: { id: before.id }, data });
    await this.audit.log(this.prisma, { userId: user.id, action: 'mailbox.edit', entity: 'MailboxRole', entityId: row.id, before, after: data });
    return row;
  }

  private async mailboxData(dto: MailboxDto) {
    const address = dto.address.trim().toLowerCase();
    if (await this.prisma.teamMember.findFirst({ where: { email: address } })) {
      throw new BadRequestException('هذا البريد مسجّل لعضو في الفريق؛ صندوق البريد المشترك لا يكون عضواً');
    }
    const orgUnitCode = dto.role === 'DEPARTMENT_TEAM' ? dto.orgUnitCode ?? null : null;
    if (orgUnitCode && !(await this.prisma.orgUnit.findFirst({ where: { code: orgUnitCode, active: true } }))) throw new BadRequestException('الإدارة غير معروفة');
    const names = [...new Set((dto.names ?? []).map((n) => n.trim()).filter(Boolean))];
    return { address, role: dto.role, orgUnitCode, names, active: dto.active ?? true };
  }
}
