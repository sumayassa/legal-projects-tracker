# متتبع المشاريع القانونية · Legal projects tracker

نظام عربي لمتابعة المشاريع التشريعية والقانونية بجميع أنواعها، مع لوحة متابعة للمساعدين والقيادات، وتحديث تلقائي من صندوق بريد مخصص عبر n8n ونموذج DeepSeek المحلي.

An Arabic (RTL) system to track every type of legal project, with a dashboard for assistants and executives, kept up to date from a dedicated Microsoft 365 mailbox through n8n and an on-prem DeepSeek model.

## المراحل · Phases

| | المرحلة | الحالة |
|---|---|---|
| 1 | أساس البيانات وواجهة البرمجة (هذا المستودع: `backend/`) | قيد المراجعة |
| 2 | الواجهة الأمامية Next.js وتسجيل الدخول بحساب Microsoft | لاحقاً |
| 3 | سير عمل n8n: قراءة البريد، الاستخراج، قائمة المراجعة، المساعد الذكي، متتبع جودة الوكيل، الملخص الأسبوعي | لاحقاً |
| 4 | الجاهزية للإنتاج: النسخ الاحتياطي، المراقبة، الأمان | لاحقاً |

## Backend (phase 1)

NestJS 11 · TypeScript · Prisma 6 · PostgreSQL. Folder: [`backend/`](backend/).

### What it does

- **Projects**: 14 project types from the workbook, each with its own reference series (`ق-2026-0001`, `م-2026-0001` …). List, filter, create, edit, status changes, actions.
- **Rounds** (replaces the packed «جميع/ تاريخ الورود» and «جميع/ تاريخ الرد» cells): each round has a received date and a reply date. A new round opens only after the previous one is replied.
- **Response-time target (مؤشر مدة الرد على الموضوع)**, per round, in working days after the received date up to the reply date (or today while open). Weekends (`WEEKEND_DAYS`, default Saturday and Sunday) and official holidays (admin-managed list) are excluded.
  - 20 working days for all legislation.
  - 5 working days for Emiri decrees, Chairman of the Executive Council decisions and Executive Council decisions marked non-legislative.
  - Other topics, meetings, studies and innovative solutions: no target (to confirm).
- **Confidential projects**: visible only to people on the project's access list and its lead. Admins do not see them automatically. Hidden projects return 404 and are left out of every list and dashboard total. Only the lead or an admin who can see the project manages its list.
- **Roles** from Microsoft Entra ID security groups: executive (read), assistant (read and edit), admin (also holidays, targets, lists).
- **History and audit**: every change writes a project event (shown on the project page) and an audit log row.
- **Legal office structure**: الشؤون القانونية والتشريعات → قطاع الاستشارات القانونية (إدارة الاستشارات القانونية، إدارة القرارات) and قطاع التشريعات (إدارة التشريعات المحلية، إدارة التشريعات الاتحادية). Each project has a handling department (`orgUnitCode`); moving it records a TRANSFERRED event. `/api/projects?unit=` filters by sector or department.
- **External sectors** («مع القطاع»): a sector can have departments under it. Admins load the list with `PUT /api/admin/sectors` and `[{"nameAr": "قطاع …", "departments": ["إدارة …"]}]`; nothing is deleted. A project's `sectorId` may point at a sector or one of its departments.
- **Dashboard summary**: totals, open projects at the office by sector and department (`byUnit`), projects «مع القطاع» by external sector and department (`byExternalSector`), «حالة الانتظار حسب الجهة» (counts and average age by holder), by type, response-target rate and open rounds over target, aging buckets.

### API

All routes are under `/api` and need a signed-in user, except `/api/health`.

| Method | Path | Who |
|---|---|---|
| GET | `/api/health` | anyone |
| GET | `/api/me`, `/api/lookups` | all roles |
| GET | `/api/projects?type=&status=&holder=OPEN\|OFFICE\|ENTITY\|SECTOR\|STOPPED\|CLOSED&entityId=&q=&confidential=&overdue=` | all roles |
| GET | `/api/projects/:ref` | all roles (404 if hidden) |
| POST | `/api/projects` | assistant, admin |
| PATCH | `/api/projects/:ref` | assistant, admin |
| POST | `/api/projects/:ref/rounds` · PATCH `/api/projects/:ref/rounds/:number` | assistant, admin |
| POST | `/api/projects/:ref/actions` | assistant, admin |
| PUT | `/api/projects/:ref/access` | project lead or admin |
| GET | `/api/dashboard/summary` | all roles |
| GET | `/api/admin/holidays` | all roles |
| GET | `/api/review?status=PENDING_REVIEW,FAILED` · POST `/api/review/:id/apply` · POST `/api/review/:id/dismiss` | assistant, admin |
| GET | `/api/agent-quality?since=YYYY-MM-DD` | assistant, admin |
| GET | `/api/agent/context` · POST `/api/agent/email-updates` | n8n only, HMAC-signed |
| PUT | `/api/admin/holidays` · DELETE `/api/admin/holidays/:date` · PUT `/api/admin/sla-rules` · POST `/api/admin/lists/:entities\|channels\|sectors` · PUT `/api/admin/sectors` · POST `/api/admin/team-members` | admin |

Dates are Gregorian `YYYY-MM-DD`. "Today" is the Abu Dhabi date.

### Mailbox agent (n8n)

[`n8n/mailbox-ingestion.workflow.json`](n8n/mailbox-ingestion.workflow.json) reads unread emails from the Microsoft 365 mailbox every 10 minutes, asks DeepSeek (SGLang) to extract the update, and posts it to `/api/agent/email-updates`. Setup steps are in [`n8n/README.md`](n8n/README.md).

- Calls are signed: header `x-agent-timestamp` (Unix seconds) and `x-agent-signature` = hex HMAC-SHA256 of `"<timestamp>.<raw body>"` with `AGENT_WEBHOOK_SECRET`. Requests older than 5 minutes are refused.
- The prompt, JSON schema and lists (types, statuses, entities, open projects) are served by `/api/agent/context`, so they change with the code, not inside n8n.
- Each email is stored once (by Graph message id). Confident extractions (`AGENT_AUTO_APPLY_CONFIDENCE`, default 0.85) with known type and entity are applied; the rest go to the review queue. Possible confidential new projects always wait for review. Emails about a confidential project appear in the queue only for people who can see that project.
- `/api/agent-quality` reports the auto-apply rate, review edits, dismissals, unreadable answers and which fields assistants corrected most (intent, matched project, type, entity, dates, status).

### Run locally

```bash
cd backend
cp .env.example .env          # set DATABASE_URL; AUTH_MODE=dev and NODE_ENV=development for local work
npm ci
npm run db:migrate            # create tables
npm run db:seed               # types, statuses, channels, 75 entities, response targets
npm run db:seed:sample        # optional demo projects (refused when NODE_ENV=production)
npm run dev                   # http://localhost:4000/api
curl -H 'x-dev-user: demo.exec@example.local' localhost:4000/api/dashboard/summary
```

Tests (`TEST_DATABASE_URL` must point at an empty database the tests may wipe; API tests are skipped without it):

```bash
TEST_DATABASE_URL=postgresql://user:pass@localhost:5432/legal_tracker_test npm test
npm run typecheck
```

### Deploy

- **Existing PostgreSQL** (for example the server n8n uses): run [`db/init.sql`](db/init.sql) once as a superuser to create the `legal_tracker` database and login, then set `DATABASE_URL`.
- **Docker**: `docker compose up -d --build` starts PostgreSQL and the API. The API container applies migrations and refreshes the reference lists on every start. For production, remove the `db` service and point `DATABASE_URL` at your server.
- **Microsoft sign-in**: register an API app in Entra ID, expose a scope, and set `ENTRA_TENANT_ID`, `ENTRA_API_AUDIENCE` and the three `ENTRA_GROUP_*` object ids. Tokens must include the `groups` claim.

### Not in phase 1

The Next.js screens (including the review queue and quality pages), the chat agent workflow and the weekly email workflow come next.
