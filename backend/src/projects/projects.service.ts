import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { EventKind, EventSource, Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { AuthUser } from '../auth/auth.types';
import { CalendarService, parseDay, todayInAbuDhabi } from '../common/calendar.service';
import { roundSla, RoundSla, targetInfo } from '../common/sla';
import { Calendar, calendarDaysBetween, toDay } from '../common/working-days';
import { PrismaService } from '../prisma/prisma.service';
import {
  ActionDto, CreateProjectDto, ListProjectsQuery, OpenRoundDto, ReplyRoundDto, SetAccessDto, UpdateProjectDto,
} from './projects.dto';
import { visibleTo } from './visibility';

const listInclude = {
  type: true,
  status: true,
  entity: true,
  sector: { include: { parent: true } },
  channel: true,
  orgUnit: { include: { parent: true } },
  members: { include: { teamMember: { select: { id: true, nameAr: true, userId: true } } } },
  rounds: { orderBy: { number: 'asc' } },
} satisfies Prisma.ProjectInclude;

type ProjectRow = Prisma.ProjectGetPayload<{ include: typeof listInclude }>;
type Tx = Prisma.TransactionClient;

/** Fields whose edits are recorded as FIELD_EDITED events, with their Arabic labels. */
const FIELD_LABELS: Record<string, string> = {
  title: 'الموضوع', typeId: 'النوع', firstReceivedAt: 'تاريخ الورود أول مرة', entityId: 'الجهة', sectorId: 'القطاع', channelId: 'قناة الورود', nature: 'الطبيعة',
  targetDate: 'التاريخ المستهدف', confidential: 'السرية', extra: 'بيانات إضافية', leadMemberId: 'المسؤول', memberIds: 'الفريق',
};

export interface ActorContext {
  user: AuthUser;
  source?: EventSource;
  /** The inbound email that caused the change, when it came from the mailbox. */
  emailId?: number;
}

@Injectable()
export class ProjectsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly calendar: CalendarService,
  ) {}

  // ---------- reads ----------

  async list(user: AuthUser, q: ListProjectsQuery) {
    const and: Prisma.ProjectWhereInput[] = [visibleTo(user)];
    if (q.type) and.push({ type: { code: q.type } });
    if (q.status) and.push({ status: { code: q.status } });
    if (q.holder === 'OPEN') and.push({ status: { holder: { not: 'CLOSED' } } });
    else if (q.holder) and.push({ status: { holder: q.holder as never } });
    if (q.entityId) and.push({ entityId: q.entityId });
    if (q.confidential) and.push({ confidential: q.confidential === 'true' });
    if (q.unit) and.push({ OR: [{ orgUnit: { code: q.unit } }, { orgUnit: { parent: { code: q.unit } } }] });
    if (q.q) and.push({ OR: [{ title: { contains: q.q, mode: 'insensitive' } }, { ref: { contains: q.q } }] });

    const rows = await this.prisma.project.findMany({ where: { AND: and }, include: listInclude, orderBy: { updatedAt: 'desc' } });
    const ctx = await this.slaContext();
    let items = rows.map((p) => this.summarize(p, ctx));
    if (q.overdue === 'true') items = items.filter((p) => p.currentRound?.sla.state === 'OVER');
    return { total: items.length, items };
  }

  async get(user: AuthUser, ref: string) {
    const p = await this.findVisible(user, ref, {
      ...listInclude,
      events: { orderBy: { createdAt: 'desc' }, take: 200, include: { actor: { select: { id: true, displayName: true } } } },
      access: { include: { user: { select: { id: true, displayName: true, email: true } } } },
    });
    const ctx = await this.slaContext();
    const summary = this.summarize(p, ctx);
    const isLead = p.members.some((m) => m.isLead && m.teamMember.userId === user.id);
    return {
      ...summary,
      extra: p.extra,
      events: p.events.map((e) => ({
        id: e.id, kind: e.kind, text: e.text, data: e.data, source: e.source, createdAt: e.createdAt,
        actor: e.actor ? { id: e.actor.id, displayName: e.actor.displayName } : null,
      })),
      // The access list is shown only while confidential; it is kept (but ignored) when not.
      access: p.confidential
        ? p.access.map((a) => ({ userId: a.userId, displayName: a.user.displayName, email: a.user.email, grantedAt: a.grantedAt }))
        : [],
      canManageAccess: isLead || user.role === 'ADMIN',
    };
  }

  // ---------- writes ----------

  async create(actor: ActorContext, dto: CreateProjectDto) {
    const type = await this.prisma.projectType.findUnique({ where: { code: dto.typeCode } });
    if (!type) throw new BadRequestException('نوع المشروع غير معروف');
    const status = await this.prisma.status.findUnique({ where: { code: dto.statusCode ?? 'UNDER_STUDY' } });
    if (!status) throw new BadRequestException('الحالة غير معروفة');
    const memberIds = unique([...(dto.memberIds ?? []), ...(dto.leadMemberId ? [dto.leadMemberId] : [])]);
    const unit = dto.orgUnitCode ? await this.orgUnit(dto.orgUnitCode) : null;

    const ref = await this.prisma.$transaction(async (tx) => {
      const ref = await this.nextRef(tx, type.refPrefix, dto.firstReceivedAt ? Number(dto.firstReceivedAt.slice(0, 4)) : Number(this.calendar.today().slice(0, 4)));
      const project = await tx.project.create({
        data: {
          ref,
          title: dto.title.trim(),
          typeId: type.id,
          statusId: status.id,
          entityId: dto.entityId,
          sectorId: dto.sectorId,
          channelId: dto.channelId,
          orgUnitId: unit?.id,
          nature: dto.nature,
          firstReceivedAt: dto.firstReceivedAt ? parseDay(dto.firstReceivedAt) : undefined,
          targetDate: dto.targetDate ? parseDay(dto.targetDate) : undefined,
          confidential: dto.confidential ?? false,
          extra: dto.extra as Prisma.InputJsonValue | undefined,
          members: { create: memberIds.map((teamMemberId) => ({ teamMemberId, isLead: teamMemberId === dto.leadMemberId })) },
          access: dto.accessUserIds?.length
            ? { create: unique([...dto.accessUserIds, ...(actor.user.system ? [] : [actor.user.id])]).map((userId) => ({ userId, grantedById: actor.user.id })) }
            : dto.confidential
              ? { create: [{ userId: actor.user.id, grantedById: actor.user.id }] }
              : undefined,
          rounds: dto.firstReceivedAt ? { create: [{ number: 1, receivedAt: parseDay(dto.firstReceivedAt) }] } : undefined,
        },
      });
      await this.event(tx, project.id, actor, EventKind.CREATED, unit ? `أُنشئ المشروع ${ref} وأُسند إلى ${unit.nameAr}` : `أُنشئ المشروع ${ref}`);
      await this.audit.log(tx, { userId: actor.user.id, action: 'create', entity: 'Project', entityId: ref, after: dto });
      return ref;
    });
    return this.get(actor.user, ref);
  }

  async update(actor: ActorContext, ref: string, dto: UpdateProjectDto) {
    const before = await this.findVisible(actor.user, ref, { ...listInclude });
    const data: Prisma.ProjectUncheckedUpdateInput = {};
    const changed: string[] = [];

    if (dto.title !== undefined && dto.title.trim() !== before.title) { data.title = dto.title.trim(); changed.push('title'); }
    for (const key of ['entityId', 'sectorId', 'channelId'] as const) {
      if (dto[key] !== undefined && dto[key] !== before[key]) { data[key] = dto[key]; changed.push(key); }
    }
    if (dto.nature !== undefined && dto.nature !== before.nature) {
      data.nature = dto.nature; changed.push('nature');
    }
    if (dto.typeCode !== undefined) {
      const type = await this.prisma.projectType.findUnique({ where: { code: dto.typeCode } });
      if (!type) throw new BadRequestException('نوع المشروع غير معروف');
      if (type.id !== before.typeId) { data.typeId = type.id; changed.push('typeId'); }
    }
    let firstRound: { id: number; day: Date } | null = null;
    if (dto.firstReceivedAt !== undefined && dto.firstReceivedAt !== (before.firstReceivedAt ? toDay(before.firstReceivedAt) : null)) {
      if (dto.firstReceivedAt > todayInAbuDhabi()) throw new BadRequestException('تاريخ الورود في المستقبل');
      const round1 = before.rounds.find((r) => r.number === 1);
      if (round1?.repliedAt && dto.firstReceivedAt > toDay(round1.repliedAt)) throw new BadRequestException(`تاريخ الورود بعد تاريخ الرد على الجولة الأولى (${toDay(round1.repliedAt)})`);
      data.firstReceivedAt = parseDay(dto.firstReceivedAt); changed.push('firstReceivedAt');
      if (round1) firstRound = { id: round1.id, day: parseDay(dto.firstReceivedAt) };
    }
    if (dto.targetDate !== undefined) {
      const next = dto.targetDate ? toDay(dto.targetDate) : null;
      if (next !== (before.targetDate ? toDay(before.targetDate) : null)) { data.targetDate = next ? parseDay(next) : null; changed.push('targetDate'); }
    }
    if (dto.confidential !== undefined && dto.confidential !== before.confidential) {
      if (!this.canManageAccess(actor.user, before)) throw new ForbiddenException('تغيير السرية متاح للمسؤول عن المشروع أو مدير النظام فقط');
      data.confidential = dto.confidential; changed.push('confidential');
    }
    if (dto.extra !== undefined) { data.extra = dto.extra as Prisma.InputJsonValue; changed.push('extra'); }

    let newStatus: { id: number; nameAr: string } | null = null;
    if (dto.statusCode && dto.statusCode !== before.status.code) {
      newStatus = await this.prisma.status.findUnique({ where: { code: dto.statusCode } });
      if (!newStatus) throw new BadRequestException('الحالة غير معروفة');
      data.statusId = newStatus.id;
    }

    let transfer: { from: string | null; to: { id: number; code: string; nameAr: string } | null } | null = null;
    if (dto.orgUnitCode !== undefined && dto.orgUnitCode !== (before.orgUnit?.code ?? null)) {
      const to = dto.orgUnitCode ? await this.orgUnit(dto.orgUnitCode) : null;
      transfer = { from: before.orgUnit?.nameAr ?? null, to };
      data.orgUnitId = to?.id ?? null;
    }

    const membersChanged = dto.memberIds !== undefined || dto.leadMemberId !== undefined;
    const currentLead = before.members.find((m) => m.isLead)?.teamMemberId ?? null;
    const lead = dto.leadMemberId !== undefined ? dto.leadMemberId : currentLead;
    const memberIds = unique([...(dto.memberIds ?? before.members.map((m) => m.teamMemberId)), ...(lead ? [lead] : [])]);
    if (membersChanged) {
      if (lead !== currentLead && !this.canManageAccess(actor.user, before) && before.confidential) {
        throw new ForbiddenException('تغيير المسؤول عن مشروع سري متاح للمسؤول أو مدير النظام فقط');
      }
      changed.push(dto.leadMemberId !== undefined ? 'leadMemberId' : 'memberIds');
    }

    if (!changed.length && !newStatus && !transfer) return this.get(actor.user, ref);

    await this.prisma.$transaction(async (tx) => {
      await tx.project.update({ where: { id: before.id }, data });
      // The first round starts on the corrected date, so its response time is counted from it.
      if (firstRound) await tx.round.update({ where: { id: firstRound.id }, data: { receivedAt: firstRound.day } });
      if (membersChanged) {
        await tx.projectMember.deleteMany({ where: { projectId: before.id } });
        await tx.projectMember.createMany({ data: memberIds.map((teamMemberId) => ({ projectId: before.id, teamMemberId, isLead: teamMemberId === lead })) });
      }
      if (newStatus) {
        await this.event(tx, before.id, actor, EventKind.STATUS_CHANGED, `تغيّرت الحالة من «${before.status.nameAr}» إلى «${newStatus.nameAr}»`, {
          from: before.status.code, to: dto.statusCode,
        });
      }
      if (transfer) {
        const text = transfer.to
          ? transfer.from ? `أُحيل المشروع من «${transfer.from}» إلى «${transfer.to.nameAr}»` : `أُسند المشروع إلى «${transfer.to.nameAr}»`
          : `أُلغي إسناد المشروع إلى «${transfer.from}»`;
        await this.event(tx, before.id, actor, EventKind.TRANSFERRED, text, { from: before.orgUnit?.code ?? null, to: transfer.to?.code ?? null });
      }
      if (changed.length) {
        await this.event(tx, before.id, actor, EventKind.FIELD_EDITED, `عُدّل: ${changed.map((c) => FIELD_LABELS[c]).join('، ')}`, { fields: changed });
      }
      await this.audit.log(tx, { userId: actor.user.id, action: 'update', entity: 'Project', entityId: ref, before: pick(before, changed), after: dto });
    });
    return this.get(actor.user, ref);
  }

  async openRound(actor: ActorContext, ref: string, dto: OpenRoundDto) {
    const p = await this.findVisible(actor.user, ref, { rounds: { orderBy: { number: 'asc' } } });
    const last = p.rounds.at(-1);
    if (last && !last.repliedAt) throw new ConflictException(`الجولة ${last.number} ما زالت مفتوحة؛ سجّل الرد عليها أولاً`);
    if (last?.repliedAt && toDay(dto.receivedAt) < toDay(last.repliedAt)) {
      throw new BadRequestException('تاريخ الورود يسبق تاريخ الرد على الجولة السابقة');
    }
    const number = (last?.number ?? 0) + 1;
    await this.prisma.$transaction(async (tx) => {
      await tx.round.create({ data: { projectId: p.id, number, receivedAt: parseDay(dto.receivedAt), note: dto.note } });
      if (!p.firstReceivedAt) await tx.project.update({ where: { id: p.id }, data: { firstReceivedAt: parseDay(dto.receivedAt) } });
      else await tx.project.update({ where: { id: p.id }, data: { updatedAt: new Date() } });
      await this.event(tx, p.id, actor, EventKind.ROUND_OPENED, `ورد المشروع (الجولة ${number}) بتاريخ ${toDay(dto.receivedAt)}`, { number, receivedAt: toDay(dto.receivedAt) });
      await this.audit.log(tx, { userId: actor.user.id, action: 'round.open', entity: 'Project', entityId: ref, after: { number, ...dto } });
    });
    return this.get(actor.user, ref);
  }

  async replyRound(actor: ActorContext, ref: string, number: number, dto: ReplyRoundDto) {
    const p = await this.findVisible(actor.user, ref, { rounds: true });
    const round = p.rounds.find((r) => r.number === number);
    if (!round) throw new NotFoundException('الجولة غير موجودة');
    if (toDay(dto.repliedAt) < toDay(round.receivedAt)) throw new BadRequestException('تاريخ الرد يسبق تاريخ الورود');
    await this.prisma.$transaction(async (tx) => {
      await tx.round.update({ where: { id: round.id }, data: { repliedAt: parseDay(dto.repliedAt), note: dto.note ?? round.note } });
      await tx.project.update({ where: { id: p.id }, data: { updatedAt: new Date() } });
      await this.event(tx, p.id, actor, EventKind.ROUND_REPLIED, `تم الرد على الجولة ${number} بتاريخ ${toDay(dto.repliedAt)}`, {
        number, repliedAt: toDay(dto.repliedAt), previous: round.repliedAt ? toDay(round.repliedAt) : null,
      });
      await this.audit.log(tx, { userId: actor.user.id, action: 'round.reply', entity: 'Project', entityId: ref, before: round, after: { number, ...dto } });
    });
    return this.get(actor.user, ref);
  }

  async addAction(actor: ActorContext, ref: string, dto: ActionDto) {
    const p = await this.findVisible(actor.user, ref, {});
    const text = dto.text.trim();
    await this.prisma.$transaction(async (tx) => {
      await tx.project.update({ where: { id: p.id }, data: { lastAction: text } });
      await this.event(tx, p.id, actor, EventKind.ACTION, text);
    });
    return this.get(actor.user, ref);
  }

  async setAccess(actor: ActorContext, ref: string, dto: SetAccessDto) {
    const p = await this.findVisible(actor.user, ref, { ...listInclude, access: true });
    if (!this.canManageAccess(actor.user, p)) throw new ForbiddenException('إدارة قائمة الاطلاع متاحة للمسؤول عن المشروع أو مدير النظام فقط');
    const found = await this.prisma.user.count({ where: { id: { in: dto.userIds }, active: true } });
    if (found !== dto.userIds.length) throw new BadRequestException('بعض المستخدمين غير موجودين');

    // Whoever edits the list stays on it, so they cannot lock themselves out by mistake.
    const next = unique([...dto.userIds, actor.user.id]);
    const prev = p.access.map((a) => a.userId);
    const added = next.filter((id) => !prev.includes(id));
    const removed = prev.filter((id) => !next.includes(id));
    if (!added.length && !removed.length) return this.get(actor.user, ref);

    await this.prisma.$transaction(async (tx) => {
      await tx.projectAccess.deleteMany({ where: { projectId: p.id, userId: { in: removed } } });
      await tx.projectAccess.createMany({ data: added.map((userId) => ({ projectId: p.id, userId, grantedById: actor.user.id })) });
      await this.event(tx, p.id, actor, EventKind.ACCESS_CHANGED, `تعديل قائمة الاطلاع: أُضيف ${added.length} وأُزيل ${removed.length}`, { added, removed });
      await this.audit.log(tx, { userId: actor.user.id, action: 'access.set', entity: 'Project', entityId: ref, before: prev, after: next });
    });
    return this.get(actor.user, ref);
  }

  // ---------- helpers ----------

  /** Loads a project the user may see. Hidden and missing projects both give 404, so a hidden ref leaks nothing. */
  private async findVisible<I extends Prisma.ProjectInclude>(user: AuthUser, ref: string, include: I) {
    const p = await this.prisma.project.findFirst({ where: { AND: [{ ref }, visibleTo(user)] }, include });
    if (!p) throw new NotFoundException('المشروع غير موجود');
    return p as Prisma.ProjectGetPayload<{ include: I }>;
  }

  private async orgUnit(code: string) {
    const unit = await this.prisma.orgUnit.findUnique({ where: { code } });
    if (!unit || !unit.active) throw new BadRequestException('الإدارة أو القطاع غير معروف');
    return unit;
  }

  private canManageAccess(user: AuthUser, p: { members: { isLead: boolean; teamMember: { userId: number | null } }[] }) {
    return user.role === 'ADMIN' || p.members.some((m) => m.isLead && m.teamMember.userId === user.id);
  }

  async slaContext() {
    const [rules, units, cal] = await Promise.all([
      this.prisma.slaRule.findMany(),
      this.prisma.orgUnit.findMany({ select: { id: true, parentId: true } }),
      this.calendar.load(),
    ]);
    return { rules, units, cal, today: this.calendar.today() };
  }

  summarize(p: ProjectRow, ctx: { rules: Awaited<ReturnType<PrismaService['slaRule']['findMany']>>; units: { id: number; parentId: number | null }[]; cal: Calendar; today: string }) {
    const info = targetInfo(ctx.rules, ctx.units, p.orgUnitId, p.nature);
    const target = info.workingDays;
    const rounds = p.rounds.map((r) => ({
      number: r.number,
      receivedAt: toDay(r.receivedAt),
      repliedAt: r.repliedAt ? toDay(r.repliedAt) : null,
      note: r.note,
      sla: roundSla(r, target, ctx.today, ctx.cal) as RoundSla,
    }));
    const current = rounds.at(-1) ?? null;
    const lead = p.members.find((m) => m.isLead);
    return {
      id: p.id,
      ref: p.ref,
      title: p.title,
      type: { code: p.type.code, nameAr: p.type.nameAr, layout: p.type.layout, hasNature: p.type.hasNature },
      status: { code: p.status.code, nameAr: p.status.nameAr, holder: p.status.holder },
      entity: p.entity ? { id: p.entity.id, nameAr: p.entity.nameAr } : null,
      /** External sector the project may be waiting with: the sector and, when known, its department. */
      sector: p.sector
        ? {
            id: p.sector.id, nameAr: p.sector.nameAr, level: p.sector.level,
            top: p.sector.level === 'DEPARTMENT' && p.sector.parent ? { id: p.sector.parent.id, nameAr: p.sector.parent.nameAr } : { id: p.sector.id, nameAr: p.sector.nameAr },
            department: p.sector.level === 'DEPARTMENT' ? { id: p.sector.id, nameAr: p.sector.nameAr } : null,
          }
        : null,
      channel: p.channel ? { id: p.channel.id, nameAr: p.channel.nameAr } : null,
      /** Where the project sits inside the legal office. */
      unit: unitPath(p.orgUnit),
      nature: p.nature,
      firstReceivedAt: p.firstReceivedAt ? toDay(p.firstReceivedAt) : null,
      targetDate: p.targetDate ? toDay(p.targetDate) : null,
      lastAction: p.lastAction,
      confidential: p.confidential,
      lead: lead ? { id: lead.teamMember.id, nameAr: lead.teamMember.nameAr } : null,
      members: p.members.map((m) => ({ id: m.teamMember.id, nameAr: m.teamMember.nameAr, isLead: m.isLead, task: m.task })),
      /** Who works on what, as read from the emails (includes people not in the team list, memberId null). */
      workers: Array.isArray(p.workers) ? p.workers : [],
      responseTarget: target,
      /** NO_DEPARTMENT: no department yet; NO_KPI: the department has no target yet; NATURE_ASSUMED: request kind not set, دراسة تشريع assumed. */
      responseTargetNote: info.note,
      rounds,
      currentRound: current,
      /** Calendar days since the project first came in (open projects only). */
      ageDays: p.firstReceivedAt && p.status.holder !== 'CLOSED' ? calendarDaysBetween(p.firstReceivedAt, ctx.today) : null,
      updatedAt: p.updatedAt,
    };
  }

  private async nextRef(tx: Tx, prefix: string, year: number) {
    const counter = await tx.refCounter.upsert({
      where: { prefix_year: { prefix, year } },
      update: { last: { increment: 1 } },
      create: { prefix, year, last: 1 },
    });
    return `${prefix}-${year}-${String(counter.last).padStart(4, '0')}`;
  }

  private event(tx: Tx, projectId: number, actor: ActorContext, kind: EventKind, text: string, data?: Prisma.InputJsonValue) {
    return tx.projectEvent.create({ data: { projectId, kind, text, data, source: actor.source ?? EventSource.USER, actorUserId: actor.user.id, emailId: actor.emailId } });
  }
}

function unique<T>(xs: T[]): T[] {
  return [...new Set(xs)];
}

function pick(obj: Record<string, unknown>, keys: string[]) {
  return Object.fromEntries(keys.filter((k) => k in obj).map((k) => [k, obj[k]]));
}

type UnitRow = { code: string; nameAr: string; level: 'GENERAL' | 'SECTOR' | 'DEPARTMENT'; parent: { code: string; nameAr: string } | null };

/** Department and sector of the unit a project is assigned to. */
export function unitPath(u: UnitRow | null) {
  if (!u) return null;
  const node = (x: { code: string; nameAr: string } | null) => (x ? { code: x.code, nameAr: x.nameAr } : null);
  if (u.level === 'DEPARTMENT') return { code: u.code, nameAr: u.nameAr, department: node(u), sector: node(u.parent) };
  if (u.level === 'SECTOR') return { code: u.code, nameAr: u.nameAr, department: null, sector: node(u) };
  return { code: u.code, nameAr: u.nameAr, department: null, sector: null };
}
