"""Builds db/upgrades/2026-11-26-department-targets.sql and n8n/upgrade-2026-11-26-department-targets.workflow.json.
Cumulative: starts with the 24 Nov upgrade's table changes (and the 10/11 Nov ones it carries), then adds the
26 Nov changes and the current db/n8n-direct-functions.sql. Run from the repo root:
python3 db/tools/build-department-targets-upgrade.py"""
import json, pathlib, uuid
ROOT = pathlib.Path(__file__).resolve().parents[2]
q = lambda s: "NULL" if s is None else "'" + str(s).replace("'", "''") + "'"
prev = (ROOT / "db/upgrades/2026-11-24-email-reading.sql").read_text(encoding="utf-8")
prev = prev[: prev.index("-- Test mode only: lets the n8n workflow")]
# The 24 Nov wording rules for the request kind are replaced below; keep only its TYPE rules.
prev = "\n".join(l for l in prev.splitlines() if not (l.startswith('INSERT INTO "ClassificationRule"') and "'NATURE'" in l))
rules = json.loads((ROOT / "backend/prisma/data/classification-rules.json").read_text(encoding="utf-8"))
migration = (ROOT / "backend/prisma/migrations/20261126060000_department_targets/migration.sql").read_text(encoding="utf-8")
old_nature = migration[migration.index("DELETE FROM \"ClassificationRule\""):].split("\n")[0]

sql = ["""-- Upgrade (26 Nov 2026): response-time targets per department and request kind, and who works on what.
-- * تشريعي = دراسة التشريعات (20 working days); غير تشريعي = طلب آراء تشريعية أو موافاتهم بقوانين أو مستندات (5 days).
--   For every project type. Only إدارة التشريعات المحلية has targets for now; other departments: no target yet.
-- * Who works on what is read from the email chain (Project.workers, ProjectMember.task).
-- * Saved chat conversations for the dashboard's «المحادثات» page (ChatConversation, ChatMessage), kept 30 days.
-- Includes the 24 Nov upgrade (and the 10/11 Nov changes it carries), so it works even if those were skipped.
-- Safe to run more than once.
""", prev, """
-- ===== 26 Nov 2026 =====
-- Targets move from project types to departments of the legal office.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'SlaRule' AND column_name = 'typeId') THEN
    DELETE FROM "SlaRule";
    ALTER TABLE "SlaRule" DROP CONSTRAINT IF EXISTS "SlaRule_typeId_fkey";
    DROP INDEX IF EXISTS "SlaRule_typeId_nature_key";
    ALTER TABLE "SlaRule" DROP COLUMN "typeId";
    ALTER TABLE "SlaRule" ADD COLUMN "orgUnitId" INTEGER NOT NULL;
    CREATE UNIQUE INDEX "SlaRule_orgUnitId_nature_key" ON "SlaRule"("orgUnitId", "nature");
    ALTER TABLE "SlaRule" ADD CONSTRAINT "SlaRule_orgUnitId_fkey" FOREIGN KEY ("orgUnitId") REFERENCES "OrgUnit"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
INSERT INTO "SlaRule" ("orgUnitId", nature, "workingDays")
SELECT u.id, v.nature::"Nature", v.days FROM "OrgUnit" u
CROSS JOIN (VALUES ('LEGISLATIVE', 20), ('NON_LEGISLATIVE', 5)) v(nature, days)
WHERE u.code = 'DEPT_LOCAL_LEGISLATION'
ON CONFLICT DO NOTHING;
-- Who works on what, read from the emails.
ALTER TABLE "Project" ADD COLUMN IF NOT EXISTS "workers" JSONB;
ALTER TABLE "ProjectMember" ADD COLUMN IF NOT EXISTS "task" TEXT;
-- Saved chat conversations («المحادثات»), kept 30 days after their last message.
CREATE TABLE IF NOT EXISTS "ChatConversation" (
    "id" SERIAL NOT NULL, "owner" TEXT NOT NULL, "title" TEXT NOT NULL, "titleSource" TEXT NOT NULL DEFAULT 'QUESTION',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ChatConversation_pkey" PRIMARY KEY ("id"));
CREATE TABLE IF NOT EXISTS "ChatMessage" (
    "id" SERIAL NOT NULL, "conversationId" INTEGER NOT NULL, "question" TEXT NOT NULL, "answer" TEXT NOT NULL,
    "failed" BOOLEAN NOT NULL DEFAULT false, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ChatMessage_pkey" PRIMARY KEY ("id"));
CREATE INDEX IF NOT EXISTS "ChatConversation_owner_updatedAt_idx" ON "ChatConversation"("owner", "updatedAt");
CREATE INDEX IF NOT EXISTS "ChatMessage_conversationId_id_idx" ON "ChatMessage"("conversationId", "id");
ALTER TABLE "ChatConversation" ADD COLUMN IF NOT EXISTS "userId" INTEGER;
CREATE INDEX IF NOT EXISTS "ChatConversation_userId_updatedAt_idx" ON "ChatConversation"("userId", "updatedAt");
-- Each person has their own conversations, linked to the tracker user with the same email when there is one.
UPDATE "ChatConversation" c SET "userId" = u.id FROM "User" u WHERE c."userId" IS NULL AND lower(u.email) = lower(c.owner);
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ChatConversation_userId_fkey') THEN
    ALTER TABLE "ChatConversation" ADD CONSTRAINT "ChatConversation_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ChatMessage_conversationId_fkey') THEN
    ALTER TABLE "ChatMessage" ADD CONSTRAINT "ChatMessage_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "ChatConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
-- Chat answers: 👍/👎 rating (agent quality tracker) and suggested follow-up questions.
ALTER TABLE "ChatMessage" ADD COLUMN IF NOT EXISTS "rating" SMALLINT;
ALTER TABLE "ChatMessage" ADD COLUMN IF NOT EXISTS "ratedAt" TIMESTAMP(3);
ALTER TABLE "ChatMessage" ADD COLUMN IF NOT EXISTS "suggestions" JSONB;
-- 7 Dec 2026: testers' feedback from the dashboard («إرسال ملاحظة», «ملاحظات الاختبار»).
CREATE TABLE IF NOT EXISTS "Feedback" (
    "id" SERIAL NOT NULL, "author" TEXT NOT NULL, "userId" INTEGER, "kind" TEXT NOT NULL, "priority" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'NEW', "page" TEXT NOT NULL, "url" TEXT, "projectRef" TEXT, "checkNo" INTEGER,
    "comment" TEXT NOT NULL, "screenshot" BYTEA, "screenshotType" TEXT, "reply" TEXT, "updatedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Feedback_pkey" PRIMARY KEY ("id"));
CREATE INDEX IF NOT EXISTS "Feedback_status_createdAt_idx" ON "Feedback"("status", "createdAt");
ALTER TABLE "Feedback" ADD COLUMN IF NOT EXISTS "itsdStatus" TEXT;
ALTER TABLE "Feedback" ADD COLUMN IF NOT EXISTS "itsdAt" TIMESTAMP(3);
ALTER TABLE "Feedback" ADD COLUMN IF NOT EXISTS "itsdTo" TEXT;
ALTER TABLE "Feedback" ADD COLUMN IF NOT EXISTS "itsdError" TEXT;
-- 7 Dec 2026: each person's dashboard language (عربي / English).
CREATE TABLE IF NOT EXISTS "UserPreference" ("owner" TEXT NOT NULL, "userId" INTEGER, "language" TEXT NOT NULL DEFAULT 'ar',
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, CONSTRAINT "UserPreference_pkey" PRIMARY KEY ("owner"));
CREATE UNIQUE INDEX IF NOT EXISTS "UserPreference_userId_key" ON "UserPreference"("userId");
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'UserPreference_userId_fkey') THEN
    ALTER TABLE "UserPreference" ADD CONSTRAINT "UserPreference_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'Feedback_userId_fkey') THEN
    ALTER TABLE "Feedback" ADD CONSTRAINT "Feedback_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
-- The request kind is now about what is asked (study vs opinion / documents): old wording rules out, new ones in.
""", old_nature]
for r in rules:
    if r["target"] == "NATURE":
        sql.append(f"INSERT INTO \"ClassificationRule\" (phrase, target, value, weight, scope, note) VALUES ({q(r['phrase'])}, {q(r['target'])}, {q(r['value'])}, {int(r['weight'])}, {q(r['scope'])}, {q(r['note'] or None)}) ON CONFLICT DO NOTHING;")
sql.append("""DO $$ BEGIN
  IF to_regclass('"_prisma_migrations"') IS NOT NULL THEN
    INSERT INTO "_prisma_migrations" (id, checksum, finished_at, migration_name, started_at, applied_steps_count)
    SELECT gen_random_uuid()::text, 'n8n-upgrade-2026-11-26', now(), m, now(), 1
    FROM unnest(ARRAY['20261126060000_department_targets', '20261126080000_chat_history', '20261126100000_chat_owner', '20261126120000_chat_feedback', '20261207080000_feedback', '20261207100000_feedback_itsd', '20261207120000_user_language']) m
    WHERE NOT EXISTS (SELECT 1 FROM "_prisma_migrations" WHERE migration_name = m);
  END IF;
END $$;
""")
sql.append((ROOT / "db/n8n-direct-functions.sql").read_text(encoding="utf-8"))
sql.append("""
-- 1 Dec 2026: projects whose title came out as «????» (letters lost in the email's subject) get a readable one from the
-- email that created them: the newest readable subject in its chain, else the model's title. Logged on the project.
WITH fix AS (
  SELECT p.id, p.title AS old, tracker_readable_subject(e.subject, e.chain, e.extraction) AS new
  FROM "Project" p JOIN "ProjectEvent" c ON c."projectId" = p.id AND c.kind = 'CREATED' JOIN "InboundEmail" e ON e.id = c."emailId"
  WHERE tracker_unreadable(p.title)
), upd AS (
  UPDATE "Project" p SET title = regexp_replace(fix.new, '^\\s*((fwd?|re)\\s*:\\s*)+', '', 'i'), "updatedAt" = now()
  FROM fix WHERE p.id = fix.id AND NOT tracker_unreadable(fix.new) RETURNING p.id, fix.old, p.title
)
INSERT INTO "ProjectEvent" ("projectId", kind, text, data, source)
SELECT id, 'FIELD_EDITED', format('أُصلح عنوان المشروع لأن حروفه لم تصل مقروءة في البريد: «%s» ← «%s»', old, title),
       jsonb_build_object('fields', jsonb_build_array('title'), 'repair', 'unreadableTitle'), 'AGENT' FROM upd;
""")
sql.append("""
-- 1 Dec 2026: attached files whose name arrived as «????» get a title read from the file itself (shown instead of the name).
UPDATE "InboundEmail" e SET attachments = (
  SELECT jsonb_agg(CASE WHEN a ? 'title' OR NOT tracker_unreadable(regexp_replace(a->>'name', '\\.[A-Za-z0-9]{2,5}$', '')) THEN a
                        ELSE a || COALESCE((SELECT jsonb_build_object('title', tracker_file_title(substr(sec, strpos(sec, E'\\n') + 1)))
                                              FROM regexp_split_to_table(e."attachmentText", E'\\n\\n(?==== )') sec
                                             WHERE left(sec, length('=== ' || (a->>'name') || ' ===')) = '=== ' || (a->>'name') || ' ==='
                                               AND tracker_file_title(substr(sec, strpos(sec, E'\\n') + 1)) IS NOT NULL LIMIT 1), '{}'::jsonb) END ORDER BY i)
    FROM jsonb_array_elements(e.attachments) WITH ORDINALITY x(a, i))
 WHERE jsonb_typeof(e.attachments) = 'array' AND COALESCE(e."attachmentText", '') <> ''
   AND EXISTS (SELECT 1 FROM jsonb_array_elements(e.attachments) a WHERE NOT a ? 'title' AND tracker_unreadable(regexp_replace(a->>'name', '\\.[A-Za-z0-9]{2,5}$', '')));
""")
sql.append("""
-- 7 Dec 2026: members added to «فريق العمل» after their emails were read are put on those projects now.
SELECT tracker_reassign_projects();
""")
text = "\n".join(sql)
(ROOT / "db/upgrades/2026-11-26-department-targets.sql").write_text(text, encoding="utf-8")

NS = uuid.UUID('6f1c1d2e-0000-4000-8000-000000002026')
nid = lambda s: str(uuid.uuid5(NS, s))
wf = {"name": "Legal tracker · database upgrade 26 Nov 2026 (department targets, who works on what)", "nodes": [
    {"parameters": {}, "id": nid("start"), "name": "Start", "type": "n8n-nodes-base.manualTrigger", "typeVersion": 1, "position": [0, 300]},
    {"parameters": {"operation": "executeQuery", "query": text, "options": {}}, "id": nid("pg"), "name": "Update database",
     "type": "n8n-nodes-base.postgres", "typeVersion": 2.5, "position": [240, 300]},
    {"parameters": {"width": 560, "height": 320, "content": "## Database upgrade · 26 Nov 2026\n"
        "Response-time targets per department and request kind (إدارة التشريعات المحلية: دراسة التشريعات 20 يوم عمل، طلب رأي أو قوانين أو مستندات 5 أيام), "
        "who works on what, read from the emails, saved chat conversations («المحادثات», kept 30 days), shared mailboxes and testers' feedback («ملاحظات الاختبار», 7 Dec).\n"
        "1. **Update database**: pick the tracker's Postgres credential.\n2. Click **Execute workflow** once (safe to run again).\n"
        "3. Then re-import `mailbox-test-postgres.workflow.json` and `dashboard.workflow.json`.\n\n"
        "Includes the 24 Nov upgrade (and the 10/11 Nov changes), so it works even if those were skipped. Needs a database from 9 Nov or later."},
     "id": nid("note"), "name": "Notes", "type": "n8n-nodes-base.stickyNote", "typeVersion": 1, "position": [0, 0]}],
    "connections": {"Start": {"main": [[{"node": "Update database", "type": "main", "index": 0}]]}},
    "settings": {"executionOrder": "v1"}, "pinData": {}}
(ROOT / "n8n/upgrade-2026-11-26-department-targets.workflow.json").write_text(json.dumps(wf, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
print("wrote db/upgrades/2026-11-26-department-targets.sql and n8n/upgrade-2026-11-26-department-targets.workflow.json")
