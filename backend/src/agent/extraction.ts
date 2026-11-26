/**
 * The contract between the mailbox model (DeepSeek via n8n) and the API.
 * The prompt and JSON schema live here so they are versioned with the code; n8n fetches them
 * from GET /api/agent/context on every run instead of keeping its own copy.
 */

export const PROMPT_VERSION = '2026-11-26.2';

export type Intent = 'new_project' | 'update_project' | 'not_relevant';
export const MESSAGE_ROLES = ['REQUEST', 'REPLY', 'COMPLETION', 'INTERNAL', 'OTHER'] as const;
export type MessageRole = (typeof MESSAGE_ROLES)[number];

export interface Extraction {
  intent: Intent;
  confidence: number;
  matchRef: string | null;
  project?: { title?: string | null; typeCode?: string | null; entityName?: string | null; channelName?: string | null; nature?: string | null; departmentCode?: string | null;
    typeReason?: string | null; natureReason?: string | null };
  update?: { statusCode?: string | null; receivedAt?: string | null; repliedAt?: string | null; action?: string | null };
  /** The role of each message of the email chain (numbered oldest first by the mailbox workflow). */
  messages?: { n: number; role: MessageRole; date: string | null }[];
  /** People of the legal office working on the project, read from the chain: who does what. */
  assignees?: Assignee[];
  /** The code printed at the end of the input; proves the model read the email to its end. */
  endCode?: string | null;
  confidentialHint?: boolean;
  reason?: string;
  /** Certainty (0 to 1) per filled field, keyed by FIELD_CONFIDENCE_KEYS; keys the model left empty are absent. */
  fieldConfidence?: Partial<Record<FieldConfidenceKey, number>>;
}

export interface Assignee {
  name: string;
  email: string | null;
  /** What they work on, in Arabic (دراسة المشروع، إعداد الرد...). */
  task: string | null;
  lead: boolean;
  /** Message number and the words that show it. */
  evidence: string | null;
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
  required: ['intent', 'confidence', 'matchRef', 'project', 'update', 'messages', 'assignees', 'confidentialHint', 'reason', 'fieldConfidence', 'endCode'],
  properties: {
    intent: { type: 'string', enum: ['new_project', 'update_project', 'not_relevant'] },
    confidence: { type: 'number', minimum: 0, maximum: 1 },
    matchRef: nullableString,
    project: {
      type: 'object',
      additionalProperties: false,
      required: ['title', 'typeCode', 'typeReason', 'entityName', 'channelName', 'nature', 'natureReason', 'departmentCode'],
      properties: {
        typeReason: nullableString,
        natureReason: nullableString,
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
    messages: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['n', 'role', 'date'],
        properties: { n: { type: 'integer', minimum: 1 }, role: { type: 'string', enum: [...MESSAGE_ROLES] }, date: nullableString },
      },
    },
    assignees: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['name', 'email', 'task', 'lead', 'evidence'],
        properties: { name: { type: 'string' }, email: nullableString, task: nullableString, lead: { type: 'boolean' }, evidence: nullableString },
      },
    },
    endCode: nullableString,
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
  types: { code: string; nameAr: string; hasNature?: boolean }[];
  statuses: { code: string; nameAr: string }[];
  entities: string[];
  channels: string[];
  departments: { code: string; nameAr: string; sector: string | null }[];
  projects: { ref: string; title: string; type: string; entity: string | null; status: string }[];
}

export function systemPrompt(lists: PromptLists): string {
  return [
    'أنت مساعد يقرأ رسائل البريد الواردة إلى مكتب الشؤون القانونية ويستخرج منها تحديثات المشاريع التشريعية.',
    'You read one email sent to a government legal office (the Executive Council\'s legal affairs, mailbox LegalOperations) and return ONE JSON object matching the schema. No prose.',
    'Read ALL of the input: every message of the chain, every attachment text, to the END OF INPUT line.',
    '',
    'The input is split into numbered messages "=== Message N of M ===", oldest first: the email itself is the newest, the others are the earlier messages quoted in it or attached to it. Each has From, To, Cc, Date (YYYY-MM-DD, already read by the system) and Subject.',
    'messages: one entry for EVERY message number 1..M, with its role:',
    '- REQUEST: a draft, request, new version or the entity\'s answer reaches the legal office and needs its study, opinion or reply (sent TO LegalOperations, the legal affairs, a legal department or the DG office by an entity, a sector or the Executive Council secretariat).',
    '- REPLY: the legal office SENDS its reply, opinion, comments or reviewed draft back to the one who asked (entity, sector, secretariat).',
    '- COMPLETION: Legal Operations (LegalOperations) or the DG office sends the FINAL outcome to the requesting entity or to anyone outside the legal affairs: the final opinion, the final reply, the final or approved draft, "تم الانتهاء". The message must mean the work is done. A clarification, a question, a request for missing documents or information, an interim note or an acknowledgement sent out is NOT completion: mark it REPLY. The system also checks the sender and recipients.',
    '- INTERNAL: forwarding, assignment or discussion inside the legal office (LegalOperations to a department and the like), reminders, acknowledgements ("تم الاستلام").',
    '- OTHER: anything else (newsletters, meeting logistics, signatures only).',
    '  date: copy the Date of that message; only if it says "not readable" or "unknown", give the date written in the message as YYYY-MM-DD (dates are written day first: 28-7-2026 = 28 July), else null.',
    'The system counts the rounds from these roles (a REQUEST opens a round, the next REPLY closes it), so be careful and complete.',
    '',
    'Decide the intent:',
    '- "update_project": the email is about a project in the list below. Put its ref in matchRef. Match on subject, title, entity and reference numbers in the text. Only match when you are sure; otherwise use new_project or a low confidence.',
    '- "new_project": a new draft or request reaches the office (a law, decree, decision, regulation, policy, guide, circular, meeting, study, legal solution...). matchRef = null.',
    '- "not_relevant": newsletters, auto-replies, meeting invites without a project, spam.',
    '',
    'Fields:',
    '- project.title: the project subject in Arabic, as written in the email, without "مشروع" prefixes when possible.',
    '- project.typeCode: one code from TYPES. Decide from the instrument that will be ISSUED, not from words inside its title:',
    '  * a decision of the Executive Council, including "قرار إداري" and decisions that approve a guide, policy, procedure or delegation and go to the Executive Council or its committees → COUNCIL_DECISIONS; a decision of the Chairman of the Executive Council ("قرار رئيس المجلس التنفيذي") → CHAIRMAN_DECISIONS; "مرسوم أميري" → EMIRI_DECREES; "قانون" → LAWS.',
    '  * "اعتماد دليل ..." inside a decision is still a decision (COUNCIL_DECISIONS or CHAIRMAN_DECISIONS); GUIDES / POLICIES / REGULATIONS only when the document itself is reviewed without a decision issuing it.',
    '  * Use the letterhead and reference numbers of the attachments, the sender (e.g. the Executive Council secretariat), the recipients, the subject and the decision title. SIGNALS below lists what the system found; weigh it, but read the text.',
    '- project.typeReason: one short Arabic sentence with the EVIDENCE for typeCode (quote the words, say where: الموضوع، المرفق، الترويسة، المرسل).',
    '- project.nature: the KIND OF REQUEST, for every project type. It sets the response-time target, so read what the office is ASKED to do:',
    '  * LEGISLATIVE (تشريعي) = دراسة التشريعات: the office is asked to study, review, draft or comment on a draft instrument (مشروع قانون، مرسوم، قرار، لائحة، سياسة، دليل، تعميم...): "دراسة المشروع"، "مراجعة المسودة"، "إبداء الملاحظات على المشروع المرفق"، "الصياغة"، a new version of a draft.',
    '  * NON_LEGISLATIVE (غير تشريعي) = طلب آراء تشريعية أو طلب موافاتهم بقوانين أو مستندات: the office is asked for its legal or legislative OPINION on a question with no draft to study ("طلب رأي"، "إبداء الرأي القانوني في"، "الاستفسار عن"، "مدى جواز")، or to SEND copies of laws, decisions or documents ("موافاتنا بنسخة من"، "تزويدنا بالقانون"، "إرسال المستندات").',
    '  * A draft attached for study is LEGISLATIVE even when the letter asks for "مرئياتكم" or "رأيكم" on it. What the instrument is about (appointments, boards, fees...) does not decide it.',
    '  * null only when the email does not show what is asked. project.natureReason: one short Arabic sentence with the evidence (quote what is asked).',
    '- project.entityName: the government entity concerned, copied EXACTLY from ENTITIES, or null if none fits.',
    '- project.channelName: from CHANNELS; normally "البريد الإلكتروني".',
    '- project.departmentCode: the department of the legal office that handles or now receives the project, as a code from DEPARTMENTS, only when the email names it or it is assigned or transferred to it ("أحيل إلى", "إدارة التشريعات الاتحادية"...). null otherwise; never guess.',
    '- update.receivedAt: YYYY-MM-DD of the FIRST REQUEST message (the oldest time the office received it). update.repliedAt: YYYY-MM-DD of the last REPLY. The system checks both against the messages.',
    '- update.statusCode: from STATUSES when the email clearly shows a new status (e.g. sent back to the entity → WITH_ENTITY; issued/published → ISSUED). Use FINISHED/CLOSED only when Legal Operations or the DG office emailed the requesting entity or someone outside the legal affairs (a COMPLETION message) and no new request came after it. null if unchanged.',
    '- update.action: one short Arabic sentence describing what happened last (آخر إجراء).',
    '- confidentialHint: true ONLY when the subject or the main message marks THIS project or document as سري / سري للغاية / مقيد / confidential / restricted. Ignore standard email footers and disclaimers (e.g. "هذه الرسالة وأي مرفقات بها سرية", "This email and any attachments are confidential", legal notices under the signature); they appear on every email and are not a reason. false otherwise.',
    '- confidence: 0 to 1, your certainty about intent, matchRef and type together.',
    '- reason: one short Arabic sentence explaining your decision.',
    '- fieldConfidence: for each field you filled (intent, matchRef, title, typeCode, nature, entityName, departmentCode, statusCode, action, receivedAt, repliedAt), your certainty 0 to 1 that THAT value is right. Use null for fields you left null. Be honest: lower when you inferred rather than read it in the email.',
    '- assignees: the people INSIDE the legal office who work on this project, from the whole chain: the one it is assigned or forwarded to ("يرجى التكرم بدراسة"، "للاطلاع والدراسة"، "أحيل إلى"، "المستشار المختص")، who studies it, drafts or sends the reply, or reports it done. Not the entity\'s or sector\'s staff, not people only in copy, not signatures of other bodies. For each: name (in Arabic as written in the text or signature), email (their address when shown, else null), task (short Arabic: what they do, e.g. "دراسة المشروع"، "إعداد الرد"، "مراجعة الصياغة"), lead (true for the one in charge, at most one), evidence (message number and the words, e.g. "الرسالة 2: يرجى من الأستاذة ... دراسة المشروع"). [] when nobody is named.',
    '- endCode: the code written on the last line of the input ("END OF INPUT · code XXXX"). It shows you read to the end.',
    'Never invent dates, refs or entities. Use null when the email does not say.',
    'Text under "=== Attachment: ... ===" is the text of a file attached to the email; read it as part of the same request (it often holds the draft, its letterhead and its reference number).',
    'Answer at once with the JSON object. Do not write out your reasoning; keep each reason to one sentence.',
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
      project: { title: str(p.title), typeCode: str(p.typeCode), entityName: str(p.entityName), channelName: str(p.channelName), nature: str(p.nature), departmentCode: str(p.departmentCode),
        typeReason: str(p.typeReason), natureReason: str(p.natureReason) },
      messages: Array.isArray(r.messages)
        ? r.messages.flatMap((m) => {
            const o = obj(m);
            return Number.isInteger(o.n) && (MESSAGE_ROLES as readonly string[]).includes(String(o.role))
              ? [{ n: o.n as number, role: o.role as MessageRole, date: str(o.date) }] : [];
          })
        : undefined,
      assignees: Array.isArray(r.assignees)
        ? r.assignees.flatMap((a) => {
            const o = obj(a);
            const name = str(o.name);
            return name ? [{ name, email: str(o.email)?.toLowerCase() ?? null, task: str(o.task), lead: o.lead === true, evidence: str(o.evidence) }] : [];
          }).slice(0, 10)
        : undefined,
      endCode: str(r.endCode),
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
