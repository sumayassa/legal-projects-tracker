/** Response-time target (مؤشر مدة الرد على الموضوع) per round. */
import { Calendar, DateLike, workingDaysBetween } from './working-days';

export type Nature = 'LEGISLATIVE' | 'NON_LEGISLATIVE';

export interface SlaRuleLike {
  orgUnitId: number;
  nature: Nature | null;
  workingDays: number;
}

export interface UnitLike {
  id: number;
  parentId: number | null;
}

/** Why a project has no target, or how it was found. */
export type TargetNote = 'NO_DEPARTMENT' | 'NO_KPI' | 'NATURE_ASSUMED' | null;

export interface Target {
  workingDays: number | null;
  note: TargetNote;
}

/**
 * The response-time target of a project, from its department of the legal office and its request kind
 * (LEGISLATIVE = دراسة تشريع, NON_LEGISLATIVE = طلب رأي أو تزويد بقوانين أو مستندات).
 * A department without rules uses its sector's, then the general department's. A project whose request kind
 * is not set gets the department's general rule if it has one, otherwise the LEGISLATIVE target (marked as assumed).
 */
export function targetInfo(rules: SlaRuleLike[], units: UnitLike[], orgUnitId: number | null | undefined, nature: Nature | null | undefined): Target {
  if (!orgUnitId) return { workingDays: null, note: 'NO_DEPARTMENT' };
  const seen = new Set<number>();
  for (let id: number | null = orgUnitId; id && !seen.has(id); id = units.find((u) => u.id === id)?.parentId ?? null) {
    seen.add(id);
    const own = rules.filter((r) => r.orgUnitId === id);
    if (!own.length) continue;
    if (nature) {
      const exact = own.find((r) => r.nature === nature) ?? own.find((r) => r.nature === null);
      if (exact) return { workingDays: exact.workingDays, note: null };
      continue;
    }
    const general = own.find((r) => r.nature === null);
    if (general) return { workingDays: general.workingDays, note: null };
    const legislative = own.find((r) => r.nature === 'LEGISLATIVE');
    if (legislative) return { workingDays: legislative.workingDays, note: 'NATURE_ASSUMED' };
  }
  return { workingDays: null, note: 'NO_KPI' };
}

export function targetFor(rules: SlaRuleLike[], units: UnitLike[], orgUnitId: number | null | undefined, nature: Nature | null | undefined): number | null {
  return targetInfo(rules, units, orgUnitId, nature).workingDays;
}

export type SlaState = 'WITHIN' | 'OVER' | 'NO_TARGET';

export interface RoundSla {
  workingDays: number;
  open: boolean;
  target: number | null;
  state: SlaState;
  overBy: number;
}

export function roundSla(
  round: { receivedAt: DateLike; repliedAt: DateLike | null },
  target: number | null,
  today: DateLike,
  cal: Calendar,
): RoundSla {
  const open = !round.repliedAt;
  const workingDays = workingDaysBetween(round.receivedAt, round.repliedAt ?? today, cal);
  if (target === null) return { workingDays, open, target, state: 'NO_TARGET', overBy: 0 };
  const overBy = Math.max(0, workingDays - target);
  return { workingDays, open, target, state: overBy > 0 ? 'OVER' : 'WITHIN', overBy };
}
