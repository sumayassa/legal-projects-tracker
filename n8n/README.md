# n8n workflows

## mailbox-ingestion.workflow.json · قراءة البريد وتحديث المشاريع

Built and tested on n8n 2.27.5. To change it, edit `tools/build-mailbox-workflow.py` and run `python3 n8n/tools/build-mailbox-workflow.py`.

```
Every 10 minutes → Config → sign → Get prompt and lists (tracker)
  → Read unread emails (Graph) → One item per email → Build model request
  → Ask DeepSeek (SGLang) → Prepare tracker update → sign → Send to tracker → Mark email as read
```

### Import

In n8n: **Workflows → Create workflow**, then paste the file's contents onto the canvas (Ctrl+V), or use **⋯ → Import from file**.

### Set up

1. **Tracker**: set `AGENT_WEBHOOK_SECRET` in the backend `.env` to a long random value (`openssl rand -hex 32`) and restart the API.
2. **Config** node:
   - `backendUrl`: the tracker API address, for example `https://legal-tracker.example.gov.ae` (no trailing slash; n8n must reach it).
   - `agentSecret`: the same value as `AGENT_WEBHOOK_SECRET`.
   - `mailbox`: `me` when the Outlook credential is signed in as the tracker mailbox; `users/legal-tracker@yourdomain.gov.ae` for a shared mailbox.
   - `folder`: `inbox`, or a folder id.
   - `llmUrl`: your SGLang address ending in `/v1/chat/completions`.
   - `llmModel`: `deepseek-ai/DeepSeek-V4.1-Flash-101`.
   - `batchSize`: emails per run (default 10).
3. **Read unread emails** and **Mark email as read**: choose a *Microsoft Outlook OAuth2 API* credential. It needs `Mail.ReadWrite` (and `Mail.ReadWrite.Shared` for a shared mailbox).
4. **Ask DeepSeek**: choose a *Header Auth* credential with name `Authorization` and value `Bearer <key>`, or set Authentication to *None* if SGLang has no key.
5. Click **Execute workflow** once and check the tracker (`/api/review`, the project list), then **Activate**.

### Behaviour

- Failed steps leave the email unread, so the next run retries it. The tracker records each message id once, so a retry never creates a duplicate.
- The tracker decides what to apply. Low confidence, an unknown entity or type, a reference that does not exist, or a possibly confidential new project all go to the review queue.
- If the model's answer is not valid JSON, the email is still sent with the error and appears in the review queue as FAILED.
- The secret sits in the Config node. Restrict who can open this workflow in n8n.

## mailbox-test-postgres.workflow.json · وضع الاختبار (بدون الخادم)

Test mode: the same mailbox and DeepSeek steps, but the result is written straight to PostgreSQL through the n8n Postgres node. Use it to try the mailbox and the model before the backend is deployed. Regenerate with `python3 n8n/tools/build-postgres-test-workflow.py` (it copies the prompt and schema from the backend code).

1. Create an empty database, for example `CREATE DATABASE legal_tracker;`, and run [`db/tracker-test-setup.sql`](../db/tracker-test-setup.sql) in it once (pgAdmin, DBeaver, psql, or an n8n Postgres node with "Execute a SQL query"). It creates the tables, the workbook lists and two functions, `tracker_agent_context()` and `tracker_ingest_email()`.
2. In n8n, create a Postgres credential for that database and pick it in **Load lists** and **Save to tracker database**.
3. Outlook and DeepSeek credentials and the **Config** node as above (no backend address or secret needed).
4. Send a test email and click **Execute workflow**.

Useful queries:

```sql
-- What happened to each email
SELECT id, "receivedAt", subject, status, intent, confidence, reason FROM "InboundEmail" ORDER BY id DESC;
-- Projects created or updated
SELECT p.ref, p.title, s."nameAr" AS status, e."nameAr" AS entity, p."lastAction" FROM "Project" p
  JOIN "Status" s ON s.id = p."statusId" LEFT JOIN "Entity" e ON e.id = p."entityId" ORDER BY p."updatedAt" DESC;
-- What the model proposed for emails waiting for review
SELECT id, subject, reason, jsonb_pretty(extraction) FROM "InboundEmail" WHERE status = 'PENDING_REVIEW';
```

Limits of test mode: no review screen yet (read the queue with the query above), entity names must match the list exactly, and confidentiality is not managed. When the backend runs on the same database, switch to `mailbox-ingestion.workflow.json`; the data stays.
