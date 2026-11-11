/**
 * The contract between the mailbox model (DeepSeek via n8n) and the API.
 * The prompt and JSON schema live here so they are versioned with the code; n8n fetches them
 * from GET /api/agent/context on every run instead of keeping its own copy.
 */

export const PROMPT_VERSION = '2026-11-10.3';

export type Intent = 'new_project' | 'update_project' | 'not_relevant';

export interface Extraction {
  intent: Intent;
  confidence: number;
  matchRef: string | null;
  project?: { title?: string | null; typeCode?: string | null; entityName?: string | null; channelName?: string | null; nature?: string | null; departmentCode?: string | null };
  update?: { statusCode?: string | null; receivedAt?: string | null; repliedAt?: string | null; action?: string | null };
  confidentialHint?: boolean;
  reason?: string;
  /** Certainty (0 to 1) per filled field, keyed by FIELD_CONFIDENCE_KEYS; keys the model left empty are absent. */
  fieldConfidence?: Partial<Record<FieldConfidenceKey, number>>;
}

/** Fields the model rates one by one, shown next to each field on the review screen. */
export const FIELD_CONFIDENCE_KEYS = [
  'intent', 'matchRef', 'title', 'typeCode', 'nature', 'entityName', 'departmentCode',
  'statusCode', 'action', 'receivedAt', 'repliedAt',
] as const;
export type FieldConfidenceKey = (typeof FIELD_CONFIDENCE_KEYS)[number];

const nullableString = { type: ['string', 'null'] };
const nullableScore = { type: ['number', 'null'], minimum: 0, maximum: 1 };

/** JSON schema for the model's answer (SGLang `response_format: json_schema`). */
export const EXTRACTION_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['intent', 'confidence', 'matchRef', 'project', 'update', 'confidentialHint', 'reason', 'fieldConfidence'],
  properties: {
    intent: { type: 'string', enum: ['new_project', 'update_project', 'not_relevant'] },
    confidence: { type: 'number', minimum: 0, maximum: 1 },
    matchRef: nullableString,
    project: {
      type: 'object',
      additionalProperties: false,
      required: ['title', 'typeCode', 'entityName', 'channelName', 'nature', 'departmentCode'],
      properties: {
        title: nullableString,
        typeCode: nullableString,
        entityName: nullableString,
        channelName: nullableString,
        nature: { type: ['string', 'null'], enum: ['LEGISLATIVE', 'NON_LEGISLATIVE', null] },
        departmentCode: nullableString,
      },
    },
    update: {
      type: 'object',
      additionalProperties: false,
      required: ['statusCode', 'receivedAt', 'repliedAt', 'action'],
      properties: {
        statusCode: nullableString,
        receivedAt: nullableString,
        repliedAt: nullableString,
        action: nullableString,
      },
    },
    confidentialHint: { type: 'boolean' },
    reason: { type: 'string' },
    fieldConfidence: {
      type: 'object',
      additionalProperties: false,
      required: [...FIELD_CONFIDENCE_KEYS],
      properties: Object.fromEntries(FIELD_CONFIDENCE_KEYS.map((k) => [k, nullableScore])),
    },
  },
} as const;

export interface PromptLists {
  types: { code: string; nameAr: string; hasNature: boolean }[];
  statuses: { code: string; nameAr: string }[];
  entities: string[];
  channels: string[];
  departments: { code: string; nameAr: string; sector: string | null }[];
  projects: { ref: string; title: string; type: string; entity: string | null; status: string }[];
}

export function systemPrompt(lists: PromptLists): string {
  return [
    'أنت مساعد يقرأ رسائل البريد الواردة إلى مكتب الشؤون القانونية ويستخرج منها تحديثات المشاريع التشريعية.',
    'You read one email sent to a government legal office and return ONE JSON object matching the schema. No prose.',
    '',
    'Decide the intent:',
    '- "update_project": the email is about a project in the list below. Put its ref in matchRef. Match on subject, title, entity and reference numbers in the text. Only match when you are sure; otherwise use new_project or a low confidence.',
    '- "new_project": a new draft or request reaches the office (a law, decree, decision, regulation, policy, guide, circular, meeting, study, legal solution...). matchRef = null.',
    '- "not_relevant": newsletters, auto-replies, meeting invites without a project, spam.',
    '',
    'Fields:',
    '- project.title: the project subject in Arabic, as written in the email, without "مشروع" prefixes when possible.',
    '- project.typeCode: one code from TYPES. project.nature: only for types marked hasNature; NON_LEGISLATIVE when the decree or decision is administrative / of a non-legislative nature, LEGISLATIVE when it creates or amends legal rules, null if unclear.',
    '- project.entityName: the government entity concerned, copied EXACTLY from ENTITIES, or null if none fits.',
    '- project.channelName: from CHANNELS; normally "البريد الإلكتروني".',
    '- project.departmentCode: the department of the legal office that handles or now receives the project, as a code from DEPARTMENTS, only when the email names it or it is assigned or transferred to it ("أحيل إلى", "إدارة التشريعات الاتحادية"...). null otherwise; never guess.',
    '- update.receivedAt: Gregorian date YYYY-MM-DD when the office RECEIVED a draft or a new version needing its reply (the email date if the email itself delivers it).',
    '- update.repliedAt: YYYY-MM-DD when the email shows the office SENT its reply or comments.',
    '- update.statusCode: from STATUSES when the email clearly shows a new status (e.g. sent back to the entity → WITH_ENTITY; issued/published → ISSUED). null if unchanged.',
    '- update.action: one short Arabic sentence describing what happened (آخر إجراء).',
    '- confidentialHint: true ONLY when the subject or the main message marks THIS project or document as سري / سري للغاية / مقيد / confidential / restricted. Ignore standard email footers and disclaimers (e.g. "هذه الرسالة وأي مرفقات بها سرية", "This email and any attachments are confidential", legal notices under the signature); they appear on every email and are not a reason. false otherwise.',
    '- confidence: 0 to 1, your certainty about intent, matchRef and type together.',
    '- reason: one short Arabic sentence explaining your decision.',
    '- fieldConfidence: for each field you filled (intent, matchRef, title, typeCode, nature, entityName, departmentCode, statusCode, action, receivedAt, repliedAt), your certainty 0 to 1 that THAT value is right. Use null for fields you left null. Be honest: lower when you inferred rather than read it in the email.',
    'Never invent dates, refs or entities. Use null when the email does not say.',
    'Text after a line "--- Attached email N ---" is an email attached to this one (often the entity\'s original request or reply). Read it as part of the same message.',
    'Answer at once with the JSON object. Do not write out your reasoning; keep "reason" to one sentence.',
    '',
    `TYPES: ${JSON.stringify(lists.types)}`,
    `STATUSES: ${JSON.stringify(lists.statuses)}`,
    `CHANNELS: ${JSON.stringify(lists.channels)}`,
    `DEPARTMENTS: ${JSON.stringify(lists.departments)}`,
    `ENTITIES: ${JSON.stringify(lists.entities)}`,
    `PROJECTS (open and recent): ${JSON.stringify(lists.projects)}`,
  ].join('\n');
}

export function userPrompt(email: { from: string; subject: string; receivedAt: string; bodyText?: string }): string {
  return [
    `From: ${email.from}`,
    `Date: ${email.receivedAt}`,
    `Subject: ${email.subject}`,
    '',
    (email.bodyText ?? '').slice(0, 12000),
  ].join('\n');
}

/** Keeps only known keys with a number from 0 to 1; undefined when none are left. */
function scores(v: unknown): Extraction['fieldConfidence'] {
  if (!v || typeof v !== 'object') return undefined;
  const out: Partial<Record<FieldConfidenceKey, number>> = {};
  for (const k of FIELD_CONFIDENCE_KEYS) {
    const n = (v as Record<string, unknown>)[k];
    if (typeof n === 'number' && n >= 0 && n <= 1) out[k] = n;
  }
  return Object.keys(out).length ? out : undefined;
}

/** Shapes untrusted model output into an Extraction, or explains why it cannot. */
export function normalize(raw: unknown): { value?: Extraction; error?: string } {
  if (!raw || typeof raw !== 'object') return { error: 'المخرجات ليست كائن JSON' };
  const r = raw as Record<string, unknown>;
  const intent = r.intent;
  if (intent !== 'new_project' && intent !== 'update_project' && intent !== 'not_relevant') return { error: 'نية غير معروفة' };
  const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim().replace(/\s+/g, ' ') : null);
  const obj = (v: unknown) => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});
  const p = obj(r.project);
  const u = obj(r.update);
  const confidence = typeof r.confidence === 'number' && r.confidence >= 0 && r.confidence <= 1 ? r.confidence : 0;
  return {
    value: {
      intent,
      confidence,
      matchRef: str(r.matchRef),
      project: { title: str(p.title), typeCode: str(p.typeCode), entityName: str(p.entityName), channelName: str(p.channelName), nature: str(p.nature), departmentCode: str(p.departmentCode) },
      update: { statusCode: str(u.statusCode), receivedAt: str(u.receivedAt), repliedAt: str(u.repliedAt), action: str(u.action) },
      confidentialHint: r.confidentialHint === true,
      reason: str(r.reason) ?? undefined,
      fieldConfidence: scores(r.fieldConfidence),
    },
  };
}

/** Fields compared between the model's proposal and what was applied, for the quality tracker. */
export const QUALITY_FIELDS = {
  intent: (e: Extraction) => e.intent,
  matchRef: (e: Extraction) => e.matchRef,
  typeCode: (e: Extraction) => e.project?.typeCode ?? null,
  entityName: (e: Extraction) => e.project?.entityName ?? null,
  nature: (e: Extraction) => e.project?.nature ?? null,
  departmentCode: (e: Extraction) => e.project?.departmentCode ?? null,
  statusCode: (e: Extraction) => e.update?.statusCode ?? null,
  receivedAt: (e: Extraction) => e.update?.receivedAt ?? null,
  repliedAt: (e: Extraction) => e.update?.repliedAt ?? null,
} as const;
