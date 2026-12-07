import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AdminController } from './admin/admin.controller';
import { AgentController, ReviewController } from './agent/agent.controller';
import { AgentService } from './agent/agent.service';
import { AuditService } from './audit/audit.service';
import { AuthGuard } from './auth/auth.guard';
import { ChatController } from './chat/chat.controller';
import { ChatService } from './chat/chat.service';
import { CalendarService } from './common/calendar.service';
import { APP_CONFIG, loadConfig } from './config';
import { DashboardController } from './dashboard/dashboard.controller';
import { DashboardService } from './dashboard/dashboard.service';
import { FeedbackController } from './feedback/feedback.controller';
import { PreferencesController } from './me/preferences.controller';
import { LookupsController } from './lookups/lookups.controller';
import { PrismaService } from './prisma/prisma.service';
import { ProjectsController } from './projects/projects.controller';
import { ProjectsService } from './projects/projects.service';

@Module({
  controllers: [ProjectsController, DashboardController, LookupsController, AdminController, AgentController, ReviewController, ChatController, FeedbackController, PreferencesController],
  providers: [
    { provide: APP_CONFIG, useFactory: () => loadConfig() },
    PrismaService,
    AuditService,
    CalendarService,
    ProjectsService,
    DashboardService,
    AgentService,
    ChatService,
    { provide: APP_GUARD, useClass: AuthGuard },
  ],
})
export class AppModule {}
