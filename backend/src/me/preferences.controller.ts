import { BadRequestException, Body, Controller, Get, Put } from '@nestjs/common';
import { AuthUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators';
import { PrismaService } from '../prisma/prisma.service';

export const LANGUAGES = ['ar', 'en'] as const;

/**
 * The signed-in person's own settings. Today only the dashboard language (عربي / English, Arabic by default),
 * the same UserPreference row the n8n dashboard's switch writes (keyed by the lower-case sign-in).
 */
@Controller('me/preferences')
export class PreferencesController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async get(@CurrentUser() user: AuthUser) {
    const p = await this.prisma.userPreference.findUnique({ where: { owner: user.email.toLowerCase() } });
    return { language: p?.language ?? 'ar' };
  }

  @Put()
  async set(@Body() body: { language?: string }, @CurrentUser() user: AuthUser) {
    const language = body?.language;
    if (!language || !(LANGUAGES as readonly string[]).includes(language)) throw new BadRequestException('language must be ar or en');
    const owner = user.email.toLowerCase();
    const p = await this.prisma.userPreference.upsert({
      where: { owner },
      create: { owner, userId: user.id, language },
      update: { userId: user.id, language, updatedAt: new Date() },
    });
    return { language: p.language };
  }
}
