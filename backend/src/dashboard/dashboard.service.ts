import { Injectable } from '@nestjs/common';
import { Holder } from '@prisma/client';
import { AuthUser } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import { ProjectsService } from '../projects/projects.service';

const OPEN_HOLDERS: Holder[] = ['OFFICE', 'ENTITY', 'SECTOR', 'STOPPED'];

/**
 * Figures for the main page and the weekly email. Built from the same visible list as the
 * projects page, so confidential projects a user cannot see never reach their totals.
 */
@Injectable()
export class DashboardService {
  constructor(private readonly projects: ProjectsService, private readonly prisma: PrismaService) {}

  async summary(user: AuthUser) {
    const { items } = await this.projects.list(user, {});
    const ctx = await this.projects.slaContext();
    const year = ctx.today.slice(0, 4);
    const open = items.filter((p) => p.status.holder !== 'CLOSED');

    const byHolder = OPEN_HOLDERS.map((holder) => {
      const group = open.filter((p) => p.status.holder === holder);
      const ages = group.map((p) => p.ageDays).filter((d): d is number => d !== null);
      return { holder, count: group.length, avgAgeDays: ages.length ? Math.round(ages.reduce((a, b) => a + b, 0) / ages.length) : null };
    });

    // «لدى الشؤون القانونية والتشريعات» broken down by sector and department.
    const units = await this.prisma.orgUnit.findMany({ where: { active: true }, orderBy: { sortOrder: 'asc' } });
    const stats = (group: typeof open) => {
      const atOffice = group.filter((p) => p.status.holder === 'OFFICE');
      const ages = atOffice.map((p) => p.ageDays).filter((d): d is number => d !== null);
      return {
        open: group.length,
        atOffice: atOffice.length,
        avgAgeDaysAtOffice: ages.length ? Math.round(ages.reduce((a, b) => a + b, 0) / ages.length) : null,
        overTarget: group.filter((p) => p.currentRound?.sla.state === 'OVER' && p.currentRound.sla.open).length,
      };
    };
    const inUnit = (code: string) => open.filter((p) => p.unit?.code === code || p.unit?.sector?.code === code);
    const byUnit = {
      ...stats(open),
      sectors: units.filter((u) => u.level === 'SECTOR').map((s) => ({
        code: s.code, nameAr: s.nameAr, ...stats(inUnit(s.code)),
        departments: units.filter((d) => d.parentId === s.id).map((d) => ({ code: d.code, nameAr: d.nameAr, ...stats(inUnit(d.code)) })),
      })),
      unassigned: stats(open.filter((p) => !p.unit || (!p.unit.sector && !p.unit.department))),
    };

    // «مع القطاع» broken down by external sector and department.
    const withSector = open.filter((p) => p.status.holder === 'SECTOR');
    const avg = (g: typeof open) => {
      const a = g.map((p) => p.ageDays).filter((d): d is number => d !== null);
      return a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : null;
    };
    const tops = new Map<number, { id: number; nameAr: string; items: typeof open }>();
    for (const p of withSector) {
      if (!p.sector) continue;
      const t = tops.get(p.sector.top.id) ?? { id: p.sector.top.id, nameAr: p.sector.top.nameAr, items: [] };
      t.items.push(p);
      tops.set(t.id, t);
    }
    const byExternalSector = {
      count: withSector.length,
      avgAgeDays: avg(withSector),
      sectors: [...tops.values()].sort((a, b) => b.items.length - a.items.length).map((t) => {
        const depts = new Map<number, { id: number; nameAr: string; items: typeof open }>();
        for (const p of t.items) {
          if (!p.sector?.department) continue;
          const d = depts.get(p.sector.department.id) ?? { id: p.sector.department.id, nameAr: p.sector.department.nameAr, items: [] };
          d.items.push(p);
          depts.set(d.id, d);
        }
        return {
          id: t.id, nameAr: t.nameAr, count: t.items.length, avgAgeDays: avg(t.items),
          departments: [...depts.values()].map((d) => ({ id: d.id, nameAr: d.nameAr, count: d.items.length, avgAgeDays: avg(d.items) })),
          noDepartment: t.items.filter((p) => !p.sector?.department).length,
        };
      }),
      unspecified: withSector.filter((p) => !p.sector).length,
    };

    const types = new Map<string, { code: string; nameAr: string; open: number; closed: number }>();
    for (const p of items) {
      const t = types.get(p.type.code) ?? { code: p.type.code, nameAr: p.type.nameAr, open: 0, closed: 0 };
      if (p.status.holder === 'CLOSED') t.closed++; else t.open++;
      types.set(p.type.code, t);
    }

    // Response-time target: replied rounds count towards the rate; open rounds at the office can already be over.
    const rounds = items.flatMap((p) => p.rounds.map((r) => ({ ...r, project: p })));
    const replied = rounds.filter((r) => !r.sla.open && r.sla.state !== 'NO_TARGET');
    const within = replied.filter((r) => r.sla.state === 'WITHIN').length;
    const overOpen = rounds
      .filter((r) => r.sla.open && r.sla.state === 'OVER' && r.project.status.holder !== 'CLOSED')
      .map((r) => ({ ref: r.project.ref, title: r.project.title, round: r.number, workingDays: r.sla.workingDays, target: r.sla.target, overBy: r.sla.overBy }))
      .sort((a, b) => b.overBy - a.overBy);

    const aging = [
      { label: '0-30', min: 0, max: 30 }, { label: '31-90', min: 31, max: 90 },
      { label: '91-180', min: 91, max: 180 }, { label: '180+', min: 181, max: Infinity },
    ].map((b) => ({ bucket: b.label, count: open.filter((p) => p.ageDays !== null && p.ageDays >= b.min && p.ageDays <= b.max).length }));

    return {
      asOf: ctx.today,
      totals: {
        all: items.length,
        open: open.length,
        closed: items.length - open.length,
        confidentialVisible: items.filter((p) => p.confidential).length,
        receivedThisYear: items.filter((p) => p.firstReceivedAt?.startsWith(year)).length,
      },
      byHolder,
      byUnit,
      byExternalSector,
      byType: [...types.values()],
      responseTarget: {
        repliedRounds: replied.length,
        withinRate: replied.length ? Math.round((within / replied.length) * 100) : null,
        overOpenCount: overOpen.length,
        overOpen: overOpen.slice(0, 20),
      },
      aging,
      longestOpen: open
        .filter((p) => p.ageDays !== null)
        .sort((a, b) => (b.ageDays ?? 0) - (a.ageDays ?? 0))
        .slice(0, 10)
        .map((p) => ({ ref: p.ref, title: p.title, holder: p.status.holder, entity: p.entity?.nameAr ?? null, ageDays: p.ageDays })),
      recentlyUpdated: items.slice(0, 10).map((p) => ({ ref: p.ref, title: p.title, status: p.status.nameAr, lastAction: p.lastAction, updatedAt: p.updatedAt })),
    };
  }
}
