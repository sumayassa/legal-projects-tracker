import { Controller, Get } from '@nestjs/common';
import { AuthUser } from '../auth/auth.types';
import { CurrentUser, Public } from '../auth/decorators';
import { PrismaService } from '../prisma/prisma.service';

@Controller()
export class LookupsController {
  constructor(private readonly prisma: PrismaService) {}

  @Public()
  @Get('health')
  async health() {
    await this.prisma.$queryRaw`SELECT 1`;
    return { ok: true };
  }

  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return user;
  }

  /** Lists for forms and filters. */
  @Get('lookups')
  async lookups() {
    const active = { where: { active: true }, orderBy: { nameAr: 'asc' as const } };
    const [types, statuses, channels, entities, sectors, teamMembers, users, slaRules, orgUnits] = await Promise.all([
      this.prisma.projectType.findMany({ orderBy: { sortOrder: 'asc' } }),
      this.prisma.status.findMany({ orderBy: { sortOrder: 'asc' } }),
      this.prisma.channel.findMany(active),
      this.prisma.entity.findMany(active),
      this.prisma.sector.findMany({ where: { active: true }, orderBy: [{ sortOrder: 'asc' }, { nameAr: 'asc' }], select: { id: true, nameAr: true, level: true, parentId: true } }),
      this.prisma.teamMember.findMany({ ...active, select: { id: true, nameAr: true, userId: true } }),
      this.prisma.user.findMany({ where: { active: true }, orderBy: { displayName: 'asc' }, select: { id: true, displayName: true, email: true } }),
      this.prisma.slaRule.findMany({ include: { orgUnit: { select: { code: true, nameAr: true } } } }),
      this.prisma.orgUnit.findMany({ where: { active: true }, orderBy: { sortOrder: 'asc' }, include: { parent: { select: { code: true } } } }),
    ]);
    return {
      types, statuses, channels, entities, sectors, teamMembers, users,
      slaRules: slaRules.map((r) => ({ id: r.id, orgUnitCode: r.orgUnit.code, orgUnitNameAr: r.orgUnit.nameAr, nature: r.nature, workingDays: r.workingDays })),
      orgUnits: orgUnits.map((u) => ({ code: u.code, nameAr: u.nameAr, level: u.level, parent: u.parent?.code ?? null })),
    };
  }
}
