/**
 * Working-day arithmetic for the response-time target (مؤشر مدة الرد).
 *
 * Rule: the days counted for a round are the working days AFTER the date received, up to and
 * including the date replied (or today while the round is still open). A reply on the same day
 * counts as 0. Weekends (default Saturday and Sunday, UAE) and official holidays are excluded.
 * All dates are calendar dates handled in UTC as YYYY-MM-DD, so time zones never shift a day.
 */

export type DateLike = Date | string;

/** JS getUTCDay(): 0 = Sunday ... 6 = Saturday. */
export const DEFAULT_WEEKEND: readonly number[] = [6, 0];

export function toDay(d: DateLike): string {
  if (typeof d === 'string') return d.slice(0, 10);
  return d.toISOString().slice(0, 10);
}

function dayToUtc(day: string): number {
  return Date.parse(`${day}T00:00:00Z`);
}

const DAY_MS = 86_400_000;

export interface Calendar {
  holidays: ReadonlySet<string>;
  weekend?: readonly number[];
}

export function isWorkingDay(d: DateLike, cal: Calendar): boolean {
  const day = toDay(d);
  const dow = new Date(dayToUtc(day)).getUTCDay();
  return !(cal.weekend ?? DEFAULT_WEEKEND).includes(dow) && !cal.holidays.has(day);
}

/** Working days in (start, end]. Returns 0 when end is on or before start. */
export function workingDaysBetween(start: DateLike, end: DateLike, cal: Calendar): number {
  const s = dayToUtc(toDay(start));
  const e = dayToUtc(toDay(end));
  let n = 0;
  for (let t = s + DAY_MS; t <= e; t += DAY_MS) {
    if (isWorkingDay(new Date(t), cal)) n++;
  }
  return n;
}

/** Calendar days in (start, end]. Used where the business asks for calendar days. */
export function calendarDaysBetween(start: DateLike, end: DateLike): number {
  return Math.max(0, Math.round((dayToUtc(toDay(end)) - dayToUtc(toDay(start))) / DAY_MS));
}

/** Parses a WEEKEND_DAYS setting such as "6,0" into day numbers. */
export function parseWeekend(value: string | undefined): number[] {
  if (!value) return [...DEFAULT_WEEKEND];
  return value.split(',').map((x) => Number(x.trim())).filter((x) => Number.isInteger(x) && x >= 0 && x <= 6);
}
