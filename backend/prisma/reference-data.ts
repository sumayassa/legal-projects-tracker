// Reference data: project types, statuses and response-time targets.
// Entities, intake channels and status names come from the "data" sheet of tracker_2026_v1.xlsx
// (cleaned: trimmed, double spaces collapsed, duplicates removed) in data/workbook-lists.json.
import { Holder } from '@prisma/client';

export const PROJECT_TYPES = [
  { code: 'LAWS', nameAr: 'القوانين', layout: 'A', refPrefix: 'ق', hasNature: false },
  { code: 'EMIRI_DECREES', nameAr: 'المراسيم الأميرية', layout: 'A', refPrefix: 'م', hasNature: true },
  { code: 'RULER', nameAr: 'حاكم أبوظبي', layout: 'A', refPrefix: 'ح', hasNature: false },
  { code: 'CHAIRMAN_DECISIONS', nameAr: 'قرارات رئيس المجلس التنفيذي', layout: 'A', refPrefix: 'ر', hasNature: true },
  { code: 'COUNCIL_DECISIONS', nameAr: 'قرارات المجلس التنفيذي', layout: 'A', refPrefix: 'ت', hasNature: true },
  { code: 'REGULATIONS', nameAr: 'اللوائح', layout: 'A', refPrefix: 'ل', hasNature: false },
  { code: 'POLICIES', nameAr: 'السياسات', layout: 'A', refPrefix: 'س', hasNature: false },
  { code: 'GUIDES', nameAr: 'الأدلة', layout: 'A', refPrefix: 'د', hasNature: false },
  { code: 'CIRCULARS', nameAr: 'التعاميم', layout: 'A', refPrefix: 'ع', hasNature: false },
  { code: 'INTERNAL', nameAr: 'تشريعات داخلية في المكتب', layout: 'A', refPrefix: 'ن', hasNature: false },
  { code: 'OTHER', nameAr: 'موضوعات أخرى', layout: 'A', refPrefix: 'خ', hasNature: false },
  { code: 'MEETINGS', nameAr: 'الاجتماعات', layout: 'B', refPrefix: 'اج', hasNature: false },
  { code: 'STUDIES', nameAr: 'الدراسات المقارنة', layout: 'C', refPrefix: 'در', hasNature: false },
  { code: 'SOLUTIONS', nameAr: 'الحلول القانونية المبتكرة', layout: 'C', refPrefix: 'حل', hasNature: false },
] as const;

/** Status names exactly as in the workbook, with where the project is waiting. */
export const STATUS_HOLDERS: Record<string, { code: string; holder: Holder }> = {
  'قيد الدراسة': { code: 'UNDER_STUDY', holder: 'OFFICE' },
  'قيد الإجراء': { code: 'IN_PROGRESS', holder: 'OFFICE' },
  'مع الجهة': { code: 'WITH_ENTITY', holder: 'ENTITY' },
  'مع القطاع': { code: 'WITH_SECTOR', holder: 'SECTOR' },
  'موقوف': { code: 'STOPPED', holder: 'STOPPED' },
  'مغلق': { code: 'CLOSED', holder: 'CLOSED' },
  'صدر': { code: 'ISSUED', holder: 'CLOSED' },
  'انتهى': { code: 'FINISHED', holder: 'CLOSED' },
};

/**
 * مؤشر مدة الرد على الموضوع (agreed 5 Nov 2026):
 * 20 working days for all legislation; 5 working days for Emiri decrees, Chairman of the Executive
 * Council decisions and Executive Council decisions of a non-legislative nature.
 * Assumption to confirm: "other topics", meetings, studies and innovative solutions have no target.
 */
export const LEGISLATION_TYPES = [
  'LAWS', 'EMIRI_DECREES', 'RULER', 'CHAIRMAN_DECISIONS', 'COUNCIL_DECISIONS',
  'REGULATIONS', 'POLICIES', 'GUIDES', 'CIRCULARS', 'INTERNAL',
];
/**
 * Response-time targets per department and request kind (updated 26 Nov 2026). Only إدارة التشريعات المحلية
 * has targets so far; other departments show «لا يوجد مؤشر بعد» until theirs are added.
 *   LEGISLATIVE     = دراسة تشريع: 20 working days
 *   NON_LEGISLATIVE = طلب رأي تشريعي أو طلب موافاة بقوانين أو مستندات: 5 working days
 */
export const DEPARTMENT_TARGETS: { unit: string; nature: 'LEGISLATIVE' | 'NON_LEGISLATIVE'; workingDays: number }[] = [
  { unit: 'DEPT_LOCAL_LEGISLATION', nature: 'LEGISLATIVE', workingDays: 20 },
  { unit: 'DEPT_LOCAL_LEGISLATION', nature: 'NON_LEGISLATIVE', workingDays: 5 },
];

/** The legal office's structure (agreed 9 Nov 2026). Parents are listed before their children. */
export const ORG_UNITS: { code: string; nameAr: string; level: 'GENERAL' | 'SECTOR' | 'DEPARTMENT'; parent: string | null }[] = [
  { code: 'LEGAL_AFFAIRS', nameAr: 'الشؤون القانونية والتشريعات', level: 'GENERAL', parent: null },
  { code: 'SECTOR_ADVISORY', nameAr: 'قطاع الاستشارات القانونية', level: 'SECTOR', parent: 'LEGAL_AFFAIRS' },
  { code: 'DEPT_ADVISORY', nameAr: 'إدارة الاستشارات القانونية', level: 'DEPARTMENT', parent: 'SECTOR_ADVISORY' },
  { code: 'DEPT_DECISIONS', nameAr: 'إدارة القرارات', level: 'DEPARTMENT', parent: 'SECTOR_ADVISORY' },
  { code: 'SECTOR_LEGISLATION', nameAr: 'قطاع التشريعات', level: 'SECTOR', parent: 'LEGAL_AFFAIRS' },
  { code: 'DEPT_LOCAL_LEGISLATION', nameAr: 'إدارة التشريعات المحلية', level: 'DEPARTMENT', parent: 'SECTOR_LEGISLATION' },
  { code: 'DEPT_FEDERAL_LEGISLATION', nameAr: 'إدارة التشريعات الاتحادية', level: 'DEPARTMENT', parent: 'SECTOR_LEGISLATION' },
];

/**
 * Known mailboxes. «منجز» (rule of 26 Nov 2026): Legal Operations or the DG office sends the final outcome (not a
 * clarification) to the requesting entity or to anyone outside the legal affairs. The legal affairs' own mailboxes
 * (OPERATIONS, DEPARTMENT_TEAM, DG_OFFICE) and team members count as inside. Add the DG office mailbox here (or in
 * the MailboxRole table).
 */
export const MAILBOX_ROLES: { address: string; names: string[]; role: string; orgUnitCode?: string; note?: string }[] = [
  { address: 'legaloperations@ecouncil.ae', names: ['Legal Operations', 'العمليات القانونية'], role: 'OPERATIONS' },
  { address: 'legislationsteam2@ecouncil.ae', names: ['Legislations Team 2', 'LegislationsTeam2'], role: 'DEPARTMENT_TEAM' },
];
