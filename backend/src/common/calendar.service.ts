import { Inject, Injectable } from '@nestjs/common';
import { APP_CONFIG, AppConfig } from '../config';
import { PrismaService } from '../prisma/prisma.service';
import { Calendar, toDay } from './working-days';

/** Business time zone: dates are Abu Dhabi calendar dates. */
export const TIME_ZONE = 'Asia/Dubai';

/** Today's calendar date in Abu Dhabi as YYYY-MM-DD. */
export function todayInAbuDhabi(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

/** Parses "YYYY-MM-DD" into a UTC midnight Date for @db.Date columns. */
export function parseDay(value: string): Date {
  return new Date(`${toDay(value)}T00:00:00Z`);
}

@Injectable()
export class CalendarService {
  constructor(private readonly prisma: PrismaService, @Inject(APP_CONFIG) private readonly cfg: AppConfig) {}

  async load(): Promise<Calendar> {
    const rows = await this.prisma.holiday.findMany({ select: { date: true } });
    return { holidays: new Set(rows.map((r) => toDay(r.date))), weekend: this.cfg.weekend };
  }

  today(): string {
    return process.env.TODAY_OVERRIDE ?? todayInAbuDhabi();
  }
}
