import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { EmailStatus, Prisma } from '@prisma/client';
import { AGENT_EMAIL } from '../common/constants';
import { AuthUser } from '../auth/auth.types';
import { todayInAbuDhabi } from '../common/calendar.service';
import { APP_CONFIG, AppConfig } from '../config';
import { PrismaService } from '../prisma/prisma.service';
import { ActorContext, ProjectsService } from '../projects/projects.service';
import { visibleTo } from '../projects/visibility';
import { EmailUpdateDto } from './agent.dto';
import {
  Extraction, EXTRACTION_SCHEMA, normalize, PROMPT_VERSION, QUALITY_FIELDS, systemPrompt,
} from './extraction';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const EMAIL_CHANNEL = 'البريد الإلكتروني';

interface Resolved {
  issues: string[];
  typeCode?: string;
  entityId?: number;
  channelId?: number;
  project?: { id: number; ref: string; confidential: boolean };
}

@Injectable()
export class AgentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly projects: ProjectsService,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {}

  /** Everything n8n needs to build the prompt for this run. */
  async context() {
    const [types, statuses, entities, channels, projects, units] = await Promise.all([
      this.prisma.projectType.findMany({ orderBy: { sortOrder: 'asc' }, select: { code: true, nameAr: true, hasNature: true } }),
      this.prisma.status.findMany({ orderBy: { sortOrder: 'asc' }, select: { code: true, nameAr: true } }),
      this.prisma.entity.findMany({ where: { active: true }, orderBy: { nameAr: 'asc' } }),
      this.prisma.channel.findMany({ where: { active: true } }),
      this.prisma.project.findMany({
        where: { OR: [{ status: { holder: { not: 'CLOSED' } } }, { updatedAt: { gte: new Date(Date.now() - 90 * 86_400_000) } }] },
        orderBy: { updatedAt: 'desc' },
        take: 400,
        include: { type: true, entity: true, status: true },
      }),
      this.prisma.orgUnit.findMany({ where: { active: true, level: { not: 'GENERAL' } }, orderBy: { sortOrder: 'asc' }, include: { parent: true } }),
    ]);
    const lists = {
      types,
      statuses,
      entities: entities.map((e) => e.nameAr),
      channels: channels.map((c) => c.nameAr),
      departments: units.map((u) => ({ code: u.code, nameAr: u.nameAr, sector: u.level === 'DEPARTMENT' ? u.parent?.nameAr ?? null : null })),
      projects: projects.map((p) => ({ ref: p.ref, title: p.title, type: p.type.code, entity: p.entity?.nameAr ?? null, status: p.status.code })),
    };
    return {
      promptVersion: PROMPT_VERSION,
      systemPrompt: systemPrompt(lists),
      responseFormat: { type: 'json_schema', json_schema: { name: 'project_update', strict: true, schema: EXTRACTION_SCHEMA } },
      autoApplyConfidence: this.cfg.agent.autoApplyConfidence,
    };
  }

  /** Records one email and applies it, or queues it for review. Repeating a message id changes nothing, except retrying an unreadable answer. */
  async ingest(dto: EmailUpdateDto) {
    const existing = await this.prisma.inboundEmail.findUnique({ where: { messageId: dto.email.messageId }, include: { project: true } });
    // An email whose model answer could not be read is tried again when it comes back; anything else is kept as it is.
    const retry = existing && existing.status === EmailStatus.FAILED && !existing.intent && !existing.projectId && !existing.reviewedAt;
    if (existing && !retry) return { duplicate: true, id: existing.id, status: existing.status, projectRef: existing.project?.ref ?? null };
    if (existing) await this.prisma.inboundEmail.delete({ where: { id: existing.id } });

    const parsed = dto.extraction ? normalize(dto.extraction) : { error: dto.error ?? 'لا توجد مخرجات من النموذج' };
    let row;
    try {
      row = await this.prisma.inboundEmail.create({
        data: {
          messageId: dto.email.messageId,
          fromAddress: dto.email.from,
          subject: dto.email.subject,
          receivedAt: new Date(dto.email.receivedAt),
          bodyText: dto.email.bodyText?.slice(0, 20000),
          webLink: dto.email.webLink ?? null,
          attachments: dto.email.attachments?.map((a) => ({ name: a.name, contentType: a.contentType ?? '', size: a.size ?? 0 })),
          recipients: dto.email.recipients
            ?.filter((r) => r.address.includes('@'))
            .map((r) => ({ address: r.address.toLowerCase(), name: r.name ?? '', kind: r.kind === 'cc' ? 'cc' : 'to' })),
          model: dto.model,
          // Stored as the model sent it, except per-field scores keep only valid numbers (empty fields have no key).
          extraction: (dto.extraction && typeof dto.extraction === 'object'
            ? { ...(dto.extraction as Record<string, unknown>), fieldConfidence: parsed.value?.fieldConfidence }
            : dto.extraction ?? undefined) as Prisma.InputJsonValue | undefined,
          confidence: parsed.value?.confidence,
          intent: parsed.value?.intent,
          status: EmailStatus.PENDING_REVIEW,
        },
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        return { duplicate: true, status: EmailStatus.PENDING_REVIEW, projectRef: null };
      }
      throw e;
    }

    const finish = (status: EmailStatus, reason: string | null, projectId?: number, finalExtraction?: Extraction) =>
      this.prisma.inboundEmail.update({
        where: { id: row.id },
        data: { status, reason, projectId, finalExtraction: finalExtraction as unknown as Prisma.InputJsonValue },
        include: { project: { select: { ref: true } } },
      });

    let result;
    if (!parsed.value) {
      result = await finish(EmailStatus.FAILED, parsed.error ?? 'تعذّرت قراءة المخرجات');
    } else {
      const x = parsed.value;
      const resolved = await this.resolve(x);
      const threshold = this.cfg.agent.autoApplyConfidence;
      const holdReasons = [
        ...resolved.issues,
        ...(x.confidence < threshold ? [`ثقة النموذج ${x.confidence} أقل من ${threshold}`] : []),
        ...(x.confidentialHint && x.intent === 'new_project' ? ['قد يكون المشروع سرياً؛ يلزم تحديد قائمة الاطلاع'] : []),
      ];
      if (x.intent === 'not_relevant' && x.confidence >= threshold) {
        result = await finish(EmailStatus.IGNORED, x.reason ?? 'غير متعلق بمشروع', undefined, x);
      } else if (holdReasons.length) {
        result = await finish(EmailStatus.PENDING_REVIEW, holdReasons.join(' · '), resolved.project?.id);
      } else {
        try {
          const actor = { user: await this.agentUser(), source: 'AGENT' as const, emailId: row.id };
          const project = await this.apply(actor, x, resolved, dto.email.receivedAt);
          await this.autoAssign(project.id, row.id, actor);
          result = await finish(EmailStatus.APPLIED, x.reason ?? null, project.id, x);
        } catch (e) {
          result = await finish(EmailStatus.FAILED, errorText(e), resolved.project?.id);
        }
      }
    }
    return { duplicate: false, id: result.id, status: result.status, reason: result.reason, projectRef: result.project?.ref ?? null };
  }

  // ---------- review queue ----------

  async reviewList(user: AuthUser, statuses: EmailStatus[]) {
    const rows = await this.prisma.inboundEmail.findMany({
      where: { status: { in: statuses } },
      orderBy: { createdAt: 'desc' },
      take: 200,
      include: { project: { select: { id: true, ref: true, title: true, confidential: true } } },
    });
    const visible = await this.visibleRefs(user, rows);
    return rows
      .filter((r) => this.isVisible(r, visible))
      .map((r) => ({
        id: r.id, from: r.fromAddress, subject: r.subject, receivedAt: r.receivedAt, bodyText: r.bodyText,
        status: r.status, reason: r.reason, intent: r.intent, confidence: r.confidence,
        extraction: r.extraction, project: r.project ? { ref: r.project.ref, title: r.project.title } : null,
      }));
  }

  async reviewApply(user: AuthUser, id: number, edited?: Record<string, unknown>) {
    const row = await this.reviewable(user, id);
    const parsed = normalize(edited ?? row.extraction);
    if (!parsed.value) throw new BadRequestException(parsed.error);
    const x = parsed.value;
    if (x.intent === 'not_relevant') return this.reviewDismiss(user, id);
    const resolved = await this.resolve(x);
    if (resolved.issues.length) throw new BadRequestException(resolved.issues.join(' · '));
    const actor: ActorContext = { user, source: 'AGENT', emailId: row.id };
    const project = await this.apply(actor, x, resolved, row.receivedAt.toISOString());
    await this.autoAssign(project.id, row.id, actor);
    const original = normalize(row.extraction).value;
    const changed = original ? JSON.stringify(original) !== JSON.stringify(x) : true;
    await this.prisma.inboundEmail.update({
      where: { id },
      data: {
        status: EmailStatus.APPLIED, projectId: project.id, finalExtraction: x as unknown as Prisma.InputJsonValue,
        edited: changed, reviewedById: user.id, reviewedAt: new Date(),
      },
    });
    return { id, status: EmailStatus.APPLIED, projectRef: project.ref, edited: changed };
  }

  async reviewDismiss(user: AuthUser, id: number) {
    await this.reviewable(user, id);
    await this.prisma.inboundEmail.update({ where: { id }, data: { status: EmailStatus.DISMISSED, reviewedById: user.id, reviewedAt: new Date() } });
    return { id, status: EmailStatus.DISMISSED };
  }

  // ---------- quality tracker ----------

  /** Agent quality and usage: how often the model is applied as is, corrected, or overruled, and on which fields. */
  async quality(since?: Date) {
    const rows = await this.prisma.inboundEmail.findMany({ where: since ? { createdAt: { gte: since } } : {} });
    const byStatus = Object.fromEntries(Object.values(EmailStatus).map((s) => [s, rows.filter((r) => r.status === s).length]));
    const byIntent: Record<string, number> = {};
    for (const r of rows) byIntent[r.intent ?? 'unreadable'] = (byIntent[r.intent ?? 'unreadable'] ?? 0) + 1;

    const reviewed = rows.filter((r) => r.reviewedById && r.status === EmailStatus.APPLIED);
    const fieldErrors = Object.fromEntries(Object.keys(QUALITY_FIELDS).map((k) => [k, 0])) as Record<keyof typeof QUALITY_FIELDS, number>;
    for (const r of reviewed) {
      const a = normalize(r.extraction).value;
      const b = normalize(r.finalExtraction).value;
      if (!a || !b) continue;
      for (const [k, get] of Object.entries(QUALITY_FIELDS)) if (get(a) !== get(b)) fieldErrors[k as keyof typeof QUALITY_FIELDS]++;
    }
    const autoApplied = rows.filter((r) => r.status === EmailStatus.APPLIED && !r.reviewedById).length;
    const confidences = rows.map((r) => r.confidence).filter((c): c is number => c !== null);
    const pct = (n: number, d: number) => (d ? Math.round((n / d) * 100) : null);
    return {
      total: rows.length,
      byStatus,
      byIntent,
      autoAppliedRate: pct(autoApplied, rows.length),
      reviewedApplied: reviewed.length,
      editedRate: pct(reviewed.filter((r) => r.edited).length, reviewed.length),
      dismissed: byStatus.DISMISSED,
      unreadable: rows.filter((r) => r.status === EmailStatus.FAILED && !r.intent).length,
      averageConfidence: confidences.length ? Math.round((confidences.reduce((a, b) => a + b, 0) / confidences.length) * 100) / 100 : null,
      /** How many reviewed emails had each field corrected by an assistant. */
      correctionsByField: fieldErrors,
    };
  }

  // ---------- helpers ----------

  private async resolve(x: Extraction): Promise<Resolved> {
    const issues: string[] = [];
    const out: Resolved = { issues };
    const u = x.update ?? {};
    for (const [k, v] of [['receivedAt', u.receivedAt], ['repliedAt', u.repliedAt]] as const) {
      if (v && !DAY.test(v)) issues.push(`تاريخ غير صالح في ${k}: ${v}`);
      else if (v && v > todayInAbuDhabi()) issues.push(`تاريخ في المستقبل في ${k}: ${v}`);
    }
    const dept = x.project?.departmentCode;
    if (dept && !(await this.prisma.orgUnit.findUnique({ where: { code: dept } }))) issues.push(`إدارة غير معروفة: ${dept}`);
    if (u.statusCode && !(await this.prisma.status.findUnique({ where: { code: u.statusCode } }))) issues.push(`حالة غير معروفة: ${u.statusCode}`);

    if (x.intent === 'update_project') {
      if (!x.matchRef) issues.push('لم يحدد النموذج المشروع المطابق');
      else {
        const p = await this.prisma.project.findUnique({ where: { ref: x.matchRef }, select: { id: true, ref: true, confidential: true } });
        if (!p) issues.push(`المرجع ${x.matchRef} غير موجود`);
        else out.project = p;
      }
    }
    if (x.intent === 'new_project') {
      const p = x.project ?? {};
      if (!p.title) issues.push('لا يوجد عنوان للمشروع');
      const type = p.typeCode ? await this.prisma.projectType.findUnique({ where: { code: p.typeCode } }) : null;
      if (!type) issues.push(`نوع المشروع غير معروف: ${p.typeCode ?? '—'}`);
      else {
        out.typeCode = type.code;
        if (p.nature && !type.hasNature) p.nature = null;
        if (p.nature && p.nature !== 'LEGISLATIVE' && p.nature !== 'NON_LEGISLATIVE') issues.push(`طبيعة غير معروفة: ${p.nature}`);
      }
      if (p.entityName) {
        const entity = await this.matchEntity(p.entityName);
        if (!entity) issues.push(`الجهة غير موجودة في القائمة: ${p.entityName}`);
        else out.entityId = entity;
      }
      const channel = await this.prisma.channel.findUnique({ where: { nameAr: p.channelName ?? EMAIL_CHANNEL } })
        ?? await this.prisma.channel.findUnique({ where: { nameAr: EMAIL_CHANNEL } });
      out.channelId = channel?.id;
    }
    return out;
  }

  /** Exact name first, then a single entity whose name contains (or is contained in) the given one. */
  /**
   * Puts team members on a project from an email: anyone on it (from, to, cc) and anyone named in its subject or
   * text (name or alias). When none is a team member and the project has no team yet, the head of the project's
   * department becomes its lead. Never removes anyone. Same rules as tracker_auto_assign in test mode.
   */
  private async autoAssign(projectId: number, emailId: number, actor: ActorContext) {
    const email = await this.prisma.inboundEmail.findUnique({ where: { id: emailId } });
    if (!email) return;
    const recipients = Array.isArray(email.recipients) ? (email.recipients as { address?: string }[]) : [];
    const addresses = new Set([email.fromAddress, ...recipients.map((r) => r.address ?? '')].map((a) => a.trim().toLowerCase()).filter(Boolean));
    const text = ` ${normArabic(`${email.subject} ${email.bodyText ?? ''}`)} `;
    const members = await this.prisma.teamMember.findMany({ where: { active: true } });
    const found = members.filter((m) =>
      (m.email && addresses.has(m.email.toLowerCase())) ||
      [m.nameAr, ...m.aliases].some((n) => { const k = normArabic(n); return k.length >= 5 && text.includes(` ${k} `); }));
    const current = await this.prisma.projectMember.findMany({ where: { projectId } });
    let added = found.map((m) => m.id).filter((id) => !current.some((c) => c.teamMemberId === id));
    let deptLead: number | null = null;
    if (!found.length && !current.length) {
      const project = await this.prisma.project.findUnique({ where: { id: projectId }, include: { orgUnit: { include: { leadMember: true } } } });
      const lead = project?.orgUnit?.leadMember;
      if (lead?.active) { deptLead = lead.id; added = [lead.id]; }
    }
    if (!added.length) return;
    await this.prisma.projectMember.createMany({ data: added.map((teamMemberId) => ({ projectId, teamMemberId, isLead: teamMemberId === deptLead })), skipDuplicates: true });
    const names = members.filter((m) => added.includes(m.id)).map((m) => m.nameAr).sort().join('، ');
    await this.prisma.projectEvent.create({
      data: {
        projectId, kind: 'TEAM_CHANGED', source: actor.source ?? 'AGENT', actorUserId: actor.user.id, emailId,
        text: `فريق العمل: أُضيف ${names} (${deptLead ? 'رئيس الإدارة المختصة' : 'من الرسالة'})`,
        data: { added, reason: deptLead ? 'department_lead' : 'email' },
      },
    });
  }

  private async matchEntity(name: string): Promise<number | undefined> {
    const exact = await this.prisma.entity.findUnique({ where: { nameAr: name } });
    if (exact) return exact.id;
    const all = await this.prisma.entity.findMany({ where: { active: true } });
    const close = all.filter((e) => e.nameAr.includes(name) || name.includes(e.nameAr));
    return close.length === 1 ? close[0].id : undefined;
  }

  private async apply(actor: ActorContext, x: Extraction, r: Resolved, emailReceivedAt: string) {
    const u = x.update ?? {};
    if (x.intent === 'new_project') {
      const p = x.project ?? {};
      const created = await this.projects.create(actor, {
        title: p.title!,
        typeCode: r.typeCode!,
        statusCode: u.statusCode ?? undefined,
        entityId: r.entityId,
        channelId: r.channelId,
        nature: (p.nature as 'LEGISLATIVE' | 'NON_LEGISLATIVE' | null) ?? undefined,
        orgUnitCode: p.departmentCode ?? undefined,
        firstReceivedAt: u.receivedAt ?? todayInAbuDhabi(new Date(emailReceivedAt)),
      });
      if (u.repliedAt) await this.projects.replyRound(actor, created.ref, 1, { repliedAt: u.repliedAt });
      if (u.action) await this.projects.addAction(actor, created.ref, { text: u.action });
      return { id: created.id, ref: created.ref };
    }

    const ref = r.project!.ref;
    const rounds = await this.prisma.round.findMany({ where: { projectId: r.project!.id }, orderBy: { number: 'asc' } });
    const last = rounds.at(-1);
    // A reply closes the open round; a new receipt opens the next one. Both can arrive in one email.
    if (u.repliedAt && last && !last.repliedAt) await this.projects.replyRound(actor, ref, last.number, { repliedAt: u.repliedAt });
    if (u.receivedAt) {
      const lastNow = (await this.prisma.round.findFirst({ where: { projectId: r.project!.id }, orderBy: { number: 'desc' } }));
      if (!lastNow || lastNow.repliedAt) await this.projects.openRound(actor, ref, { receivedAt: u.receivedAt });
    }
    const dept = x.project?.departmentCode;
    if (u.statusCode || dept) await this.projects.update(actor, ref, { statusCode: u.statusCode ?? undefined, orgUnitCode: dept ?? undefined });
    if (u.action) await this.projects.addAction(actor, ref, { text: u.action });
    return { id: r.project!.id, ref };
  }

  private async agentUser(): Promise<AuthUser> {
    const u = await this.prisma.user.findUnique({ where: { email: AGENT_EMAIL } });
    if (!u) throw new Error('Agent user missing: run npm run db:seed');
    return { id: u.id, email: u.email, displayName: u.displayName, role: u.role, system: true };
  }

  private async reviewable(user: AuthUser, id: number) {
    const row = await this.prisma.inboundEmail.findUnique({ where: { id }, include: { project: { select: { id: true, ref: true, confidential: true } } } });
    if (!row) throw new NotFoundException('الرسالة غير موجودة');
    const visible = await this.visibleRefs(user, [row]);
    if (!this.isVisible(row, visible)) throw new NotFoundException('الرسالة غير موجودة');
    if (row.status !== EmailStatus.PENDING_REVIEW && row.status !== EmailStatus.FAILED) throw new BadRequestException('تمت معالجة هذه الرسالة');
    return row;
  }

  /** Refs, among those the emails point to, that this user may see. */
  private async visibleRefs(user: AuthUser, rows: { extraction: Prisma.JsonValue; project: { ref: string } | null }[]) {
    const refs = new Set<string>();
    for (const r of rows) {
      if (r.project) refs.add(r.project.ref);
      const m = normalize(r.extraction).value?.matchRef;
      if (m) refs.add(m);
    }
    if (!refs.size) return new Set<string>();
    const all = await this.prisma.project.findMany({ where: { ref: { in: [...refs] } }, select: { ref: true } });
    const seen = await this.prisma.project.findMany({ where: { AND: [{ ref: { in: [...refs] } }, visibleTo(user)] }, select: { ref: true } });
    const known = new Set(all.map((p) => p.ref));
    // Refs the model invented do not exist, so they hide nothing.
    return new Set([...seen.map((p) => p.ref), ...[...refs].filter((ref) => !known.has(ref))]);
  }

  /** An email about a confidential project is shown only to people who can see that project. */
  private isVisible(r: { extraction: Prisma.JsonValue; project: { ref: string } | null }, visible: Set<string>) {
    const refs = [r.project?.ref, normalize(r.extraction).value?.matchRef].filter((x): x is string => !!x);
    return refs.every((ref) => visible.has(ref));
  }
}

function errorText(e: unknown): string {
  if (e && typeof e === 'object' && 'response' in e) {
    const resp = (e as { response: unknown }).response;
    if (resp && typeof resp === 'object' && 'message' in resp) return String((resp as { message: unknown }).message);
  }
  return e instanceof Error ? e.message : String(e);
}

/** Arabic text in a comparable form: no diacritics or tatweel, one alef, ة→ه, ى→ي, only letters and digits. */
export function normArabic(t: string): string {
  return t.toLowerCase()
    .replace(/[\u064B-\u0652\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
    .replace(/[^\u0621-\u064A0-9a-z]+/g, ' ').trim();
}
