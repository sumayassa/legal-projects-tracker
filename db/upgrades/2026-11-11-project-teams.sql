-- Upgrade (11 Nov 2026): project teams. Team members get a department and aliases, each department
-- can have a head, emails keep their recipients, and the mailbox puts team members on projects
-- (people on the email or named in it; otherwise the department head). Safe to run more than once.

SET search_path = public;
ALTER TYPE "EventKind" ADD VALUE IF NOT EXISTS 'TEAM_CHANGED';
ALTER TABLE "InboundEmail" ADD COLUMN IF NOT EXISTS "recipients" JSONB;
ALTER TABLE "OrgUnit" ADD COLUMN IF NOT EXISTS "leadMemberId" INTEGER;
ALTER TABLE "TeamMember" ADD COLUMN IF NOT EXISTS "aliases" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "TeamMember" ADD COLUMN IF NOT EXISTS "orgUnitId" INTEGER;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'OrgUnit_leadMemberId_fkey') THEN
    ALTER TABLE "OrgUnit" ADD CONSTRAINT "OrgUnit_leadMemberId_fkey" FOREIGN KEY ("leadMemberId") REFERENCES "TeamMember"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'TeamMember_orgUnitId_fkey') THEN
    ALTER TABLE "TeamMember" ADD CONSTRAINT "TeamMember_orgUnitId_fkey" FOREIGN KEY ("orgUnitId") REFERENCES "OrgUnit"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
-- Lets the backend's migration history know this change is already in place.
INSERT INTO _prisma_migrations (id, checksum, finished_at, migration_name, logs, rolled_back_at, started_at, applied_steps_count)
SELECT '53670e77-fb00-5280-9409-a833ff78f4ae', '02132717dd480fe48c5400f6c9ed972d4d1dd8ad576bd3b67b723793193d102b', now(), '20261111060000_team_assignment', NULL, NULL, now(), 1
WHERE NOT EXISTS (SELECT 1 FROM _prisma_migrations WHERE migration_name = '20261111060000_team_assignment');

-- Test mode only: lets the n8n workflow write to the tracker database directly, before the
-- backend API is deployed. Same tables as the backend, so the data stays when the API arrives.
-- The rules follow the backend's /api/agent/email-updates (simplified); once the API runs,
-- switch to n8n/mailbox-ingestion.workflow.json and drop these functions:
--   DROP FUNCTION tracker_review_email(int, text, jsonb, boolean, text); DROP FUNCTION tracker_ingest_email(jsonb, numeric);
--   DROP FUNCTION tracker_apply_extraction(int, jsonb, numeric, boolean, boolean, text); DROP FUNCTION tracker_agent_context();

-- Lists the model needs to classify and match an email.
CREATE OR REPLACE FUNCTION tracker_agent_context() RETURNS jsonb LANGUAGE sql STABLE AS $$
  SELECT jsonb_build_object(
    'types', (SELECT jsonb_agg(jsonb_build_object('code', code, 'nameAr', "nameAr", 'hasNature', "hasNature") ORDER BY "sortOrder") FROM "ProjectType"),
    'statuses', (SELECT jsonb_agg(jsonb_build_object('code', code, 'nameAr', "nameAr") ORDER BY "sortOrder") FROM "Status"),
    'entities', (SELECT jsonb_agg("nameAr" ORDER BY "nameAr") FROM "Entity" WHERE active),
    'channels', (SELECT jsonb_agg("nameAr") FROM "Channel" WHERE active),
    'departments', (SELECT jsonb_agg(jsonb_build_object('code', u.code, 'nameAr', u."nameAr", 'sector', CASE WHEN u.level = 'DEPARTMENT' THEN pu."nameAr" END) ORDER BY u."sortOrder")
                    FROM "OrgUnit" u LEFT JOIN "OrgUnit" pu ON pu.id = u."parentId" WHERE u.active AND u.level <> 'GENERAL'),
    'projects', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('ref', p.ref, 'title', p.title, 'type', t.code, 'entity', e."nameAr", 'status', s.code))
      FROM (SELECT * FROM "Project" ORDER BY "updatedAt" DESC LIMIT 400) p
      JOIN "ProjectType" t ON t.id = p."typeId"
      JOIN "Status" s ON s.id = p."statusId"
      LEFT JOIN "Entity" e ON e.id = p."entityId"
      WHERE s.holder <> 'CLOSED' OR p."updatedAt" > now() - interval '90 days'), '[]'::jsonb)
  );
$$;

-- Checks an extraction and, when it fits, creates or updates the project. Used by the mailbox
-- (p_review = false: low confidence and possible confidentiality hold the email for review) and by the
-- review screen (p_review = true: the reviewer's corrected extraction is applied as they confirmed it).
CREATE OR REPLACE FUNCTION tracker_apply_extraction(p_email_id int, x jsonb, auto_apply numeric, p_review boolean,
                                                    p_confidential boolean DEFAULT false, p_reviewer text DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql AS $$
DECLARE
  v_email_id int := p_email_id;
  intent text := CASE WHEN jsonb_typeof(x) = 'object' THEN x->>'intent' END;
  conf numeric := CASE WHEN jsonb_typeof(x->'confidence') = 'number' THEN (x->>'confidence')::numeric ELSE 0 END;
  pr jsonb := COALESCE(x->'project', '{}');
  up jsonb := COALESCE(x->'update', '{}');
  email_day date := (SELECT ("receivedAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Dubai')::date FROM "InboundEmail" WHERE id = p_email_id);
  today date := (now() AT TIME ZONE 'Asia/Dubai')::date;
  reasons text[] := '{}';
  v_agent int; v_actor int; v_source "EventSource"; v_type "ProjectType"%ROWTYPE; v_status_id int; v_status_name text;
  v_entity int; v_channel int; v_project "Project"%ROWTYPE; v_ref text; v_n int; v_last "Round"%ROWTYPE;
  v_received date; v_replied date; v_old_status text; v_unit "OrgUnit"%ROWTYPE; v_old_unit text;
BEGIN
  IF intent IS NULL OR intent NOT IN ('new_project', 'update_project') THEN
    RETURN jsonb_build_object('id', v_email_id, 'status', 'INVALID', 'reason', 'نوع الطلب غير معروف');
  END IF;
  -- Check everything before changing anything.
  -- Dates must be YYYY-MM-DD; anything else (e.g. 05/11/2026, which is ambiguous) goes to review.
  IF NULLIF(up->>'receivedAt', '') IS NOT NULL THEN
    IF up->>'receivedAt' ~ '^\d{4}-\d{2}-\d{2}$' THEN
      BEGIN v_received := (up->>'receivedAt')::date; EXCEPTION WHEN others THEN reasons := reasons || ('تاريخ ورود غير صالح: ' || (up->>'receivedAt')); END;
    ELSE reasons := reasons || ('تاريخ ورود غير صالح: ' || (up->>'receivedAt')); END IF;
  END IF;
  IF NULLIF(up->>'repliedAt', '') IS NOT NULL THEN
    IF up->>'repliedAt' ~ '^\d{4}-\d{2}-\d{2}$' THEN
      BEGIN v_replied := (up->>'repliedAt')::date; EXCEPTION WHEN others THEN reasons := reasons || ('تاريخ رد غير صالح: ' || (up->>'repliedAt')); END;
    ELSE reasons := reasons || ('تاريخ رد غير صالح: ' || (up->>'repliedAt')); END IF;
  END IF;
  IF v_received > today OR v_replied > today THEN reasons := reasons || 'تاريخ في المستقبل'::text; END IF;
  IF NULLIF(up->>'statusCode', '') IS NOT NULL THEN
    SELECT id, "nameAr" INTO v_status_id, v_status_name FROM "Status" WHERE code = up->>'statusCode';
    IF NOT FOUND THEN reasons := reasons || ('حالة غير معروفة: ' || (up->>'statusCode')); END IF;
  END IF;
  IF NULLIF(pr->>'departmentCode', '') IS NOT NULL THEN
    SELECT * INTO v_unit FROM "OrgUnit" WHERE code = pr->>'departmentCode' AND active;
    IF NOT FOUND THEN reasons := reasons || ('إدارة غير معروفة: ' || (pr->>'departmentCode')); END IF;
  END IF;
  IF NOT p_review AND conf < auto_apply THEN reasons := reasons || format('ثقة النموذج %s أقل من %s', conf, auto_apply); END IF;

  IF intent = 'new_project' THEN
    IF NULLIF(pr->>'title', '') IS NULL THEN reasons := reasons || 'لا يوجد عنوان للمشروع'::text; END IF;
    SELECT * INTO v_type FROM "ProjectType" WHERE code = pr->>'typeCode';
    IF NOT FOUND THEN reasons := reasons || ('نوع المشروع غير معروف: ' || COALESCE(pr->>'typeCode', '—')); END IF;
    IF NULLIF(pr->>'entityName', '') IS NOT NULL THEN
      SELECT id INTO v_entity FROM "Entity" WHERE "nameAr" = btrim(regexp_replace(pr->>'entityName', '\s+', ' ', 'g'));
      IF NOT FOUND THEN reasons := reasons || ('الجهة غير موجودة في القائمة: ' || (pr->>'entityName')); END IF;
    END IF;
    IF NOT p_review AND x->'confidentialHint' = 'true'::jsonb THEN reasons := reasons || 'قد يكون المشروع سرياً؛ يلزم تحديد قائمة الاطلاع'::text; END IF;
  ELSE
    SELECT * INTO v_project FROM "Project" WHERE ref = x->>'matchRef';
    IF NOT FOUND THEN reasons := reasons || ('المرجع غير موجود: ' || COALESCE(x->>'matchRef', '—')); END IF;
  END IF;

  IF array_length(reasons, 1) > 0 THEN
    IF p_review THEN
      -- A reviewer's correction that still does not fit changes nothing; the reasons are shown to them.
      RETURN jsonb_build_object('id', v_email_id, 'status', 'INVALID', 'reason', array_to_string(reasons, ' · '));
    END IF;
    UPDATE "InboundEmail" SET status = 'PENDING_REVIEW', reason = array_to_string(reasons, ' · '), "projectId" = v_project.id WHERE id = v_email_id;
    RETURN jsonb_build_object('id', v_email_id, 'status', 'PENDING_REVIEW', 'reason', array_to_string(reasons, ' · '));
  END IF;

  SELECT id INTO v_agent FROM "User" WHERE email = 'agent@system.local';
  -- Changes approved on the review screen are the reviewer's, not the agent's.
  v_source := CASE WHEN p_review THEN 'USER' ELSE 'AGENT' END::"EventSource";
  v_actor := CASE WHEN p_review THEN NULL ELSE v_agent END;

  IF intent = 'new_project' THEN
    SELECT id INTO v_channel FROM "Channel" WHERE "nameAr" = COALESCE(pr->>'channelName', 'البريد الإلكتروني');
    IF NOT FOUND THEN SELECT id INTO v_channel FROM "Channel" WHERE "nameAr" = 'البريد الإلكتروني'; END IF;
    v_received := COALESCE(v_received, email_day);
    INSERT INTO "RefCounter" (prefix, year, last) VALUES (v_type."refPrefix", extract(year FROM v_received)::int, 1)
      ON CONFLICT (prefix, year) DO UPDATE SET last = "RefCounter".last + 1 RETURNING last INTO v_n;
    v_ref := format('%s-%s-%s', v_type."refPrefix", extract(year FROM v_received)::int, lpad(v_n::text, 4, '0'));
    INSERT INTO "Project" (ref, title, "typeId", "statusId", "entityId", "channelId", "orgUnitId", nature, "firstReceivedAt", "lastAction", confidential, "updatedAt")
    VALUES (v_ref, btrim(pr->>'title'), v_type.id, COALESCE(v_status_id, (SELECT id FROM "Status" WHERE code = 'UNDER_STUDY')),
            v_entity, v_channel, v_unit.id, CASE WHEN v_type."hasNature" AND pr->>'nature' IN ('LEGISLATIVE', 'NON_LEGISLATIVE') THEN (pr->>'nature')::"Nature" END,
            v_received, NULLIF(up->>'action', ''), p_review AND p_confidential, now())
    RETURNING * INTO v_project;
    INSERT INTO "Round" ("projectId", number, "receivedAt", "repliedAt") VALUES (v_project.id, 1, v_received, CASE WHEN v_replied >= v_received THEN v_replied END);
    INSERT INTO "ProjectEvent" ("projectId", kind, text, source, "actorUserId", "emailId")
    VALUES (v_project.id, 'CREATED', 'أُنشئ المشروع ' || v_ref || COALESCE(' وأُسند إلى ' || v_unit."nameAr", ''), v_source, v_actor, v_email_id);
  ELSE
    SELECT * INTO v_last FROM "Round" WHERE "projectId" = v_project.id ORDER BY number DESC LIMIT 1;
    -- A reply closes the open round; a new receipt opens the next one.
    IF v_replied IS NOT NULL AND v_last.id IS NOT NULL AND v_last."repliedAt" IS NULL AND v_replied >= v_last."receivedAt" THEN
      UPDATE "Round" SET "repliedAt" = v_replied WHERE id = v_last.id;
      INSERT INTO "ProjectEvent" ("projectId", kind, text, data, source, "actorUserId", "emailId")
      VALUES (v_project.id, 'ROUND_REPLIED', format('تم الرد على الجولة %s بتاريخ %s', v_last.number, v_replied),
              jsonb_build_object('number', v_last.number, 'repliedAt', v_replied), v_source, v_actor, v_email_id);
      v_last."repliedAt" := v_replied;
    END IF;
    IF v_received IS NOT NULL AND (v_last.id IS NULL OR (v_last."repliedAt" IS NOT NULL AND v_received >= v_last."repliedAt")) THEN
      v_n := COALESCE(v_last.number, 0) + 1;
      INSERT INTO "Round" ("projectId", number, "receivedAt") VALUES (v_project.id, v_n, v_received);
      INSERT INTO "ProjectEvent" ("projectId", kind, text, data, source, "actorUserId", "emailId")
      VALUES (v_project.id, 'ROUND_OPENED', format('ورد المشروع (الجولة %s) بتاريخ %s', v_n, v_received),
              jsonb_build_object('number', v_n, 'receivedAt', v_received), v_source, v_actor, v_email_id);
    END IF;
    IF v_status_id IS NOT NULL AND v_status_id <> v_project."statusId" THEN
      SELECT "nameAr" INTO v_old_status FROM "Status" WHERE id = v_project."statusId";
      INSERT INTO "ProjectEvent" ("projectId", kind, text, source, "actorUserId", "emailId")
      VALUES (v_project.id, 'STATUS_CHANGED', format('تغيّرت الحالة من «%s» إلى «%s»', v_old_status, v_status_name), v_source, v_actor, v_email_id);
    END IF;
    IF v_unit.id IS NOT NULL AND v_unit.id IS DISTINCT FROM v_project."orgUnitId" THEN
      SELECT "nameAr" INTO v_old_unit FROM "OrgUnit" WHERE id = v_project."orgUnitId";
      INSERT INTO "ProjectEvent" ("projectId", kind, text, data, source, "actorUserId", "emailId")
      VALUES (v_project.id, 'TRANSFERRED',
              CASE WHEN v_old_unit IS NULL THEN format('أُسند المشروع إلى «%s»', v_unit."nameAr") ELSE format('أُحيل المشروع من «%s» إلى «%s»', v_old_unit, v_unit."nameAr") END,
              jsonb_build_object('from', (SELECT code FROM "OrgUnit" WHERE id = v_project."orgUnitId"), 'to', v_unit.code), v_source, v_actor, v_email_id);
    END IF;
    UPDATE "Project" SET "statusId" = COALESCE(v_status_id, "statusId"), "orgUnitId" = COALESCE(v_unit.id, "orgUnitId"), "lastAction" = COALESCE(NULLIF(up->>'action', ''), "lastAction"),
      "firstReceivedAt" = COALESCE("firstReceivedAt", v_received), "updatedAt" = now()
    WHERE id = v_project.id;
    v_ref := v_project.ref;
  END IF;

  IF NULLIF(up->>'action', '') IS NOT NULL THEN
    INSERT INTO "ProjectEvent" ("projectId", kind, text, source, "actorUserId", "emailId")
    VALUES (v_project.id, 'ACTION', up->>'action', v_source, v_actor, v_email_id);
  END IF;
  -- Team members on the email, or named in it; otherwise the department head (new projects only).
  PERFORM tracker_auto_assign(v_project.id, v_email_id, v_source, v_actor);
  UPDATE "InboundEmail" SET status = 'APPLIED', "projectId" = v_project.id, "finalExtraction" = x,
    reason = CASE WHEN p_review THEN COALESCE('اعتمدها ' || NULLIF(p_reviewer, ''), 'اعتُمدت من المراجعة') ELSE x->>'reason' END,
    edited = p_review AND x IS DISTINCT FROM extraction, "reviewedAt" = CASE WHEN p_review THEN now() END
  WHERE id = v_email_id;
  RETURN jsonb_build_object('id', v_email_id, 'status', 'APPLIED', 'projectRef', v_ref);
END;
$$;

-- Records one email (once per message id) and applies the model's extraction when it is
-- confident and complete; otherwise leaves it PENDING_REVIEW with the reasons.
CREATE OR REPLACE FUNCTION tracker_ingest_email(payload jsonb, auto_apply numeric DEFAULT 0.85) RETURNS jsonb
LANGUAGE plpgsql AS $$
DECLARE
  em jsonb := payload->'email';
  x jsonb := payload->'extraction';
  intent text := CASE WHEN jsonb_typeof(x) = 'object' THEN x->>'intent' END;
  conf numeric := CASE WHEN jsonb_typeof(x->'confidence') = 'number' THEN (x->>'confidence')::numeric ELSE 0 END;
  v_email_id int;
BEGIN
  SELECT id INTO v_email_id FROM "InboundEmail" WHERE "messageId" = em->>'messageId';
  IF FOUND THEN
    -- An email whose model answer could not be read is tried again; anything else is kept as it is.
    IF EXISTS (SELECT 1 FROM "InboundEmail" ie WHERE ie.id = v_email_id AND ie.status = 'FAILED' AND ie.intent IS NULL AND ie."projectId" IS NULL AND ie."reviewedAt" IS NULL) THEN
      DELETE FROM "InboundEmail" WHERE id = v_email_id;
    ELSE
      RETURN jsonb_build_object('duplicate', true, 'id', v_email_id);
    END IF;
  END IF;

  INSERT INTO "InboundEmail" ("messageId", "fromAddress", subject, "receivedAt", "bodyText", "webLink", attachments, recipients, model, extraction, confidence, intent, status, reason)
  VALUES (em->>'messageId', COALESCE(em->>'from', ''), COALESCE(em->>'subject', ''), (em->>'receivedAt')::timestamptz,
          left(em->>'bodyText', 20000),
          -- Attachments stay in Outlook: the link opens the email there, and only names and sizes are kept.
          CASE WHEN em->>'webLink' ~ '^https://' THEN left(em->>'webLink', 2000) END,
          (SELECT jsonb_agg(jsonb_build_object('name', left(a->>'name', 500), 'contentType', COALESCE(left(a->>'contentType', 200), ''),
                                               'size', CASE WHEN jsonb_typeof(a->'size') = 'number' THEN (a->>'size')::bigint ELSE 0 END))
             FROM jsonb_array_elements(CASE WHEN jsonb_typeof(em->'attachments') = 'array' THEN em->'attachments' ELSE '[]'::jsonb END) a
            WHERE jsonb_typeof(a) = 'object' AND COALESCE(a->>'name', '') <> ''),
          (SELECT jsonb_agg(jsonb_build_object('address', lower(left(r->>'address', 320)), 'name', left(COALESCE(r->>'name', ''), 200),
                                               'kind', CASE WHEN r->>'kind' = 'cc' THEN 'cc' ELSE 'to' END))
             FROM jsonb_array_elements(CASE WHEN jsonb_typeof(em->'recipients') = 'array' THEN em->'recipients' ELSE '[]'::jsonb END) r
            WHERE jsonb_typeof(r) = 'object' AND COALESCE(r->>'address', '') LIKE '%@%'),
          payload->>'model', x, CASE WHEN x IS NULL THEN NULL ELSE conf END, intent,
          'FAILED', COALESCE(payload->>'error', 'لا توجد مخرجات من النموذج'))
  RETURNING id INTO v_email_id;
  IF x IS NULL OR intent IS NULL OR intent NOT IN ('new_project', 'update_project', 'not_relevant') THEN
    RETURN jsonb_build_object('id', v_email_id, 'status', 'FAILED');
  END IF;

  IF intent = 'not_relevant' THEN
    UPDATE "InboundEmail" SET status = CASE WHEN conf >= auto_apply THEN 'IGNORED' ELSE 'PENDING_REVIEW' END::"EmailStatus",
      reason = COALESCE(x->>'reason', 'غير متعلق بمشروع') WHERE id = v_email_id;
    RETURN jsonb_build_object('id', v_email_id, 'status', CASE WHEN conf >= auto_apply THEN 'IGNORED' ELSE 'PENDING_REVIEW' END);
  END IF;

  RETURN tracker_apply_extraction(v_email_id, x, auto_apply, false);
END;
$$;

-- The review screen's decision on a held email: 'apply' (with the reviewer's corrections in x), 'dismiss',
-- or 'unhide' (a possibly confidential email the reviewer checked and found not confidential).
CREATE OR REPLACE FUNCTION tracker_review_email(p_email_id int, p_decision text, x jsonb DEFAULT NULL,
                                                p_confidential boolean DEFAULT false, p_reviewer text DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql AS $$
DECLARE
  v_status text;
BEGIN
  SELECT status::text INTO v_status FROM "InboundEmail" WHERE id = p_email_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('status', 'INVALID', 'reason', 'الرسالة غير موجودة'); END IF;
  IF v_status NOT IN ('PENDING_REVIEW', 'FAILED') THEN
    RETURN jsonb_build_object('id', p_email_id, 'status', 'INVALID', 'reason', 'تمت معالجة هذه الرسالة');
  END IF;
  IF p_decision = 'unhide' THEN
    -- The reviewer checked the email and it is not confidential: show its details for review.
    UPDATE "InboundEmail" SET extraction = jsonb_set(extraction, '{confidentialHint}', 'false'::jsonb),
      reason = NULLIF(btrim(replace(replace(reason, 'قد يكون المشروع سرياً؛ يلزم تحديد قائمة الاطلاع', ''), ' ·  · ', ' · '), ' ·'), '')
    WHERE id = p_email_id AND jsonb_typeof(extraction) = 'object';
    RETURN jsonb_build_object('id', p_email_id, 'status', 'UNHIDDEN');
  END IF;
  IF p_decision = 'dismiss' OR x->>'intent' = 'not_relevant' THEN
    UPDATE "InboundEmail" SET status = 'DISMISSED', "reviewedAt" = now(), "finalExtraction" = x,
      reason = COALESCE('استبعدها ' || NULLIF(p_reviewer, ''), 'استُبعدت من المراجعة') WHERE id = p_email_id;
    RETURN jsonb_build_object('id', p_email_id, 'status', 'DISMISSED');
  END IF;
  RETURN tracker_apply_extraction(p_email_id, x, 1, true, p_confidential, p_reviewer);
END;
$$;

-- ── Project team ─────────────────────────────────────────────────────────────────────────────────
-- Arabic text in a comparable form: no diacritics or tatweel, one alef, ة→ه, ى→ي, only letters and digits.
CREATE OR REPLACE FUNCTION tracker_norm_ar(t text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT btrim(regexp_replace(
    translate(regexp_replace(lower(COALESCE(t, '')), '[ً-ْٰـ]', '', 'g'), 'أإآٱةى', 'ااااهي'),
    '[^ء-ي0-9a-z]+', ' ', 'g'))
$$;

-- Adds or edits a team member (p_id NULL = new). p_unit_code = their department (OrgUnit code) or NULL.
-- p_is_dept_lead makes them the head of that department (replacing the previous one); false removes it.
CREATE OR REPLACE FUNCTION tracker_save_team_member(p_id int, p_name text, p_email text, p_unit_code text,
                                                    p_is_dept_lead boolean DEFAULT false, p_active boolean DEFAULT true,
                                                    p_aliases text[] DEFAULT '{}') RETURNS jsonb
LANGUAGE plpgsql AS $$
DECLARE
  v_name text := NULLIF(btrim(regexp_replace(COALESCE(p_name, ''), '\s+', ' ', 'g')), '');
  v_email text := NULLIF(lower(btrim(COALESCE(p_email, ''))), '');
  v_aliases text[] := ARRAY(SELECT DISTINCT btrim(a) FROM unnest(COALESCE(p_aliases, '{}')) a WHERE btrim(a) <> '');
  v_unit int; v_id int;
BEGIN
  IF v_name IS NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'الاسم مطلوب'); END IF;
  IF v_email IS NOT NULL AND v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN RETURN jsonb_build_object('ok', false, 'error', 'البريد الإلكتروني غير صالح'); END IF;
  IF NULLIF(p_unit_code, '') IS NOT NULL THEN
    SELECT id INTO v_unit FROM "OrgUnit" WHERE code = p_unit_code AND active;
    IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'error', 'الإدارة غير معروفة: ' || p_unit_code); END IF;
  END IF;
  IF p_is_dept_lead AND v_unit IS NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'اختر الإدارة لتعيين رئيسها'); END IF;
  BEGIN
    IF p_id IS NULL THEN
      INSERT INTO "TeamMember" ("nameAr", email, aliases, "orgUnitId", active) VALUES (v_name, v_email, v_aliases, v_unit, COALESCE(p_active, true))
      RETURNING id INTO v_id;
    ELSE
      UPDATE "TeamMember" SET "nameAr" = v_name, email = v_email, aliases = v_aliases, "orgUnitId" = v_unit, active = COALESCE(p_active, true)
      WHERE id = p_id RETURNING id INTO v_id;
      IF v_id IS NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'العضو غير موجود'); END IF;
    END IF;
  EXCEPTION WHEN unique_violation THEN
    RETURN jsonb_build_object('ok', false, 'error', 'الاسم أو البريد مستخدم لعضو آخر');
  END;
  -- A member heads at most their own department, and only while active.
  UPDATE "OrgUnit" SET "leadMemberId" = NULL WHERE "leadMemberId" = v_id AND (id IS DISTINCT FROM v_unit OR NOT p_is_dept_lead OR NOT COALESCE(p_active, true));
  IF p_is_dept_lead AND COALESCE(p_active, true) THEN UPDATE "OrgUnit" SET "leadMemberId" = v_id WHERE id = v_unit; END IF;
  RETURN jsonb_build_object('ok', true, 'id', v_id);
END;
$$;

-- Sets a project's team as chosen by a person: exactly these members, p_lead_id as lead (added if missing).
CREATE OR REPLACE FUNCTION tracker_set_project_team(p_project_id int, p_member_ids int[], p_lead_id int DEFAULT NULL, p_actor text DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql AS $$
DECLARE
  v_ids int[] := ARRAY(SELECT DISTINCT unnest(COALESCE(p_member_ids, '{}') || CASE WHEN p_lead_id IS NULL THEN '{}'::int[] ELSE ARRAY[p_lead_id] END));
  v_old int[]; v_old_lead int; v_added int[]; v_removed int[]; v_parts text[] := '{}';
BEGIN
  PERFORM 1 FROM "Project" WHERE id = p_project_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'error', 'المشروع غير موجود'); END IF;
  IF EXISTS (SELECT 1 FROM unnest(v_ids) i WHERE NOT EXISTS (SELECT 1 FROM "TeamMember" t WHERE t.id = i AND t.active)) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'عضو غير موجود أو غير نشط');
  END IF;
  SELECT COALESCE(array_agg("teamMemberId"), '{}'), max("teamMemberId") FILTER (WHERE "isLead") INTO v_old, v_old_lead
    FROM "ProjectMember" WHERE "projectId" = p_project_id;
  v_added := ARRAY(SELECT unnest(v_ids) EXCEPT SELECT unnest(v_old));
  v_removed := ARRAY(SELECT unnest(v_old) EXCEPT SELECT unnest(v_ids));
  IF cardinality(v_added) = 0 AND cardinality(v_removed) = 0 AND v_old_lead IS NOT DISTINCT FROM p_lead_id THEN
    RETURN jsonb_build_object('ok', true, 'changed', false);
  END IF;
  DELETE FROM "ProjectMember" WHERE "projectId" = p_project_id AND "teamMemberId" <> ALL (v_ids);
  INSERT INTO "ProjectMember" ("projectId", "teamMemberId", "isLead")
  SELECT p_project_id, i, i = p_lead_id FROM unnest(v_ids) i
  ON CONFLICT ("projectId", "teamMemberId") DO UPDATE SET "isLead" = EXCLUDED."isLead";
  IF cardinality(v_added) > 0 THEN
    v_parts := v_parts || ('أُضيف: ' || (SELECT string_agg("nameAr", '، ' ORDER BY "nameAr") FROM "TeamMember" WHERE id = ANY (v_added)));
  END IF;
  IF cardinality(v_removed) > 0 THEN
    v_parts := v_parts || ('أُزيل: ' || (SELECT string_agg("nameAr", '، ' ORDER BY "nameAr") FROM "TeamMember" WHERE id = ANY (v_removed)));
  END IF;
  IF v_old_lead IS DISTINCT FROM p_lead_id THEN
    v_parts := v_parts || COALESCE('القائد: ' || (SELECT "nameAr" FROM "TeamMember" WHERE id = p_lead_id), 'بلا قائد');
  END IF;
  INSERT INTO "ProjectEvent" ("projectId", kind, text, data, source)
  VALUES (p_project_id, 'TEAM_CHANGED', 'فريق العمل: ' || array_to_string(v_parts, ' · ') || COALESCE(' (' || NULLIF(p_actor, '') || ')', ''),
          jsonb_build_object('added', to_jsonb(v_added), 'removed', to_jsonb(v_removed), 'lead', p_lead_id, 'by', NULLIF(p_actor, '')), 'USER');
  UPDATE "Project" SET "updatedAt" = now() WHERE id = p_project_id;
  RETURN jsonb_build_object('ok', true, 'changed', true, 'added', to_jsonb(v_added), 'removed', to_jsonb(v_removed));
END;
$$;

-- Puts team members on a project from an email: anyone on it (from, to, cc) and anyone named in its
-- subject or text. When none of them is a team member and the project has no team yet, the head of the
-- project's department is assigned as lead. Never removes anyone.
CREATE OR REPLACE FUNCTION tracker_auto_assign(p_project_id int, p_email_id int, p_source "EventSource" DEFAULT 'AGENT', p_actor int DEFAULT NULL) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE
  v_email "InboundEmail"%ROWTYPE; v_addresses text[]; v_text text; v_found int[]; v_added int[]; v_dept_lead int; v_why text;
BEGIN
  SELECT * INTO v_email FROM "InboundEmail" WHERE id = p_email_id;
  IF NOT FOUND THEN RETURN; END IF;
  v_addresses := ARRAY(SELECT lower(btrim(v_email."fromAddress"))
                       UNION SELECT lower(btrim(r->>'address')) FROM jsonb_array_elements(CASE WHEN jsonb_typeof(v_email.recipients) = 'array' THEN v_email.recipients ELSE '[]' END) r);
  v_text := ' ' || tracker_norm_ar(v_email.subject || ' ' || COALESCE(v_email."bodyText", '')) || ' ';
  v_found := ARRAY(
    SELECT t.id FROM "TeamMember" t WHERE t.active AND (
      lower(t.email) = ANY (v_addresses)
      OR EXISTS (SELECT 1 FROM unnest(t.aliases || t."nameAr") n
                 WHERE length(tracker_norm_ar(n)) >= 5 AND position(' ' || tracker_norm_ar(n) || ' ' IN v_text) > 0)));
  v_added := ARRAY(SELECT unnest(v_found) EXCEPT SELECT "teamMemberId" FROM "ProjectMember" WHERE "projectId" = p_project_id);
  v_why := 'من الرسالة';
  IF cardinality(v_found) = 0 AND NOT EXISTS (SELECT 1 FROM "ProjectMember" WHERE "projectId" = p_project_id) THEN
    SELECT u."leadMemberId" INTO v_dept_lead FROM "Project" p JOIN "OrgUnit" u ON u.id = p."orgUnitId"
      JOIN "TeamMember" t ON t.id = u."leadMemberId" AND t.active WHERE p.id = p_project_id;
    IF v_dept_lead IS NOT NULL THEN v_added := ARRAY[v_dept_lead]; v_why := 'رئيس الإدارة المختصة'; END IF;
  END IF;
  IF cardinality(v_added) = 0 THEN RETURN; END IF;
  INSERT INTO "ProjectMember" ("projectId", "teamMemberId", "isLead")
  SELECT p_project_id, i, COALESCE(i = v_dept_lead, false) AND NOT EXISTS (SELECT 1 FROM "ProjectMember" WHERE "projectId" = p_project_id AND "isLead") FROM unnest(v_added) i
  ON CONFLICT DO NOTHING;
  INSERT INTO "ProjectEvent" ("projectId", kind, text, data, source, "actorUserId", "emailId")
  VALUES (p_project_id, 'TEAM_CHANGED',
          format('فريق العمل: أُضيف %s (%s)', (SELECT string_agg("nameAr", '، ' ORDER BY "nameAr") FROM "TeamMember" WHERE id = ANY (v_added)), v_why),
          jsonb_build_object('added', to_jsonb(v_added), 'reason', CASE WHEN v_dept_lead IS NOT NULL THEN 'department_lead' ELSE 'email' END),
          p_source, p_actor, p_email_id);
END;
$$;
