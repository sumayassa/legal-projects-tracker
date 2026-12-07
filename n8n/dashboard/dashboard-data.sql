-- Read-only data for the quick n8n dashboard. Confidential projects, and emails about them, are left out:
-- the page has no per-person sign-in, so it shows only what every viewer may see.
WITH today AS (SELECT (now() AT TIME ZONE 'Asia/Dubai')::date AS d),
proj AS (
  SELECT p.id, p.ref, p.title, p.nature, p."firstReceivedAt", p."targetDate", p."lastAction", p."updatedAt", p."typeId", ch."nameAr" AS channel,
         p.workers, u.code AS office_code, p."sectorId", tracker_sla_target(p."orgUnitId", p.nature) AS sla,
         t."nameAr" AS type_name, t.code AS type_code, s."nameAr" AS status_name, s.holder::text AS holder,
         en."nameAr" AS entity,
         CASE WHEN u.level = 'DEPARTMENT' THEN u."nameAr" END AS office_dept,
         CASE WHEN u.level = 'DEPARTMENT' THEN pu."nameAr" WHEN u.level = 'SECTOR' THEN u."nameAr" END AS office_sector,
         CASE WHEN sc.level = 'DEPARTMENT' THEN sc."nameAr" END AS ext_dept,
         CASE WHEN sc.level = 'DEPARTMENT' THEN sp."nameAr" ELSE sc."nameAr" END AS ext_sector
  FROM "Project" p
  JOIN "ProjectType" t ON t.id = p."typeId"
  JOIN "Status" s ON s.id = p."statusId"
  LEFT JOIN "Entity" en ON en.id = p."entityId"
  LEFT JOIN "Channel" ch ON ch.id = p."channelId"
  LEFT JOIN "OrgUnit" u ON u.id = p."orgUnitId"
  LEFT JOIN "OrgUnit" pu ON pu.id = u."parentId"
  LEFT JOIN "Sector" sc ON sc.id = p."sectorId"
  LEFT JOIN "Sector" sp ON sp.id = sc."parentId"
  WHERE NOT p.confidential
),
rounds AS (
  SELECT r."projectId", r.number, r."receivedAt", r."repliedAt",
         (pr.sla->>'days')::int AS target,
         (SELECT count(*) FROM generate_series(r."receivedAt" + 1, COALESCE(r."repliedAt", (SELECT d FROM today)), interval '1 day') g
           WHERE extract(isodow FROM g) NOT IN (6, 7) AND g::date NOT IN (SELECT date FROM "Holiday"))::int AS working_days
  FROM "Round" r JOIN proj pr ON pr.id = r."projectId"
)
SELECT jsonb_build_object(
  'today', (SELECT d FROM today),
  'generatedAt', now(),
  'projects', COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
      'id', p.id, 'ref', p.ref, 'title', p.title, 'type', p.type_name, 'typeCode', p.type_code, 'status', p.status_name, 'holder', p.holder,
      'entity', p.entity, 'officeCode', p.office_code, 'sectorId', p."sectorId", 'officeSector', p.office_sector, 'officeDept', p.office_dept, 'extSector', p.ext_sector, 'extDept', p.ext_dept,
      'firstReceivedAt', p."firstReceivedAt", 'ageDays', (SELECT d FROM today) - p."firstReceivedAt",
      'lastAction', p."lastAction", 'updatedAt', p."updatedAt", 'targetDate', p."targetDate", 'nature', p.nature, 'channel', p.channel,
      'closedAt', CASE WHEN p.holder = 'CLOSED' THEN COALESCE((SELECT max(ev."createdAt") FROM "ProjectEvent" ev
                     WHERE ev."projectId" = p.id AND ev.kind = 'STATUS_CHANGED'), p."updatedAt") END,
      'members', COALESCE((SELECT jsonb_agg(tm."nameAr" ORDER BY pm."isLead" DESC, tm."nameAr")
                           FROM "ProjectMember" pm JOIN "TeamMember" tm ON tm.id = pm."teamMemberId"
                           WHERE pm."projectId" = p.id), '[]'::jsonb),
      -- Response-time target from the department and the request kind; targetNote says why there is none.
      'targetDays', (p.sla->>'days')::int, 'targetNote', p.sla->>'note',
      -- Who works on what, as read from the emails (people not in the team list have memberId null).
      'workers', CASE WHEN jsonb_typeof(p.workers) = 'array' THEN p.workers ELSE '[]'::jsonb END,
      'team', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', tm.id, 'name', tm."nameAr", 'lead', pm."isLead", 'task', pm.task) ORDER BY pm."isLead" DESC, tm."nameAr")
                        FROM "ProjectMember" pm JOIN "TeamMember" tm ON tm.id = pm."teamMemberId"
                        WHERE pm."projectId" = p.id), '[]'::jsonb),
      -- The project's history for its own page: newest first, at most 40 entries.
      'events', COALESCE((SELECT jsonb_agg(jsonb_build_object('at', ev."createdAt", 'kind', ev.kind, 'text', ev.text, 'source', ev.source,
                                                             'by', us."displayName", 'fromEmail', ev."emailId" IS NOT NULL) ORDER BY ev."createdAt" DESC, ev.id DESC)
                          FROM (SELECT * FROM "ProjectEvent" WHERE "projectId" = p.id ORDER BY "createdAt" DESC, id DESC LIMIT 40) ev
                          LEFT JOIN "User" us ON us.id = ev."actorUserId"), '[]'::jsonb),
      'rounds', COALESCE((SELECT jsonb_agg(jsonb_build_object('n', r.number, 'received', r."receivedAt", 'replied', r."repliedAt",
                                   'workingDays', r.working_days, 'target', r.target) ORDER BY r.number)
                          FROM rounds r WHERE r."projectId" = p.id), '[]'::jsonb),
      -- Why the type and nature were chosen (from the email that created the project, or a later full re-read).
      'classification', (SELECT ev.data FROM "ProjectEvent" ev WHERE ev."projectId" = p.id AND ev.kind IN ('CREATED', 'FIELD_EDITED')
                          AND jsonb_typeof(ev.data) = 'object' AND (ev.data->>'typeReason' IS NOT NULL OR ev.data->>'natureReason' IS NOT NULL) ORDER BY ev.id DESC LIMIT 1),
      -- Emails of this project that were not read to their end (an error), and long PDFs read in part (a separate notice).
      'readIssues', COALESCE((SELECT jsonb_agg(jsonb_build_object('emailId', e.id, 'subject', tracker_readable_subject(e.subject, e.chain, e.extraction), 'receivedAt', e."receivedAt", 'status', e.status,
                                   'issues', e."readCheck"->'issues') ORDER BY e."receivedAt" DESC)
                              FROM "InboundEmail" e WHERE e."projectId" = p.id AND e."readCheck"->>'emailComplete' = 'false' AND e.status NOT IN ('DISMISSED', 'IGNORED')), '[]'::jsonb),
      'pdf', COALESCE((SELECT jsonb_agg(jsonb_build_object('emailId', e.id, 'subject', tracker_readable_subject(e.subject, e.chain, e.extraction), 'state', e."pdfReview", 'at', e."pdfReviewAt", 'by', e."pdfReviewBy",
                            'files', (SELECT jsonb_agg(jsonb_build_object('name', a->>'name', 'pages', a->'pages', 'pagesRead', a->'pagesRead'))
                                      FROM jsonb_array_elements(e.attachments) a
                                      WHERE a->>'read' = 'PARTIAL' OR (e."pdfReview" = 'DONE' AND a->>'read' = 'FULL' AND COALESCE(NULLIF(a->>'pages', '')::int, 0) > 2))) ORDER BY e."receivedAt" DESC)
                       FROM "InboundEmail" e WHERE e."projectId" = p.id AND e."pdfReview" IS NOT NULL AND jsonb_typeof(e.attachments) = 'array'
                         AND COALESCE(e.extraction->'confidentialHint' <> 'true'::jsonb, true)), '[]'::jsonb),
      -- Attachments of the project's emails (the files stay in Outlook; the link opens the email there).
      'attachments', COALESCE((SELECT jsonb_agg(a.f || jsonb_build_object('webLink', e."webLink", 'receivedAt', e."receivedAt") ORDER BY e."receivedAt" DESC)
                               FROM "InboundEmail" e CROSS JOIN LATERAL jsonb_array_elements(e.attachments) a(f)
                               WHERE e."projectId" = p.id AND jsonb_typeof(e.attachments) = 'array'
                                 AND COALESCE(e.extraction->'confidentialHint' <> 'true'::jsonb, true)), '[]'::jsonb)
    ) ORDER BY p."updatedAt" DESC) FROM proj p), '[]'::jsonb),
  'emails', COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
      'receivedAt', e."receivedAt", 'from', e."fromAddress",
      'subject', CASE WHEN e.extraction->'confidentialHint' = 'true'::jsonb THEN 'رسالة قد تكون سرية' ELSE tracker_readable_subject(e.subject, e.chain, e.extraction) END,
      'status', e.status::text, 'intent', e.intent, 'confidence', e.confidence, 'reason', e.reason, 'ref', pp.ref,
      'webLink', CASE WHEN e.extraction->'confidentialHint' = 'true'::jsonb THEN NULL ELSE e."webLink" END,
      'attachments', CASE WHEN e.extraction->'confidentialHint' = 'true'::jsonb THEN NULL ELSE e.attachments END
    ) ORDER BY e.id DESC)
    FROM (SELECT * FROM "InboundEmail" ORDER BY id DESC LIMIT 40) e
    LEFT JOIN "Project" pp ON pp.id = e."projectId"
    WHERE pp.id IS NULL OR NOT pp.confidential), '[]'::jsonb),
  -- Emails waiting for review, with what the model extracted. Possibly confidential ones show no details.
  'review', COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
      'id', e.id, 'receivedAt', e."receivedAt", 'from', e."fromAddress", 'reason', e.reason, 'confidence', e.confidence, 'intent', e.intent,
      'typeCode', CASE WHEN hint THEN NULL ELSE e.extraction->'project'->>'typeCode' END,
      'departmentCode', CASE WHEN hint THEN NULL ELSE e.extraction->'project'->>'departmentCode' END,
      'statusCode', CASE WHEN hint THEN NULL ELSE e.extraction->'update'->>'statusCode' END,
      'hidden', hint,
      'subject', CASE WHEN hint THEN 'رسالة قد تكون سرية' ELSE tracker_readable_subject(e.subject, e.chain, e.extraction) END,
      'title', CASE WHEN hint THEN NULL ELSE e.extraction->'project'->>'title' END,
      'type', CASE WHEN hint THEN NULL ELSE COALESCE(t."nameAr", e.extraction->'project'->>'typeCode') END,
      'nature', CASE WHEN hint THEN NULL ELSE e.extraction->'project'->>'nature' END,
      'entity', CASE WHEN hint THEN NULL ELSE e.extraction->'project'->>'entityName' END,
      'department', CASE WHEN hint THEN NULL ELSE COALESCE(u."nameAr", e.extraction->'project'->>'departmentCode') END,
      'status', CASE WHEN hint THEN NULL ELSE COALESCE(st."nameAr", e.extraction->'update'->>'statusCode') END,
      'receivedOn', CASE WHEN hint THEN NULL ELSE e.extraction->'update'->>'receivedAt' END,
      'repliedOn', CASE WHEN hint THEN NULL ELSE e.extraction->'update'->>'repliedAt' END,
      'action', CASE WHEN hint THEN NULL ELSE e.extraction->'update'->>'action' END,
      'matchRef', CASE WHEN hint THEN NULL ELSE e.extraction->>'matchRef' END,
      'why', CASE WHEN hint THEN NULL ELSE e.extraction->>'reason' END,
      'body', CASE WHEN hint THEN NULL ELSE left(e."bodyText", 12000) END,
      'bodyChars', length(e."bodyText"),
      'readCheck', e."readCheck",
      'pdfState', CASE WHEN hint THEN NULL ELSE e."pdfReview" END, 'pdfAt', e."pdfReviewAt", 'pdfBy', e."pdfReviewBy",
      'typeReason', CASE WHEN hint THEN NULL ELSE e.extraction->'project'->>'typeReason' END,
      'natureReason', CASE WHEN hint THEN NULL ELSE e.extraction->'project'->>'natureReason' END,
      'signals', CASE WHEN hint THEN NULL ELSE e.extraction->'signals' END,
      'rounds', CASE WHEN hint THEN NULL ELSE e.extraction->'update'->'rounds' END,
      'datesFrom', CASE WHEN hint THEN NULL ELSE e.extraction->'update'->>'datesFrom' END,
      'completion', CASE WHEN hint THEN NULL ELSE e.extraction->'completion' END,
      'assignees', CASE WHEN hint THEN NULL ELSE e.extraction->'assignees' END,
      'chainCount', jsonb_array_length(CASE WHEN jsonb_typeof(e.chain) = 'array' THEN e.chain ELSE '[]'::jsonb END),
      'fieldConfidence', CASE WHEN hint THEN NULL ELSE e.extraction->'fieldConfidence' END,
      'webLink', CASE WHEN hint THEN NULL ELSE e."webLink" END,
      'attachments', CASE WHEN hint THEN NULL ELSE e.attachments END,
      'model', e.model
    ) ORDER BY e."receivedAt" DESC)
    FROM (SELECT x.*, COALESCE(x.extraction->'confidentialHint' = 'true'::jsonb, false) AS hint
          FROM "InboundEmail" x WHERE x.status = 'PENDING_REVIEW' ORDER BY x.id DESC LIMIT 50) e
    LEFT JOIN "Project" pp ON pp.id = e."projectId"
    LEFT JOIN "ProjectType" t ON t.code = e.extraction->'project'->>'typeCode'
    LEFT JOIN "OrgUnit" u ON u.code = e.extraction->'project'->>'departmentCode'
    LEFT JOIN "Status" st ON st.code = e.extraction->'update'->>'statusCode'
    WHERE pp.id IS NULL OR NOT pp.confidential), '[]'::jsonb),
  -- Choices for the review form.
  'lists', jsonb_build_object(
    'types', (SELECT jsonb_agg(jsonb_build_object('code', code, 'name', "nameAr", 'hasNature', "hasNature") ORDER BY "sortOrder") FROM "ProjectType"),
    'statuses', (SELECT jsonb_agg(jsonb_build_object('code', code, 'name', "nameAr") ORDER BY "sortOrder") FROM "Status"),
    -- External sectors and their departments («مع القطاع»), for the project page's «تعديل البيانات».
    'sectors', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', s.id, 'name', CASE WHEN sp.id IS NULL THEN s."nameAr" ELSE sp."nameAr" || ' ← ' || s."nameAr" END)
                          ORDER BY COALESCE(sp."sortOrder", s."sortOrder"), COALESCE(sp.id, s.id), sp.id IS NOT NULL, s."sortOrder")
                        FROM "Sector" s LEFT JOIN "Sector" sp ON sp.id = s."parentId" WHERE s.active), '[]'::jsonb),
    'entities', (SELECT jsonb_agg("nameAr" ORDER BY "nameAr") FROM "Entity" WHERE active),
    -- Team members with their department, whether they head it, and their open (non-confidential) projects.
    'team', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', tm.id, 'name', tm."nameAr", 'email', tm.email, 'aliases', to_jsonb(COALESCE(tm.aliases, '{}')),
                        'active', tm.active, 'unitCode', u.code, 'unitName', u."nameAr", 'deptLead', u."leadMemberId" = tm.id,
                        'open', (SELECT count(*) FROM "ProjectMember" pm JOIN "Project" pr ON pr.id = pm."projectId" JOIN "Status" st ON st.id = pr."statusId"
                                 WHERE pm."teamMemberId" = tm.id AND NOT pr.confidential AND st.holder <> 'CLOSED'))
                        ORDER BY tm.active DESC, tm."nameAr")
                      FROM "TeamMember" tm LEFT JOIN "OrgUnit" u ON u.id = tm."orgUnitId"), '[]'::jsonb),
    -- Shared mailboxes of the legal affairs (Legal Operations, department team mailboxes, the DG office).
    'mailboxes', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', m.id, 'address', m.address, 'names', to_jsonb(COALESCE(m.names, '{}')), 'role', m.role,
                        'unitCode', m."orgUnitCode", 'unitName', u."nameAr", 'active', m.active) ORDER BY m.active DESC, m.role, m.address)
                      FROM "MailboxRole" m LEFT JOIN "OrgUnit" u ON u.code = m."orgUnitCode"
                     WHERE m.role IN ('OPERATIONS', 'DEPARTMENT_TEAM', 'DG_OFFICE')), '[]'::jsonb),
    'unitLeads', COALESCE((SELECT jsonb_agg(jsonb_build_object('code', u.code, 'name', u."nameAr", 'lead', l."nameAr") ORDER BY u."sortOrder")
                           FROM "OrgUnit" u LEFT JOIN "TeamMember" l ON l.id = u."leadMemberId" WHERE u.active AND u.level <> 'GENERAL'), '[]'::jsonb),
    'departments', (SELECT jsonb_agg(jsonb_build_object('code', u.code, 'name', u."nameAr") ORDER BY u."sortOrder") FROM "OrgUnit" u WHERE u.active AND u.level <> 'GENERAL'),
    -- Response-time targets per department and request kind (only the departments that have them).
    'slaRules', COALESCE((SELECT jsonb_agg(jsonb_build_object('unit', u.code, 'unitName', u."nameAr", 'nature', r.nature, 'days', r."workingDays") ORDER BY u."sortOrder", r.nature NULLS FIRST)
                          FROM "SlaRule" r JOIN "OrgUnit" u ON u.id = r."orgUnitId"), '[]'::jsonb),
    'projects', COALESCE((SELECT jsonb_agg(jsonb_build_object('ref', p.ref, 'title', p.title) ORDER BY p."updatedAt" DESC)
                          FROM "Project" p JOIN "Status" s ON s.id = p."statusId" WHERE NOT p.confidential AND s.holder <> 'CLOSED'), '[]'::jsonb)
  ),
  -- Testers' feedback («ملاحظات الاختبار»), newest first, without the screenshots; the opened one ($1, ?fb=) brings its screenshot.
  'feedback', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', f.id, 'author', f.author, 'kind', f.kind, 'priority', f.priority, 'status', f.status,
                          'page', f.page, 'url', f.url, 'projectRef', f."projectRef", 'checkNo', f."checkNo", 'comment', f.comment,
                          'hasShot', f.screenshot IS NOT NULL, 'reply', f.reply, 'updatedBy', f."updatedBy",
                          'itsdStatus', f."itsdStatus", 'itsdAt', f."itsdAt" AT TIME ZONE current_setting('TimeZone'), 'itsdTo', f."itsdTo", 'itsdError', f."itsdError",
                          'createdAt', f."createdAt" AT TIME ZONE current_setting('TimeZone'), 'updatedAt', f."updatedAt" AT TIME ZONE current_setting('TimeZone'),
                          'shot', CASE WHEN f.id = $1::int AND f.screenshot IS NOT NULL THEN 'data:' || f."screenshotType" || ';base64,' || translate(encode(f.screenshot, 'base64'), E'\n', '') END)
                          ORDER BY f.id DESC)
                        FROM (SELECT * FROM "Feedback" ORDER BY id DESC LIMIT 500) f), '[]'::jsonb),
  'emailCounts', COALESCE((SELECT jsonb_object_agg(status, n) FROM (SELECT status::text, count(*) n FROM "InboundEmail" GROUP BY status) c), '{}'::jsonb)
) AS data;
