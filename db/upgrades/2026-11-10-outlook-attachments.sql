-- Upgrade (10 Nov 2026): email attachments stay in Outlook. Each email keeps the Outlook on the web link
-- that opens it (with its attachments) and the list of its files (name, type, size).
-- Adds two columns and replaces the functions; safe to run more than once.

SET search_path = public;
ALTER TABLE "InboundEmail" ADD COLUMN IF NOT EXISTS "webLink" TEXT;
ALTER TABLE "InboundEmail" ADD COLUMN IF NOT EXISTS "attachments" JSONB;
-- Lets the backend's migration history know this change is already in place.
INSERT INTO _prisma_migrations (id, checksum, finished_at, migration_name, logs, rolled_back_at, started_at, applied_steps_count)
SELECT 'ffd634a5-d544-5c4b-875f-e3d82bb749ad', 'ff9ba4a610709ceb62608db675e5dc545cc7e0bff30fa099aff0141be48c1260', now(), '20261110080000_email_outlook_link', NULL, NULL, now(), 1
WHERE NOT EXISTS (SELECT 1 FROM _prisma_migrations WHERE migration_name = '20261110080000_email_outlook_link');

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

  INSERT INTO "InboundEmail" ("messageId", "fromAddress", subject, "receivedAt", "bodyText", "webLink", attachments, model, extraction, confidence, intent, status, reason)
  VALUES (em->>'messageId', COALESCE(em->>'from', ''), COALESCE(em->>'subject', ''), (em->>'receivedAt')::timestamptz,
          left(em->>'bodyText', 20000),
          -- Attachments stay in Outlook: the link opens the email there, and only names and sizes are kept.
          CASE WHEN em->>'webLink' ~ '^https://' THEN left(em->>'webLink', 2000) END,
          (SELECT jsonb_agg(jsonb_build_object('name', left(a->>'name', 500), 'contentType', COALESCE(left(a->>'contentType', 200), ''),
                                               'size', CASE WHEN jsonb_typeof(a->'size') = 'number' THEN (a->>'size')::bigint ELSE 0 END))
             FROM jsonb_array_elements(CASE WHEN jsonb_typeof(em->'attachments') = 'array' THEN em->'attachments' ELSE '[]'::jsonb END) a
            WHERE jsonb_typeof(a) = 'object' AND COALESCE(a->>'name', '') <> ''),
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
