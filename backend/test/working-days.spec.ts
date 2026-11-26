import { describe, expect, it } from 'vitest';
import { calendarDaysBetween, isWorkingDay, parseWeekend, workingDaysBetween } from '../src/common/working-days';
import { roundSla, targetFor, targetInfo } from '../src/common/sla';

const cal = { holidays: new Set(['2026-12-02', '2026-12-03']) }; // UAE National Day (example)

describe('working days', () => {
  it('skips Saturday and Sunday', () => {
    expect(isWorkingDay('2026-11-06', cal)).toBe(true); // Friday
    expect(isWorkingDay('2026-11-07', cal)).toBe(false); // Saturday
    expect(isWorkingDay('2026-11-08', cal)).toBe(false); // Sunday
  });

  it('counts days after the received date up to and including the reply date', () => {
    expect(workingDaysBetween('2026-11-02', '2026-11-02', cal)).toBe(0); // same day
    expect(workingDaysBetween('2026-11-02', '2026-11-06', cal)).toBe(4); // Mon -> Fri
    expect(workingDaysBetween('2026-11-06', '2026-11-09', cal)).toBe(1); // Fri -> Mon over a weekend
  });

  it('excludes official holidays', () => {
    // Mon 30 Nov -> Fri 4 Dec: Tue 1, Wed 2 (holiday), Thu 3 (holiday), Fri 4 = 2 working days
    expect(workingDaysBetween('2026-11-30', '2026-12-04', cal)).toBe(2);
  });

  it('returns 0 when the end is before the start', () => {
    expect(workingDaysBetween('2026-11-10', '2026-11-02', cal)).toBe(0);
  });

  it('counts calendar days when asked', () => {
    expect(calendarDaysBetween('2026-11-02', '2026-11-09')).toBe(7);
  });

  it('reads a custom weekend setting', () => {
    expect(parseWeekend('5,6')).toEqual([5, 6]);
    expect(parseWeekend(undefined)).toEqual([6, 0]);
  });
});

describe('response-time target', () => {
  // 1 = general department, 2 = legislation sector, 3 = local legislation, 4 = federal legislation
  const units = [{ id: 1, parentId: null }, { id: 2, parentId: 1 }, { id: 3, parentId: 2 }, { id: 4, parentId: 2 }];
  const rules = [
    { orgUnitId: 3, nature: 'LEGISLATIVE' as const, workingDays: 20 },
    { orgUnitId: 3, nature: 'NON_LEGISLATIVE' as const, workingDays: 5 },
  ];

  it('uses 20 working days for a legislation study in local legislation', () => {
    expect(targetInfo(rules, units, 3, 'LEGISLATIVE')).toEqual({ workingDays: 20, note: null });
  });

  it('uses 5 working days for an opinion or documents request', () => {
    expect(targetFor(rules, units, 3, 'NON_LEGISLATIVE')).toBe(5);
  });

  it('assumes a legislation study while the request kind is not set', () => {
    expect(targetInfo(rules, units, 3, null)).toEqual({ workingDays: 20, note: 'NATURE_ASSUMED' });
  });

  it('has no target for other departments, or without a department', () => {
    expect(targetInfo(rules, units, 4, 'LEGISLATIVE')).toEqual({ workingDays: null, note: 'NO_KPI' });
    expect(targetInfo(rules, units, null, 'LEGISLATIVE')).toEqual({ workingDays: null, note: 'NO_DEPARTMENT' });
  });

  it('uses the sector rule for a department without its own', () => {
    expect(targetFor([...rules, { orgUnitId: 2, nature: null, workingDays: 15 }], units, 4, 'NON_LEGISLATIVE')).toBe(15);
  });

  it('flags a round that took longer than the target', () => {
    const r = roundSla({ receivedAt: '2026-11-02', repliedAt: '2026-11-13' }, 5, '2026-11-20', cal);
    expect(r).toEqual({ workingDays: 9, open: false, target: 5, state: 'OVER', overBy: 4 });
  });

  it('measures an open round up to today', () => {
    const r = roundSla({ receivedAt: '2026-11-02', repliedAt: null }, 20, '2026-11-06', cal);
    expect(r.state).toBe('WITHIN');
    expect(r.open).toBe(true);
    expect(r.workingDays).toBe(4);
  });
});
