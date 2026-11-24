"""Builds db/upgrades/2026-11-24-email-reading.sql and n8n/upgrade-2026-11-24-email-reading.workflow.json
from the backend migration, the reference data (mailbox roles, classification rules) and db/n8n-direct-functions.sql.
Run from the repo root: python3 db/tools/build-email-reading-upgrade.py"""
import json, pathlib, re, uuid
ROOT = pathlib.Path(__file__).resolve().parents[2]
q = lambda s: "NULL" if s is None else "'" + str(s).replace("'", "''") + "'"
arr = lambda a: "ARRAY[" + ", ".join(q(x) for x in a) + "]::text[]" if a else "'{}'::text[]"
rules = json.loads((ROOT / "backend/prisma/data/classification-rules.json").read_text(encoding="utf-8"))
ref = (ROOT / "backend/prisma/reference-data.ts").read_text(encoding="utf-8")
roles = re.findall(r"\{ address: '([^']+)', names: \[([^\]]*)\], role: '([A-Z_]+)' \}", ref)
sql = ["""-- Upgrade (24 Nov 2026): reading emails fully. The whole email chain is read (rounds and dates from each
-- message's header), attachments are read (Word, Excel, PowerPoint, text; PDFs up to 2 pages until someone asks
-- for the full file), each email records whether it was read to its end, «منجز» needs a department team's
-- completion notice to Legal Operations or the DG office, status can be changed by hand (logged), and the type
-- and nature come with their evidence. Safe to run more than once.

SET search_path = public;
ALTER TABLE "InboundEmail" ADD COLUMN IF NOT EXISTS "attachmentText" TEXT;
ALTER TABLE "InboundEmail" ADD COLUMN IF NOT EXISTS "chain" JSONB;
ALTER TABLE "InboundEmail" ADD COLUMN IF NOT EXISTS "pdfReview" TEXT;
ALTER TABLE "InboundEmail" ADD COLUMN IF NOT EXISTS "pdfReviewAt" TIMESTAMP(3);
ALTER TABLE "InboundEmail" ADD COLUMN IF NOT EXISTS "pdfReviewBy" TEXT;
ALTER TABLE "InboundEmail" ADD COLUMN IF NOT EXISTS "readCheck" JSONB;
CREATE TABLE IF NOT EXISTS "MailboxRole" (
    "id" SERIAL NOT NULL, "address" TEXT NOT NULL, "names" TEXT[] DEFAULT ARRAY[]::TEXT[], "role" TEXT NOT NULL,
    "orgUnitCode" TEXT, "typeCode" TEXT, "note" TEXT, "active" BOOLEAN NOT NULL DEFAULT true,
    CONSTRAINT "MailboxRole_pkey" PRIMARY KEY ("id"));
CREATE UNIQUE INDEX IF NOT EXISTS "MailboxRole_address_key" ON "MailboxRole"("address");
CREATE TABLE IF NOT EXISTS "ClassificationRule" (
    "id" SERIAL NOT NULL, "phrase" TEXT NOT NULL, "target" TEXT NOT NULL, "value" TEXT NOT NULL,
    "weight" INTEGER NOT NULL DEFAULT 1, "scope" TEXT NOT NULL DEFAULT 'ANY', "note" TEXT, "active" BOOLEAN NOT NULL DEFAULT true,
    CONSTRAINT "ClassificationRule_pkey" PRIMARY KEY ("id"));
CREATE UNIQUE INDEX IF NOT EXISTS "ClassificationRule_phrase_target_value_scope_key" ON "ClassificationRule"("phrase", "target", "value", "scope");
-- So the backend sees this change as applied when it later uses this database.
DO $$ BEGIN
  IF to_regclass('"_prisma_migrations"') IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "_prisma_migrations" WHERE migration_name = '20261124060000_email_reading') THEN
    INSERT INTO "_prisma_migrations" (id, checksum, finished_at, migration_name, started_at, applied_steps_count)
    VALUES (gen_random_uuid()::text, 'n8n-upgrade-2026-11-24', now(), '20261124060000_email_reading', now(), 1);
  END IF;
END $$;

-- Known mailboxes: add the DG office and the other department team mailboxes the same way.
"""]
for address, names, role in roles:
    n = re.findall(r"'([^']*)'", names)
    sql.append(f"INSERT INTO \"MailboxRole\" (address, names, role) VALUES ({q(address)}, {arr(n)}, {q(role)}) ON CONFLICT (address) DO NOTHING;")
sql.append("\n-- Wording that points to a type or nature (classification signals). Edit or add rows to tune them.")
for r in rules:
    sql.append(f"INSERT INTO \"ClassificationRule\" (phrase, target, value, weight, scope, note) VALUES ({q(r['phrase'])}, {q(r['target'])}, {q(r['value'])}, {int(r['weight'])}, {q(r['scope'])}, {q(r['note'] or None)}) ON CONFLICT DO NOTHING;")
sql.append("\n" + (ROOT / "db/n8n-direct-functions.sql").read_text(encoding="utf-8"))
text = "\n".join(sql)
(ROOT / "db/upgrades/2026-11-24-email-reading.sql").write_text(text, encoding="utf-8")

NS = uuid.UUID('6f1c1d2e-0000-4000-8000-000000002024')
nid = lambda s: str(uuid.uuid5(NS, s))
wf = {"name": "Legal tracker · database upgrade 24 Nov 2026 (reading emails fully)", "nodes": [
    {"parameters": {}, "id": nid("start"), "name": "Start", "type": "n8n-nodes-base.manualTrigger", "typeVersion": 1, "position": [0, 300]},
    {"parameters": {"operation": "executeQuery", "query": text, "options": {}}, "id": nid("pg"), "name": "Update functions",
     "type": "n8n-nodes-base.postgres", "typeVersion": 2.5, "position": [240, 300]},
    {"parameters": {"width": 520, "height": 300, "content": "## Database upgrade · 24 Nov 2026 (reading emails fully)\n"
        "Whole email chains and rounds, attachment text, the «read in full» check, long-PDF confirmation, «منجز» rule, manual status, classification evidence.\n"
        "1. **Update functions**: pick the tracker's Postgres credential.\n2. Click **Execute workflow** once (safe to run again).\n"
        "3. Then re-import `mailbox-test-postgres.workflow.json` and `dashboard.workflow.json`.\n\n"
        "Needs the earlier upgrades (up to 11 Nov, project teams)."},
     "id": nid("note"), "name": "Notes", "type": "n8n-nodes-base.stickyNote", "typeVersion": 1, "position": [0, 0]}],
    "connections": {"Start": {"main": [[{"node": "Update functions", "type": "main", "index": 0}]]}},
    "settings": {"executionOrder": "v1"}, "pinData": {}}
(ROOT / "n8n/upgrade-2026-11-24-email-reading.workflow.json").write_text(json.dumps(wf, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
print("wrote db/upgrades/2026-11-24-email-reading.sql and n8n/upgrade-2026-11-24-email-reading.workflow.json", len(roles), "mailboxes", len(rules), "rules")
