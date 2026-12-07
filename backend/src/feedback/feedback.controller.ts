import { BadRequestException, Body, Controller, Get, NotFoundException, Param, ParseIntPipe, Patch, Post, Query, Res } from '@nestjs/common';
import { Role } from '@prisma/client';
import type { Response } from 'express';
import { AuditService } from '../audit/audit.service';
import { AuthUser } from '../auth/auth.types';
import { CurrentUser, Roles } from '../auth/decorators';
import { PrismaService } from '../prisma/prisma.service';
import { FEEDBACK_STATUSES, FeedbackDto, FeedbackUpdateDto } from './feedback.dto';

const MAX_SHOT = 5 * 1024 * 1024;
const listed = {
  id: true, author: true, kind: true, priority: true, status: true, page: true, url: true, projectRef: true, checkNo: true,
  comment: true, screenshotType: true, reply: true, updatedBy: true, createdAt: true, updatedAt: true,
  itsdStatus: true, itsdAt: true, itsdTo: true, itsdError: true,
} as const;

/**
 * Testers' feedback about the app («إرسال ملاحظة» on every page, «ملاحظات الاختبار»). Same table as the n8n dashboard.
 * Not the chat's 👍/👎 (ChatMessage.rating) nor the agent quality tracker: those rate the assistant and the extraction.
 */
@Controller('feedback')
export class FeedbackController {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  /** Everyone signed in can send feedback and see the list (testers follow their own items and the team's replies). */
  @Get()
  async list(@Query('status') status?: string, @Query('mine') mine?: string, @CurrentUser() user?: AuthUser) {
    if (status && status !== 'open' && !(FEEDBACK_STATUSES as readonly string[]).includes(status)) throw new BadRequestException('unknown status');
    const rows = await this.prisma.feedback.findMany({
      where: {
        ...(status === 'open' ? { status: { not: 'DONE' } } : status ? { status } : {}),
        ...(mine === '1' && user ? { OR: [{ userId: user.id }, { author: user.email }] } : {}),
      },
      select: listed,
      orderBy: { id: 'desc' },
      take: 500,
    });
    return rows.map(({ screenshotType, ...r }) => ({ ...r, hasScreenshot: !!screenshotType, screenshotUrl: screenshotType ? `/api/feedback/${r.id}/screenshot` : null }));
  }

  @Post()
  async create(@CurrentUser() user: AuthUser, @Body() dto: FeedbackDto) {
    let screenshot: Uint8Array<ArrayBuffer> | null = null;
    let screenshotType: string | null = null;
    if (dto.screenshot) {
      const [, type, b64] = /^data:(image\/(?:png|jpeg|webp));base64,(.+)$/.exec(dto.screenshot) || [];
      screenshot = new Uint8Array(Buffer.from(b64, 'base64'));
      if (screenshot.length > MAX_SHOT) throw new BadRequestException('لقطة الشاشة أكبر من 5 ميغابايت');
      screenshotType = type;
    }
    const row = await this.prisma.feedback.create({
      data: {
        author: user.email, userId: user.id, kind: dto.kind, priority: dto.priority, page: dto.page.trim(), url: dto.url || null,
        projectRef: dto.projectRef?.trim() || null, checkNo: dto.checkNo ?? null, comment: dto.comment.trim(), screenshot, screenshotType,
      },
      select: listed,
    });
    return { ...row, hasScreenshot: !!screenshot };
  }

  @Get(':id/screenshot')
  async screenshot(@Param('id', ParseIntPipe) id: number, @Res() res: Response) {
    const row = await this.prisma.feedback.findUnique({ where: { id }, select: { screenshot: true, screenshotType: true } });
    if (!row?.screenshot || !row.screenshotType) throw new NotFoundException();
    res.setHeader('Content-Type', row.screenshotType);
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.send(Buffer.from(row.screenshot));
  }

  /** Triage: status and a reply to the tester, by the team (not read-only users). */
  @Patch(':id')
  @Roles(Role.ADMIN, Role.ASSISTANT)
  async update(@CurrentUser() user: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() dto: FeedbackUpdateDto) {
    const before = await this.prisma.feedback.findUnique({ where: { id }, select: { status: true, reply: true } });
    if (!before) throw new NotFoundException();
    const row = await this.prisma.feedback.update({
      where: { id },
      data: { status: dto.status, reply: dto.reply?.trim() || null, updatedBy: user.email, updatedAt: new Date() },
      select: listed,
    });
    await this.audit.log(this.prisma, { userId: user.id, action: 'feedback.update', entity: 'Feedback', entityId: id, before, after: { status: row.status, reply: row.reply } });
    return row;
  }
}
