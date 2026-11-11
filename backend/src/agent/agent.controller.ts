import { Body, Controller, Get, HttpCode, Param, ParseIntPipe, Post, Query, UseGuards } from '@nestjs/common';
import { EmailStatus } from '@prisma/client';
import { AuthUser } from '../auth/auth.types';
import { CurrentUser, Public, Roles } from '../auth/decorators';
import { AgentSignatureGuard } from './agent-signature.guard';
import { EmailUpdateDto, ReviewApplyDto } from './agent.dto';
import { AgentService } from './agent.service';

/** Called by n8n only, signed with AGENT_WEBHOOK_SECRET (no user sign-in). */
@Controller('agent')
@Public()
@UseGuards(AgentSignatureGuard)
export class AgentController {
  constructor(private readonly agent: AgentService) {}

  @Get('context')
  context() {
    return this.agent.context();
  }

  @Post('email-updates')
  @HttpCode(200)
  ingest(@Body() dto: EmailUpdateDto) {
    return this.agent.ingest(dto);
  }
}

/** The review queue for emails the agent did not apply on its own, and the quality tracker. */
@Controller()
export class ReviewController {
  constructor(private readonly agent: AgentService) {}

  @Get('review')
  @Roles('ASSISTANT', 'ADMIN')
  list(@CurrentUser() user: AuthUser, @Query('status') status?: string) {
    const all = Object.values(EmailStatus) as string[];
    const wanted = (status ? status.split(',') : ['PENDING_REVIEW', 'FAILED']).filter((s) => all.includes(s)) as EmailStatus[];
    return this.agent.reviewList(user, wanted);
  }

  @Post('review/:id/apply')
  @Roles('ASSISTANT', 'ADMIN')
  @HttpCode(200)
  apply(@CurrentUser() user: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() dto: ReviewApplyDto) {
    return this.agent.reviewApply(user, id, dto.extraction);
  }

  @Post('review/:id/dismiss')
  @Roles('ASSISTANT', 'ADMIN')
  @HttpCode(200)
  dismiss(@CurrentUser() user: AuthUser, @Param('id', ParseIntPipe) id: number) {
    return this.agent.reviewDismiss(user, id);
  }

  @Get('agent-quality')
  @Roles('ASSISTANT', 'ADMIN')
  quality(@Query('since') since?: string) {
    return this.agent.quality(since && /^\d{4}-\d{2}-\d{2}$/.test(since) ? new Date(`${since}T00:00:00Z`) : undefined);
  }
}
