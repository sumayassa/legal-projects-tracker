# n8n workflows

## mailbox-ingestion.workflow.json · قراءة البريد وتحديث المشاريع

Built and tested on n8n 2.27.5. To change it, edit `tools/build-mailbox-workflow.py` and run `python3 n8n/tools/build-mailbox-workflow.py`.

```
Every 10 minutes → Config → sign → Get prompt and lists (tracker)
  → Read unread emails (Graph) → One item per email → Build model request
  → Ask DeepSeek (OpenAI node → SGLang) → Prepare tracker update → sign → Send to tracker → Mark email as read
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
   - `llmModel`: `deepseek-ai/DeepSeek-V4.1-Flash`.
   - `batchSize`: emails per run (default 10).
3. **Read unread emails** and **Mark email as read**: choose a *Microsoft Outlook OAuth2 API* credential. It needs `Mail.ReadWrite` (and `Mail.ReadWrite.Shared` for a shared mailbox).
4. **Ask DeepSeek** is the n8n **OpenAI** node. Create an *OpenAI* credential (Credentials → Create → OpenAI):
   - **API Key**: your SGLang key, or any text (for example `none`) if SGLang has no key.
   - **Base URL**: your SGLang address ending in `/v1`, for example `http://sglang.internal:30000/v1`.
   - Leave Organization ID empty. Pick this credential in the node.

   The node is kept at version 1.8 on purpose: it calls `/v1/chat/completions`, which SGLang serves. The newer OpenAI node version calls OpenAI's Responses API instead. JSON output is switched on, and the JSON schema is written into the prompt.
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
3. Outlook and OpenAI (SGLang) credentials and the **Config** node as above (no backend address or secret needed).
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

## Attachments

Attachments are not copied. For each email the workflow reads the list of files (name, type, size; inline signature images are skipped)
and the email's Outlook on the web link (`webLink`), and saves both on `InboundEmail`. The dashboard lists the files and opens
the email in Outlook, where they can be downloaded. The link works for people who can open that mailbox
(for a shared mailbox: Full Access or delegate rights); others see the list but cannot open the files.
The file names are also given to the model, since they often name the draft. Emails attached to an email (Outlook item
attachments) are read with «Read attached emails» and their text is added to the model input and to the stored body;
if Graph refuses that call, the email is still processed without them.

## Project teams

Each team member (`TeamMember`) can have a department (`orgUnitId`), name variants (`aliases`) and be the head of
that department (`OrgUnit.leadMemberId`). When an email creates or updates a project, `tracker_auto_assign` adds the
team members who are on the email (from, to, cc; matched by email address) or named in its subject or text (name or
alias, Arabic spelling variants ignored). If none is found and the project has no team yet, the department head
becomes its lead. It never removes anyone. People edit teams with:

- `tracker_save_team_member(p_id int, p_name text, p_email text, p_unit_code text, p_is_dept_lead boolean DEFAULT false, p_active boolean DEFAULT true, p_aliases text[] DEFAULT '{}') → {ok, id | error}`
- `tracker_set_project_team(p_project_id int, p_member_ids int[], p_lead_id int DEFAULT NULL, p_actor text DEFAULT NULL) → {ok, changed, added, removed | error}`

Both log a `TEAM_CHANGED` project event. The backend follows the same rules. `directory-check.workflow.json` shows what
your Outlook credential may read from the Microsoft 365 directory (department, job title, manager).

## Upgrading a test database

If you ran an earlier `db/tracker-test-setup.sql`, run the matching upgrade once, in date order: paste the ready-made n8n workflow (for example `upgrade-2026-11-09-departments.workflow.json`) and execute it with the tracker's Postgres credential, or run the SQL file from [`db/upgrades/`](../db/upgrades/) yourself:

- `2026-11-09-departments.sql`: adds the legal office structure (الشؤون القانونية والتشريعات → sectors → departments) and each project's handling department, and updates the two test-mode functions.
- `2026-11-09-sector-tree.sql` (`upgrade-2026-11-09-sector-tree.workflow.json`): lets an external sector have departments under it, for the «مع القطاع» drill-down. Run it after the departments upgrade.
- `2026-11-09-retry-unreadable.sql` (`upgrade-2026-11-09-retry-unreadable.workflow.json`): emails whose model answer could not be read are tried again on the next run. Safe to run more than once.
- `2026-11-10-review-from-dashboard.sql` (`upgrade-2026-11-10-review-from-dashboard.workflow.json`): the dashboard can approve, correct and dismiss held emails. Includes the retry change above. Safe to run more than once.
- `2026-11-11-project-teams.sql` (`upgrade-2026-11-11-project-teams.workflow.json`): project teams (see above). Includes the functions above.
- `2026-11-24-email-reading.sql` (`upgrade-2026-11-24-email-reading.workflow.json`): reading emails fully (see below). Run it after the project teams upgrade, then re-import the mailbox and dashboard workflows.
- `2026-11-26-department-targets.sql` (`upgrade-2026-11-26-department-targets.workflow.json`): response-time targets per department and request kind, who works on what, and saved chat conversations (see below). Includes the 24 Nov upgrade, so it is the only one to run on a database from 9 Nov or later. Safe to run more than once. Then re-import the mailbox and dashboard workflows.
- `2026-11-10-outlook-attachments.sql` (`upgrade-2026-11-10-outlook-attachments.workflow.json`): each email keeps its Outlook link and attachment list (columns `webLink`, `attachments`). Includes the functions above. Safe to run more than once.

Then re-import `mailbox-test-postgres.workflow.json`, since its prompt now lists the departments.

## Chat: answers you can act on (26 Nov 2026)

- While the model answers, the question shows at once with a «جارٍ التفكير…» bubble and Send is locked (a small script; without it the page still works).
- A failed answer says why and has «إعادة المحاولة», which asks again and replaces the failed answer.
- Every answer has 👍/👎 (`ChatMessage.rating`), counted in the agent quality tracker (`GET /api/agent-quality` → `chat`).
- The latest answer offers two or three follow-up questions the model suggests («اقتراحات: …», stored in `ChatMessage.suggestions`).
- Project references in answers open the project page; the data source is said once in the header; rename and delete are in the ⋯ menu (delete asks to confirm), and each conversation in the list has its own delete button.
- Backend: `PATCH /api/chat/conversations/:id/messages/:messageId` `{ rating: 1 | -1 | 0 }` (own conversations only), `POST /api/chat/turns` takes `suggestions` and `retryOf`.
- Needs the 26 Nov upgrade again (it now adds the rating and suggestion columns; safe to rerun).

## Re-importing a workflow

Replace a workflow by importing it into an EMPTY canvas (select all, delete, then Import from File). Pasting it next to the old nodes makes n8n rename the new ones («Login settings2», «Read tracker data2»…), and the Code nodes, which look up the original names, then fail. When a dashboard step fails, the page now says which step and why (for example the database upgrade it needs) instead of «Workflow execution failed».

## Testing with your own mailbox

The workflow reads unread emails in one folder and marks them as read. Do not point it at your Inbox while testing: create a folder such as «Tracker test», run `find-mail-folders.workflow.json` to get its id, put that id in Config `folder`, and set `batchSize` to 1.

## Dashboard (before the front end exists)

`dashboard.workflow.json` serves an Arabic dashboard straight from the tracker database, laid out like the approved prototype: a navy side menu and three pages, chosen by `?view=`. The landing page (لوحة المتابعة) has the KPI cards (each opens the project list filtered), the watch list right under them, the response-time targets (20 and 5 working days), waiting status with sector and department drill-down, project ages, open projects by type, monthly received and completed, workload per consultant, top entities and the watch list. `?view=projects` is the project list: search, type and department filters (entity and consultant under «تصفية إضافية»), removable filter chips, waiting-place pills with counts, sortable columns, and the current round in red only when it is over its target. Each project row opens `?view=project&ref=…`, the project page: where it is now and for how long, the current round and target date, project details, team, rounds against their targets, the action log, and the attachments with Outlook links (read-only; edits stay in the app). `?view=review` is the review queue (قائمة المراجعة): reason filter pills, possibly confidential and oldest emails first with their age, the email, what the agent understood with a confidence per field (from `extraction.fieldConfidence`, a dash when the model gave none), and accept or reject (a reason is required; a rejection can be undone for 15 minutes), followed by the latest emails. Every page has the chat assistant («اسأل عن مشروع», bottom left): each question is posted to the same page and «Ask DeepSeek» (the OpenAI node, version 1.8, with the *LLM* credential, which holds the server address; model id `llmModel` in «Login settings») answers from the dashboard data only, built by `dashboard/prepare-chat.js`, so confidential projects are never in its context; it is read-only and keeps the last three turns for follow-ups. `?view=team` (فريق العمل) adds and edits team members (email, department, name variants, department head, active), lists the department heads, and each project page has «تعديل الفريق» to choose its members and lead (needs the 2026-11-11 project teams upgrade; logged as TEAM_CHANGED; not offered for confidential projects). Attachments stay in Outlook: the review page and each project's details list the file names and sizes with a «فتح في Outlook» link (needs the 2026-11-10 Outlook attachments upgrade; hidden for possibly confidential emails). Set your own user name and password in «Login settings», pick the tracker's Postgres credential on «Read tracker data» and «Save review», publish the workflow, and open the Production URL of «Open dashboard» (signing in takes two requests, so the Test URL is not enough). The page shows its own sign-in form and keeps a signed session cookie for `sessionHours`. Held emails can be corrected, accepted or rejected (with a reason, kept in `finalExtraction`) from the review page; possibly confidential ones stay hidden until a reviewer confirms they are not. Confidential projects and emails about them are never shown. The page is built from `dashboard/dashboard-data.sql`, `dashboard/save-review.sql`, `dashboard/prepare-review.js` and `dashboard/render.js` together with `dashboard/auth.js` and `dashboard/login.js` by `tools/build-dashboard-workflow.py`.

## Reading emails fully (24 Nov 2026)

The test mailbox workflow processes one email at a time («Loop over emails») and:

- **Splits the email chain** into its messages (Outlook From/Sent/To/Subject blocks in English or Arabic, "On … wrote:"), oldest first, each with the date read from its own header (numbers day first: 28-7-2026 is 28 July). The model gives every message a role (REQUEST, REPLY, COMPLETION, INTERNAL, OTHER); the rounds and the first received date come from those roles and the header dates, not from the date the email reached the mailbox. A new project with no received date is held for review.
- **Reads attachments**: Word, Excel, PowerPoint and text files in full (inside the Code node, no extra packages); PDFs through «Read PDF text» (Extract from File), the first `pdfPreviewPages` (2) pages only. Scanned PDFs, images and old .doc files are listed as not readable. Each file keeps its read status in `InboundEmail.attachments`, and the text in `attachmentText`.
- **Checks that the email was read to its end** (`InboundEmail.readCheck`): the whole chain is always sent (attachments share what is left of `maxInputChars`); the model must return the code printed on the last line, classify every message, and not run out of answer room; and the prompt size the server reports must match what was sent. Otherwise the email is held with «لم تُقرأ الرسالة كاملة» and the reasons, shown in red on the review and project pages. Attachments never count here.
- **Long PDFs** (`pdfReview`): the dashboard shows a separate notice with «اقرأ الملف كاملاً» (the next mailbox run reads the whole PDF again through «Full-read requests», re-runs the model, and updates the project, logging each change) or «الاكتفاء بالصفحات الأولى» (with undo).
- **«منجز»** (rule of 26 Nov 2026): a closing status from an email is applied only when (1) Legal Operations or the DG office (MailboxRole `OPERATIONS`, `DG_OFFICE`) sends the email to the requesting entity or to anyone outside the legal affairs (the legal affairs' mailboxes `OPERATIONS`, `DEPARTMENT_TEAM`, `DG_OFFICE` and the team members' emails count as inside), (2) the email means the work is done (final opinion, final reply or draft; the model marks it COMPLETION; a clarification or a request for information is a REPLY), and (3) no new request reached the office after it. Otherwise the email waits for review with the reason. The DG office mailbox must be added to MailboxRole. Status can still be changed by hand (logged).
- **Classification with evidence**: wording rules (`ClassificationRule`: phrase, TYPE or NATURE, value, weight, scope SUBJECT / LETTERHEAD / ANY) and sender mailboxes (`MailboxRole.typeCode`) score the type and nature; the scores go to the model, which must give `typeReason` and `natureReason`. A strong signal (`strongSignal`, 5) that disagrees with the model holds the email for review. Edit the tables to tune the rules.

## Request kind, department targets, who works on what (26 Nov 2026)

- **Request kind** (`Project.nature`, «الطابع»), for every project type, decided by what the office is asked to do: **تشريعي = دراسة التشريعات** (a draft to study, review, draft or comment on, even when the letter asks for «مرئياتكم») and **غير تشريعي = طلب آراء تشريعية أو موافاتهم بقوانين أو مستندات** (an opinion on a question with no draft, or copies of laws, decisions or documents). The model gets these definitions and the wording rules for NATURE were replaced to match; the review and project pages and the KPI card explain the difference («ما الفرق بين الطلب التشريعي وغير التشريعي؟»).
- **Targets per department** (`SlaRule`: orgUnitId, nature, workingDays; replaces the per-type rules): إدارة التشريعات المحلية has 20 working days for دراسة التشريعات and 5 for طلب رأي أو قوانين أو مستندات. A department without rules uses its sector's; other departments show «لا يوجد مؤشر بعد», a project without a department has no target, and a project whose request kind is not known yet gets the 20-day target, marked as assumed. `tracker_sla_target(orgUnitId, nature)` gives the target; add a department's targets with `INSERT INTO "SlaRule" ("orgUnitId", nature, "workingDays")` (or `PUT /api/admin/sla-rules` with `orgUnitCode`).
- **Who works on what**: the model lists the legal office people working on the project (`assignees`: name, email, task, lead, evidence) from the whole chain. Team members are matched by address, name, name variant or short form of the name, put on the project with their task (`ProjectMember.task`), and the one in charge becomes lead if the project has none. Everyone named, including people not in the team list, is kept on `Project.workers` and shown on the project page («من يعمل على ماذا», with a link to add the missing ones); the workload card lists each consultant's projects and tasks.
- **Chat**: the expand button in the chat header enlarges it to almost the full window (and back); it stays enlarged after each question.
- **«المحادثات» page** (`?view=chat`, in the side menu): every chat conversation is saved (`ChatConversation`, `ChatMessage`; `tracker_chat`, nodes «Chat record» → «Chat history») and deleted 30 days after its last message. A new conversation is named automatically: the assistant adds a title line to its first answer (taken off the answer), with the question as fallback until one comes. Conversations can be opened, continued, renamed (then never renamed automatically) or deleted; the floating chat continues the conversation it started and links to the page. Each person has their own conversations: add one sign-in per person in «Login settings» `users` (`name:password` per line, the name can be their email); a conversation is linked to the tracker user with that email. The backend has the same rule (`/api/chat/conversations`, `/api/chat/turns`: only the signed-in user's own conversations, admins included).

Regression cases from the 24 Nov demo: `node n8n/mailbox/test/run-tests.js` (helpers) and `PGURL=postgresql://postgres@localhost:5432 node n8n/mailbox/test/e2e.js` (the real Code nodes and database functions against a scratch database; needs `pdfjs-dist`, see the file).

## Correcting project details (27 Nov 2026)

The project page's header has «تعديل المشروع» (opens a side panel over the page with the form; ×, «إلغاء», the dimmed page or Esc close it) and the status chip «الحالة: … ▾» (a short menu to pick the new status with an optional reason). «تعديل الفريق» is a quiet link in the team card and opens the same kind of side panel. «طابع المشروع» has a small ⓘ that explains تشريعي and غير تشريعي. The page works without scripts; the script only adds Esc and click-outside closing.
- Only the fields that differ are saved, in one step (`tracker_set_project_details`): if one field is wrong (an entity not in the list, a future date, a first date after the first round's reply), nothing changes and the page shows why, keeping what was typed.
- Each change is logged on the project as «القيمة السابقة ← الجديدة» with who made it and the optional reason (FIELD_EDITED, source USER); a new department is logged as TRANSFERRED, like the agent's own transfers.
- The reference number stays when the type changes. A new department or request kind changes the response-time target; a new first date also moves the start of the first round.
- The backend has the same: `PATCH /api/projects/:ref` now also takes `typeCode` and `firstReceivedAt`, and `/api/agent-quality` reports `projectEdits` (how many corrections, on how many projects, by field) for the agent quality tracker.
- Needs `upgrade-2026-11-26-department-targets.workflow.json` run again (safe to repeat) for the new database function, then the new `dashboard.workflow.json`.

## Subjects and file names that arrive as «????» (1 Dec 2026)

Some mail clients send Arabic subjects and attachment names in an old encoding, and the letters arrive as «?». The body is not affected.
- The dashboard shows a readable subject instead (`tracker_readable_subject`): the newest readable «Subject:» line in the email's chain, else the title the model read from the email.
- A new project never gets a «????» title: it takes the same readable subject. Running the 26 Nov upgrade again renames projects saved earlier with such a title, from the email that created them, and logs the change.
- On the project page, a file sent again in replies or forwards is listed once, with its most readable name (or «لم يصل اسمه مقروءاً في البريد» when no copy has one).

### Emails held because they were too long (1 Dec 2026)

Forwarded chains repeat disclaimers, signatures and quoted letters; the reader keeps each long repeated paragraph
(120+ characters) once. An email that was still held as «لم تُقرأ الرسالة كاملة» can be read again: raise
`maxInputChars` in Config if needed (the model has a 512K-token window; 400000 is safe), mark the email unread in
Outlook and run the mailbox workflow. Since 1 Dec an email not read in full for a reason that can pass (answer cut off, text trimmed by
the server, end code missing) is left unread and read again on the next runs, `readAgainTries` reads in all (Config,
default 3; 1 = no retry, suggested 1 or 2 in production). An email too long for `maxInputChars` is not retried, because
it would come out the same: it is marked as read and goes to review at once. The saved email is replaced (not duplicated), its project is refreshed and the
project log says «أُعيدت قراءة الرسالة كاملة». Needs today's upgrade (upgrade-2026-11-26-department-targets).

Attached files whose name arrives as «????» are shown under their own title (read from the file: the first line near
the top naming a kind of document, else its first Arabic line), with the file type; the upgrade adds titles to files
saved before.

### Team members added after their emails were read (7 Dec 2026)

Saving a member on «فريق العمل» (new, or a new name, alias or address) runs the team assignment again over the
emails already saved (`tracker_reassign_projects()`): the member is put on every project whose emails show them (on
the email, named in it, or named by the model as working on it), with their task, and a name shown as «ليس في قائمة
الفريق» is linked to them. Nobody is removed, and someone a person took off a project by hand is not put back. The
upgrade runs it once for members already on the list.

### Shared mailboxes on «فريق العمل» (7 Dec 2026)

«صناديق البريد المشتركة» is the second tab of the «فريق العمل» page (`?view=team&tab=mailboxes`), laid out like the members tab of
the approved design: an add card beside a card explaining the kinds, then the list; «تعديل» opens the side panel (as on the
project page), where the mailbox is also switched off or on. It lists the legal affairs' shared mailboxes (Legal Operations, a
department's team mailbox with its department, the DG office). Add or edit one there, or switch it off and on (never
deleted). Emails to or from them count as inside the legal affairs for the «منجز» rule; they are never team members
or workers, and a team member cannot use one of their addresses. Backend: GET/POST /api/admin/mailboxes,
PUT /api/admin/mailboxes/:id (admins). Needs today's upgrade.


## Testers' feedback in the dashboard (7 Dec 2026)
- **«إرسال ملاحظة»** sits at the bottom of the side menu on every page. It opens a side panel over the page. The page is recorded by itself, with its filters or project (for example «قائمة المشاريع · تصفية: بحث: الجمارك»). The tester picks مشكلة / اقتراح and عالي / متوسط / منخفض, writes the comment, can link one of the 33 items of the user-testing checklist, and can add a screenshot by choosing, dropping or pasting it (Ctrl+V). The page's script shrinks the screenshot to 1600 px wide. Where scripts are blocked, the file is sent as it is.
- **«متابعة الملاحظات»** (`?view=feedback`; called «ملاحظات الاختبار» before the 7 Dec redesign) lists the feedback with counts, status filters (المفتوحة, جديدة, قيد المعالجة, عولجت, ملاحظاتي, الكل) and «تنزيل Excel». The export is a CSV with the columns of the workbook's «ملاحظات عامة» sheet plus status, test item, date and reply. Each row has a one-click next step («بدء المعالجة»، «تمّت المعالجة»، «إعادة فتح») that keeps the reply, and a card explains the three statuses. Opening an item (`&fb=ID`) shows its screenshot and lets the team pick the status, with what each status means, and write a reply that the tester sees.
- **Where it is stored:** table `Feedback` (function `tracker_save_feedback`, created by the cumulative upgrade). Backend: `GET/POST /api/feedback`, `PATCH /api/feedback/:id` (admins and assistants), `GET /api/feedback/:id/screenshot`.
- **What it does not cover:** ratings of the assistant's answers stay on the chat's 👍/👎, and extraction accuracy stays in the agent quality tracker. This feedback is about the app itself.
- **Email to ITSD (7 Dec 2026):** «Login settings» has `itsdEmail` (empty means off; separate several addresses with `;`), `itsdKinds` (`PROBLEM` by default, or `PROBLEM,SUGGESTION`) and `dashboardUrl` (optional, used for the link in the email).
  - New feedback of those kinds is emailed through Microsoft Graph (`/me/sendMail`) with the screenshot attached. This uses the node «Email ITSD», which needs the Outlook credential with Mail.Send.
  - The item records sent or failed, with the reason (`Feedback.itsd*`).
  - A failed email never blocks saving the feedback. The side panel has «إرسال إلى ITSD» / «إعادة الإرسال».

## English version (7 Dec 2026)

- A language button (globe + the other language's name, «English» or «العربية») in the top corner at the end of the line on every page and on the sign-in page; on phones it sits in the top bar next to «القائمة» (shortened to EN / ع on narrow screens). Arabic, right to left, stays the default; the choice is kept per person in `UserPreference` (`tracker_set_language`; backend `GET/PUT /api/me/preferences`).
- `n8n/dashboard/i18n.js` is put in front of the page code by the builder. `toEnglish()` turns the finished page left to right and translates the fixed text (labels, statuses, types, messages, dates). What came from emails and people stays as written; Arabic parts inside English lines are kept in order with right-to-left isolates. «تنزيل Excel» has English headings in English.
- The chat answers in English when English is chosen, and says "average", never "median".
- New fixed text on a page needs an entry in `I18N_EXACT` (or a pattern in `I18N_PATTERNS` when it holds numbers). The e2e test fails if a page's main labels stay in Arabic in English.

## «جودة الوكيل» (7 Dec 2026)

- `?view=quality`, in the side menu after «قائمة المراجعة». It follows the approved canvas page (`Quality.dc.html`) with real figures: last 7, 30 or 90 days compared with the period before.
- Accuracy is measured on the emails a person reviewed: the agent's suggestion (`extraction`) against what was approved (`finalExtraction`), field by field. Rejections are emails dismissed in review, with their reasons. Edits after saving come from «تعديل المشروع».
- Reading: read in full, read again, PDFs read only in part, failures. Chat: answers, 👍/👎, failed answers. Open tester feedback about the review queue and project pages is listed.
- Averages only. Model latency and tokens are not recorded, so they are not shown. Emails about confidential projects are counted but their subjects are hidden.
- The figures come from `quality` in `dashboard-data.sql`, computed only on this page (`$3` = days).
