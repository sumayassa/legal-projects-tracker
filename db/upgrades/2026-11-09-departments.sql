-- Upgrade for databases created with an earlier db/tracker-test-setup.sql (before 9 Nov 2026).
-- Adds the legal office structure (general department → sectors → departments), the project's
-- handling department, and updates the n8n test-mode functions. Run ONCE in the tracker database.
-- New databases do not need this: db/tracker-test-setup.sql already includes it.

SET search_path = public;

-- CreateEnum
CREATE TYPE "OrgLevel" AS ENUM ('GENERAL', 'SECTOR', 'DEPARTMENT');

-- AlterEnum
ALTER TYPE "EventKind" ADD VALUE 'TRANSFERRED';

-- AlterTable
ALTER TABLE "Project" ADD COLUMN     "orgUnitId" INTEGER;

-- CreateTable
CREATE TABLE "OrgUnit" (
    "id" SERIAL NOT NULL,
    "code" TEXT NOT NULL,
    "nameAr" TEXT NOT NULL,
    "level" "OrgLevel" NOT NULL,
    "parentId" INTEGER,
    "sortOrder" INTEGER NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "OrgUnit_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "OrgUnit_code_key" ON "OrgUnit"("code");

-- CreateIndex
CREATE UNIQUE INDEX "OrgUnit_nameAr_key" ON "OrgUnit"("nameAr");

-- CreateIndex
CREATE INDEX "Project_orgUnitId_idx" ON "Project"("orgUnitId");

-- AddForeignKey
ALTER TABLE "OrgUnit" ADD CONSTRAINT "OrgUnit_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "OrgUnit"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Project" ADD CONSTRAINT "Project_orgUnitId_fkey" FOREIGN KEY ("orgUnitId") REFERENCES "OrgUnit"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Record the migration so the backend sees it as applied.
INSERT INTO _prisma_migrations (id, checksum, finished_at, migration_name, logs, rolled_back_at, started_at, applied_steps_count)
VALUES ('b8beb9b3-fb9a-4ea0-8ca9-262f84bcf486', 'fa8744cee8124c093c830d879de39870931f2e5fca34b263ba5a00e52796ee5b', now(), '20261109094455_org_units', NULL, NULL, now(), 1);

-- The legal office's structure.
INSERT INTO "OrgUnit" (code, "nameAr", level, "parentId", "sortOrder") VALUES ('LEGAL_AFFAIRS', 'الشؤون القانونية والتشريعات', 'GENERAL', NULL, 1);
INSERT INTO "OrgUnit" (code, "nameAr", level, "parentId", "sortOrder") SELECT 'SECTOR_ADVISORY', 'قطاع الاستشارات القانونية', 'SECTOR', id, 2 FROM "OrgUnit" WHERE code = 'LEGAL_AFFAIRS';
INSERT INTO "OrgUnit" (code, "nameAr", level, "parentId", "sortOrder") SELECT 'DEPT_ADVISORY', 'إدارة الاستشارات القانونية', 'DEPARTMENT', id, 3 FROM "OrgUnit" WHERE code = 'SECTOR_ADVISORY';
INSERT INTO "OrgUnit" (code, "nameAr", level, "parentId", "sortOrder") SELECT 'DEPT_DECISIONS', 'إدارة القرارات', 'DEPARTMENT', id, 4 FROM "OrgUnit" WHERE code = 'SECTOR_ADVISORY';
INSERT INTO "OrgUnit" (code, "nameAr", level, "parentId", "sortOrder") SELECT 'SECTOR_LEGISLATION', 'قطاع التشريعات', 'SECTOR', id, 5 FROM "OrgUnit" WHERE code = 'LEGAL_AFFAIRS';
INSERT INTO "OrgUnit" (code, "nameAr", level, "parentId", "sortOrder") SELECT 'DEPT_LOCAL_LEGISLATION', 'إدارة التشريعات المحلية', 'DEPARTMENT', id, 6 FROM "OrgUnit" WHERE code = 'SECTOR_LEGISLATION';
INSERT INTO "OrgUnit" (code, "nameAr", level, "parentId", "sortOrder") SELECT 'DEPT_FEDERAL_LEGISLATION', 'إدارة التشريعات الاتحادية', 'DEPARTMENT', id, 7 FROM "OrgUnit" WHERE code = 'SECTOR_LEGISLATION';

-- Test mode only: lets the n8n workflow write to the tracker database directly, before the
-- backend API is deployed. Same tables as the backend, so the data stays when the API arrives.
-- The rules follow the backend's /api/agent/email-updates (simplified); once the API runs,
-- switch to n8n/mailbox-ingestion.workflow.json and drop these functions:
--   DROP FUNCTION tracker_agent_context(); DROP FUNCTION tracker_ingest_email(jsonb, numeric);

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

-- Records one email (once per message id) and applies the model's extraction when it is
-- confident and complete; otherwise leaves it PENDING_REVIEW with the reasons.
CREATE OR REPLACE FUNCTION tracker_ingest_email(payload jsonb, auto_apply numeric DEFAULT 0.85) RETURNS jsonb
LANGUAGE plpgsql AS $$
DECLARE
  em jsonb := payload->'email';
  x jsonb := payload->'extraction';
  intent text := CASE WHEN jsonb_typeof(x) = 'object' THEN x->>'intent' END;
  conf numeric := CASE WHEN jsonb_typeof(x->'confidence') = 'number' THEN (x->>'confidence')::numeric ELSE 0 END;
  pr jsonb := COALESCE(x->'project', '{}');
  up jsonb := COALESCE(x->'update', '{}');
  email_day date := ((em->>'receivedAt')::timestamptz AT TIME ZONE 'Asia/Dubai')::date;
  today date := (now() AT TIME ZONE 'Asia/Dubai')::date;
  reasons text[] := '{}';
  v_email_id int; v_agent int; v_type "ProjectType"%ROWTYPE; v_status_id int; v_status_name text;
  v_entity int; v_channel int; v_project "Project"%ROWTYPE; v_ref text; v_n int; v_last "Round"%ROWTYPE;
  v_received date; v_replied date; v_old_status text; v_unit "OrgUnit"%ROWTYPE; v_old_unit text;
BEGIN
  SELECT id INTO v_email_id FROM "InboundEmail" WHERE "messageId" = em->>'messageId';
  IF FOUND THEN
    RETURN jsonb_build_object('duplicate', true, 'id', v_email_id);
  END IF;

  INSERT INTO "InboundEmail" ("messageId", "fromAddress", subject, "receivedAt", "bodyText", model, extraction, confidence, intent, status, reason)
  VALUES (em->>'messageId', COALESCE(em->>'from', ''), COALESCE(em->>'subject', ''), (em->>'receivedAt')::timestamptz,
          left(em->>'bodyText', 20000), payload->>'model', x, CASE WHEN x IS NULL THEN NULL ELSE conf END, intent,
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
  IF conf < auto_apply THEN reasons := reasons || format('ثقة النموذج %s أقل من %s', conf, auto_apply); END IF;

  IF intent = 'new_project' THEN
    IF NULLIF(pr->>'title', '') IS NULL THEN reasons := reasons || 'لا يوجد عنوان للمشروع'::text; END IF;
    SELECT * INTO v_type FROM "ProjectType" WHERE code = pr->>'typeCode';
    IF NOT FOUND THEN reasons := reasons || ('نوع المشروع غير معروف: ' || COALESCE(pr->>'typeCode', '—')); END IF;
    IF NULLIF(pr->>'entityName', '') IS NOT NULL THEN
      SELECT id INTO v_entity FROM "Entity" WHERE "nameAr" = btrim(regexp_replace(pr->>'entityName', '\s+', ' ', 'g'));
      IF NOT FOUND THEN reasons := reasons || ('الجهة غير موجودة في القائمة: ' || (pr->>'entityName')); END IF;
    END IF;
    IF x->'confidentialHint' = 'true'::jsonb THEN reasons := reasons || 'قد يكون المشروع سرياً؛ يلزم تحديد قائمة الاطلاع'::text; END IF;
  ELSE
    SELECT * INTO v_project FROM "Project" WHERE ref = x->>'matchRef';
    IF NOT FOUND THEN reasons := reasons || ('المرجع غير موجود: ' || COALESCE(x->>'matchRef', '—')); END IF;
  END IF;

  IF array_length(reasons, 1) > 0 THEN
    UPDATE "InboundEmail" SET status = 'PENDING_REVIEW', reason = array_to_string(reasons, ' · '), "projectId" = v_project.id WHERE id = v_email_id;
    RETURN jsonb_build_object('id', v_email_id, 'status', 'PENDING_REVIEW', 'reason', array_to_string(reasons, ' · '));
  END IF;

  SELECT id INTO v_agent FROM "User" WHERE email = 'agent@system.local';

  IF intent = 'new_project' THEN
    SELECT id INTO v_channel FROM "Channel" WHERE "nameAr" = COALESCE(pr->>'channelName', 'البريد الإلكتروني');
    IF NOT FOUND THEN SELECT id INTO v_channel FROM "Channel" WHERE "nameAr" = 'البريد الإلكتروني'; END IF;
    v_received := COALESCE(v_received, email_day);
    INSERT INTO "RefCounter" (prefix, year, last) VALUES (v_type."refPrefix", extract(year FROM v_received)::int, 1)
      ON CONFLICT (prefix, year) DO UPDATE SET last = "RefCounter".last + 1 RETURNING last INTO v_n;
    v_ref := format('%s-%s-%s', v_type."refPrefix", extract(year FROM v_received)::int, lpad(v_n::text, 4, '0'));
    INSERT INTO "Project" (ref, title, "typeId", "statusId", "entityId", "channelId", "orgUnitId", nature, "firstReceivedAt", "lastAction", "updatedAt")
    VALUES (v_ref, btrim(pr->>'title'), v_type.id, COALESCE(v_status_id, (SELECT id FROM "Status" WHERE code = 'UNDER_STUDY')),
            v_entity, v_channel, v_unit.id, CASE WHEN v_type."hasNature" AND pr->>'nature' IN ('LEGISLATIVE', 'NON_LEGISLATIVE') THEN (pr->>'nature')::"Nature" END,
            v_received, NULLIF(up->>'action', ''), now())
    RETURNING * INTO v_project;
    INSERT INTO "Round" ("projectId", number, "receivedAt", "repliedAt") VALUES (v_project.id, 1, v_received, CASE WHEN v_replied >= v_received THEN v_replied END);
    INSERT INTO "ProjectEvent" ("projectId", kind, text, source, "actorUserId", "emailId")
    VALUES (v_project.id, 'CREATED', 'أُنشئ المشروع ' || v_ref || COALESCE(' وأُسند إلى ' || v_unit."nameAr", ''), 'AGENT', v_agent, v_email_id);
  ELSE
    SELECT * INTO v_last FROM "Round" WHERE "projectId" = v_project.id ORDER BY number DESC LIMIT 1;
    -- A reply closes the open round; a new receipt opens the next one.
    IF v_replied IS NOT NULL AND v_last.id IS NOT NULL AND v_last."repliedAt" IS NULL AND v_replied >= v_last."receivedAt" THEN
      UPDATE "Round" SET "repliedAt" = v_replied WHERE id = v_last.id;
      INSERT INTO "ProjectEvent" ("projectId", kind, text, data, source, "actorUserId", "emailId")
      VALUES (v_project.id, 'ROUND_REPLIED', format('تم الرد على الجولة %s بتاريخ %s', v_last.number, v_replied),
              jsonb_build_object('number', v_last.number, 'repliedAt', v_replied), 'AGENT', v_agent, v_email_id);
      v_last."repliedAt" := v_replied;
    END IF;
    IF v_received IS NOT NULL AND (v_last.id IS NULL OR (v_last."repliedAt" IS NOT NULL AND v_received >= v_last."repliedAt")) THEN
      v_n := COALESCE(v_last.number, 0) + 1;
      INSERT INTO "Round" ("projectId", number, "receivedAt") VALUES (v_project.id, v_n, v_received);
      INSERT INTO "ProjectEvent" ("projectId", kind, text, data, source, "actorUserId", "emailId")
      VALUES (v_project.id, 'ROUND_OPENED', format('ورد المشروع (الجولة %s) بتاريخ %s', v_n, v_received),
              jsonb_build_object('number', v_n, 'receivedAt', v_received), 'AGENT', v_agent, v_email_id);
    END IF;
    IF v_status_id IS NOT NULL AND v_status_id <> v_project."statusId" THEN
      SELECT "nameAr" INTO v_old_status FROM "Status" WHERE id = v_project."statusId";
      INSERT INTO "ProjectEvent" ("projectId", kind, text, source, "actorUserId", "emailId")
      VALUES (v_project.id, 'STATUS_CHANGED', format('تغيّرت الحالة من «%s» إلى «%s»', v_old_status, v_status_name), 'AGENT', v_agent, v_email_id);
    END IF;
    IF v_unit.id IS NOT NULL AND v_unit.id IS DISTINCT FROM v_project."orgUnitId" THEN
      SELECT "nameAr" INTO v_old_unit FROM "OrgUnit" WHERE id = v_project."orgUnitId";
      INSERT INTO "ProjectEvent" ("projectId", kind, text, data, source, "actorUserId", "emailId")
      VALUES (v_project.id, 'TRANSFERRED',
              CASE WHEN v_old_unit IS NULL THEN format('أُسند المشروع إلى «%s»', v_unit."nameAr") ELSE format('أُحيل المشروع من «%s» إلى «%s»', v_old_unit, v_unit."nameAr") END,
              jsonb_build_object('from', (SELECT code FROM "OrgUnit" WHERE id = v_project."orgUnitId"), 'to', v_unit.code), 'AGENT', v_agent, v_email_id);
    END IF;
    UPDATE "Project" SET "statusId" = COALESCE(v_status_id, "statusId"), "orgUnitId" = COALESCE(v_unit.id, "orgUnitId"), "lastAction" = COALESCE(NULLIF(up->>'action', ''), "lastAction"),
      "firstReceivedAt" = COALESCE("firstReceivedAt", v_received), "updatedAt" = now()
    WHERE id = v_project.id;
    v_ref := v_project.ref;
  END IF;

  IF NULLIF(up->>'action', '') IS NOT NULL THEN
    INSERT INTO "ProjectEvent" ("projectId", kind, text, source, "actorUserId", "emailId")
    VALUES (v_project.id, 'ACTION', up->>'action', 'AGENT', v_agent, v_email_id);
  END IF;
  UPDATE "InboundEmail" SET status = 'APPLIED', reason = x->>'reason', "projectId" = v_project.id, "finalExtraction" = x WHERE id = v_email_id;
  RETURN jsonb_build_object('id', v_email_id, 'status', 'APPLIED', 'projectRef', v_ref);
END;
$$;
