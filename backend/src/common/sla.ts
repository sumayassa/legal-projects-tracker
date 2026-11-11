/** Response-time target (مؤشر مدة الرد على الموضوع) per round. */
import { Calendar, DateLike, workingDaysBetween } from './working-days';

export type Nature = 'LEGISLATIVE' | 'NON_LEGISLATIVE';

export interface SlaRuleLike {
  typeId: number;
  nature: Nature | null;
  workingDays: number;
}

/**
 * The target that applies to a project: a rule for its type and nature wins over the type's
 * general rule. A project whose nature is not set gets the general rule (20 working days), so the
 * 5-day target applies only once someone marks the project as non-legislative.
 */
export function targetFor(rules: SlaRuleLike[], typeId: number, nature: Nature | null | undefined): number | null {
  if (nature) {
    const specific = rules.find((r) => r.typeId === typeId && r.nature === nature);
    if (specific) return specific.workingDays;
  }
  const general = rules.find((r) => r.typeId === typeId && r.nature === null);
  return general ? general.workingDays : null;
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
