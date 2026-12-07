// End-to-end regression cases from the 24 Nov 2026 demo, without Outlook or DeepSeek: runs the workflow's real
// Code nodes (from n8n/mailbox-test-postgres.workflow.json) with recorded Graph answers and the model answer we
// expect, reads PDFs with the same pdf.js call as n8n's «Extract from File», and applies the result with the real
// database functions in a scratch PostgreSQL database.
// Usage: PGURL=postgresql://postgres@localhost:5433 PDFJS=/path/to/node_modules/pdfjs-dist node n8n/mailbox/test/e2e.js
const fs = require('fs'), path = require('path'), assert = require('assert'), { execFileSync } = require('child_process');
const ROOT = path.resolve(__dirname, '..', '..', '..');
const FIX = (f) => path.join(__dirname, 'fixtures', f);
const PGURL = process.env.PGURL || 'postgresql://postgres@localhost:5433';
const DB = 'tracker_e2e';
const wf = JSON.parse(fs.readFileSync(path.join(ROOT, 'n8n', 'mailbox-test-postgres.workflow.json'), 'utf8'));
const codeOf = (name) => wf.nodes.find((n) => n.name === name).parameters.jsCode;
const cfg = Object.fromEntries(wf.nodes.find((n) => n.name === 'Config').parameters.assignments.assignments.map((a) => [a.name, a.value]));
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;

const psql = (sql, db = DB) => execFileSync('psql', [`${PGURL}/${db}`, '-qAt', '-v', 'ON_ERROR_STOP=1', '-c', sql], { encoding: 'utf8' }).trim();
const psqlFile = (file, db = DB) => execFileSync('psql', [`${PGURL}/${db}`, '-q', '-v', 'ON_ERROR_STOP=1', '-f', file], { encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
const q = (s) => "'" + String(s).replace(/'/g, "''") + "'";
const one = (sql) => JSON.parse(psql(sql) || 'null');
// The dashboard's data query with its parameters: $1 the opened feedback item, $2 the signed-in person, $3 the quality page's days (0 = off).
const dashSql = (query = {}, user = 'tracker') => fs.readFileSync(path.join(ROOT, 'n8n', 'dashboard', 'dashboard-data.sql'), 'utf8').replace(/;\s*$/, '')
  .replace(/\$1::int/g, String(Number(query.fb) || 0)).replace(/\$2::text/g, q(user))
  .replace(/\$3::int/g, String(query.view === 'quality' ? ([7, 30, 90].includes(Number(query.qr)) ? Number(query.qr) : 30) : 0));

async function runCode(name, nodes, input, json) {
  const $ = (n) => { const items = nodes[n]; if (!items) throw new Error(`Referenced node is unexecuted: ${n}`); return { first: () => items[0], all: () => items, item: items[0] }; };
  const out = await new AsyncFunction('$', '$input', '$json', codeOf(name))($, { all: () => input, first: () => input[0] }, json);
  return Array.isArray(out) ? out : [out];
}
let pdfjs;
async function readPdf(items) { // what «Read PDF text» (Extract from File, pdf, joinPages off, keepSource json) returns
  pdfjs = pdfjs || await import(path.join(process.env.PDFJS || '/var/tmp/n8n/node_modules/pdfjs-dist', 'legacy/build/pdf.mjs'));
  const out = [];
  for (const it of items) {
    if (!it.binary || !it.binary.data) { out.push({ json: { error: "This operation expects the node's input data to contain a binary file 'data', but none was found [item 0]" } }); continue; }
    const doc = await pdfjs.getDocument({ data: new Uint8Array(Buffer.from(it.binary.data.data, 'base64')), isEvalSupported: false }).promise;
    const pages = [];
    for (let i = 1; i <= Math.min(doc.numPages, it.json.pageLimit || 1); i++) {
      const c = await (await doc.getPage(i)).getTextContent();
      pages.push(c.items.map((x) => x.str + (x.hasEOL ? '\n' : '')).join(''));
    }
    out.push({ json: { ...it.json, numpages: doc.numPages, text: pages } });
  }
  return out;
}

const person = (name, address) => ({ emailAddress: { name, address } });
const file = (name, contentType, f) => { const b = fs.readFileSync(FIX(f)); return { '@odata.type': '#microsoft.graph.fileAttachment', name, contentType, size: b.length, isInline: false, contentBytes: b.toString('base64') }; };
let seq = 0;
function email({ subject, body, from = person('Legal Operations', 'LegalOperations@ECOUNCIL.AE'), sent = '2026-10-30T06:00:00Z', files = [] }) {
  seq++;
  return { id: `AAMk-e2e-${seq}`, subject, body: { contentType: 'text', content: body }, from, toRecipients: [person('Tracker', 'tracker@ecouncil.ae')], ccRecipients: [],
    sentDateTime: sent, receivedDateTime: sent, webLink: `https://outlook.office.com/owa/?ItemID=e2e${seq}`, _files: files };
}

/** Runs one email through the workflow. `answer(user, req)` plays the model and returns its JSON. */
async function ingest(msg, answer, { fullRead = false, usage, llmError } = {}) {
  const ctx = one('SELECT tracker_agent_context()');
  const loop = { ...msg, _fullRead: fullRead };
  const nodes = { Config: [{ json: cfg }], 'Load lists': [{ json: { ctx } }], 'Loop over emails': [{ json: loop }],
    'Read attachment files': [{ json: { value: msg._files } }], 'Read attached emails': [{ json: { value: [] } }] };
  nodes['Read attachments'] = await runCode('Read attachments', nodes, [], null);
  const pdf = await readPdf(nodes['Read attachments']);
  nodes['Build model request'] = (await runCode('Build model request', nodes, pdf, null)).map((x) => ({ json: x.json }));
  const req = nodes['Build model request'][0].json;
  const ans = answer(req.user, req);
  const llm = llmError ? { error: { message: llmError } }
    : { message: { content: JSON.stringify(ans) }, finish_reason: 'stop', usage: usage || { prompt_tokens: Math.round(req.sentChars / 3), completion_tokens: 900 } };
  const rec = (await runCode('Prepare record', nodes, [{ json: llm }], llm))[0].json;
  const tmp = path.join(require('os').tmpdir(), `e2e-${seq}.json`);
  fs.writeFileSync(tmp, rec.payload);
  const result = JSON.parse(execFileSync('psql', [`${PGURL}/${DB}`, '-qAt', '-v', 'ON_ERROR_STOP=1', '-f', '-'], { encoding: 'utf8', input: `\\set p \`cat ${tmp}\`\nSELECT tracker_ingest_email(:'p'::jsonb, ${rec.threshold});\n` }).trim());
  return { result, req, payload: JSON.parse(rec.payload), rec };
}
/** A model answer: what DeepSeek should say for these emails, with the end code echoed. */
const model = (o) => (user, req) => ({
  intent: 'new_project', confidence: 0.95, matchRef: null, confidentialHint: false, reason: 'طلب جديد',
  ...o, endCode: o.endCode === undefined ? req.endCode : o.endCode,
  project: { title: null, typeCode: null, typeReason: null, entityName: null, channelName: 'البريد الإلكتروني', nature: null, natureReason: null, departmentCode: null, ...(o.project || {}) },
  update: { statusCode: null, receivedAt: null, repliedAt: null, action: null, ...(o.update || {}) },
  messages: o.messages || req.chain.map((c) => ({ n: c.n, role: 'OTHER', date: null })),
});
const roles = (...r) => r.map((role, i) => ({ n: i + 1, role, date: null }));
const project = (ref) => one(`SELECT jsonb_build_object('ref', p.ref, 'title', p.title, 'type', t.code, 'nature', p.nature, 'status', s.code, 'first', p."firstReceivedAt",
  'rounds', (SELECT jsonb_agg(jsonb_build_array(number, "receivedAt", "repliedAt") ORDER BY number) FROM "Round" WHERE "projectId" = p.id),
  'events', (SELECT jsonb_agg(kind || ': ' || text ORDER BY id) FROM "ProjectEvent" WHERE "projectId" = p.id))
  FROM "Project" p JOIN "ProjectType" t ON t.id = p."typeId" JOIN "Status" s ON s.id = p."statusId" WHERE p.ref = ${q(ref)}`);
const emailRow = (id) => one(`SELECT to_jsonb(e) - 'bodyText' - 'attachmentText' FROM "InboundEmail" e WHERE id = ${id}`);

const cases = [];
const test = (name, fn) => cases.push([name, fn]);

test('Committee minutes 24-2026: received 7 Oct, reply 12 Oct, from the chain', async () => {
  const { result, req } = await ingest(email({ subject: 'FW: محضر اجتماع لجنة الشؤون الاقتصادية الجلسة 24-2026', body: fs.readFileSync(FIX('committee-minutes-24-2026.txt'), 'utf8') }),
    model({ messages: roles('REQUEST', 'INTERNAL', 'REPLY', 'INTERNAL'), project: { title: 'محضر اجتماع لجنة الشؤون الاقتصادية الجلسة 24-2026', typeCode: 'MEETINGS', typeReason: '«محضر اجتماع» في الموضوع' },
      update: { receivedAt: '2026-10-30', action: 'أرسلت الشؤون القانونية ملاحظاتها على المحضر' } }));
  assert.match(req.user, /=== Message 1 of 4 \(oldest\) ===\nFrom: Secretariat <secretariat@ecouncil.ae>/);
  assert.strictEqual(result.status, 'APPLIED', JSON.stringify(result));
  const p = project(result.projectRef);
  assert.strictEqual(p.first, '2026-10-07');
  assert.deepStrictEqual(p.rounds, [[1, '2026-10-07', '2026-10-12']]);
});

test('Executive Council administrative decision on the fees guide: the demo mistake (guide, non-legislative) is held', async () => {
  const { result } = await ingest(email({ subject: 'قرار إداري بشأن اعتماد دليل تنظيم إجراءات تطبيق واحتساب وتحصيل الرسوم', body: fs.readFileSync(FIX('two-rounds-arabic.txt'), 'utf8') }),
    model({ messages: roles('REQUEST', 'REPLY', 'REQUEST', 'REPLY', 'INTERNAL'), project: { title: 'قرار إداري بشأن اعتماد دليل تنظيم إجراءات تطبيق واحتساب وتحصيل الرسوم', typeCode: 'GUIDES', nature: null } }));
  assert.strictEqual(result.status, 'PENDING_REVIEW');
  assert.match(result.reason, /النوع المقترح يخالف مؤشرات النص \(قرارات المجلس التنفيذي\)/);
});
test('… and with the right answer it becomes an Executive Council decision, legislative, two rounds from 28 Jul', async () => {
  const { result } = await ingest(email({ subject: 'قرار إداري بشأن اعتماد دليل تنظيم إجراءات تطبيق واحتساب وتحصيل الرسوم', body: fs.readFileSync(FIX('two-rounds-arabic.txt'), 'utf8') }),
    model({ messages: roles('REQUEST', 'REPLY', 'REQUEST', 'REPLY', 'INTERNAL'),
      project: { title: 'اعتماد دليل تنظيم إجراءات تطبيق واحتساب وتحصيل الرسوم', typeCode: 'COUNCIL_DECISIONS', typeReason: '«قرار إداري» و«للعرض على المجلس التنفيذي» في الرسالة', nature: 'LEGISLATIVE', natureReason: '«اعتماد دليل تنظيم إجراءات»' } }));
  assert.strictEqual(result.status, 'APPLIED', JSON.stringify(result));
  const p = project(result.projectRef);
  assert.strictEqual(p.type, 'COUNCIL_DECISIONS'); assert.strictEqual(p.nature, 'LEGISLATIVE'); assert.strictEqual(p.first, '2026-07-28');
  assert.deepStrictEqual(p.rounds, [[1, '2026-07-28', '2026-08-10'], [2, '2026-09-02', '2026-09-20']]);
  // A request for a copy of a law is non-legislative (طلب موافاة بقوانين أو مستندات): a "legislative" answer is held.
  const b = await ingest(email({ subject: 'طلب نسخة من القانون', body: 'يرجى موافاتنا بنسخة من القانون رقم 3 لسنة 2020 وتعديلاته.\n\nFrom: Finance <legal@dof.gov.ae>\nSent: 3/11/2026 09:00\nTo: Legal Operations <LegalOperations@ECOUNCIL.AE>\nSubject: طلب نسخة من القانون\n\nيرجى موافاتنا بنسخة من القانون.' }),
    model({ messages: roles('INTERNAL', 'REQUEST'), project: { title: 'نسخة من القانون رقم 3 لسنة 2020', typeCode: 'LAWS', nature: 'LEGISLATIVE' } }));
  assert.match(b.result.reason, /الطابع المقترح يخالف مؤشرات النص \(غير تشريعي\)/);
});

test('منجز: an entity saying "done" is held; a team note to LegalOperations or a clarification sent out is not منجز; LegalOperations → entity with the final opinion is', async () => {
  const first = await ingest(email({ subject: 'إطار الحوكمة المؤسسية', body: 'يرجى الدراسة.\n\nFrom: Finance <legal@dof.gov.ae>\nSent: 20/10/2026 09:00\nTo: Legal Operations <LegalOperations@ECOUNCIL.AE>\nSubject: إطار الحوكمة المؤسسية\n\nنرفق إطار الحوكمة المؤسسية للمراجعة.' }),
    model({ messages: roles('REQUEST', 'INTERNAL'), project: { title: 'إطار الحوكمة المؤسسية', typeCode: 'POLICIES' } }));
  assert.strictEqual(first.result.status, 'APPLIED', JSON.stringify(first.result));
  const ref = first.result.projectRef;
  const notDone = await ingest(email({ subject: 'RE: إطار الحوكمة المؤسسية', from: person('Finance', 'legal@dof.gov.ae'), sent: '2026-11-01T06:00:00Z', body: 'تم الانتهاء من الموضوع من جهتنا.' }),
    model({ intent: 'update_project', matchRef: ref, messages: roles('COMPLETION'), update: { statusCode: 'FINISHED' } }));
  assert.strictEqual(notDone.result.status, 'PENDING_REVIEW');
  assert.match(notDone.result.reason, /يحتاج تأكيداً/);
  // The old rule no longer completes: a department team telling LegalOperations the task is done.
  const team = await ingest(email({ subject: 'FW: إطار الحوكمة المؤسسية', sent: '2026-11-03T06:00:00Z', body: fs.readFileSync(FIX('completion-notice.txt'), 'utf8') }),
    model({ intent: 'update_project', matchRef: ref, messages: roles('INTERNAL', 'COMPLETION', 'INTERNAL'), update: { statusCode: 'FINISHED' } }));
  assert.strictEqual(team.result.status, 'PENDING_REVIEW');
  assert.match(team.result.reason, /يحتاج تأكيداً/);
  // A clarification sent out to the entity (REPLY) is not منجز.
  const clar = await ingest(email({ subject: 'FW: إطار الحوكمة المؤسسية - استيضاح', sent: '2026-11-04T06:00:00Z', body: fs.readFileSync(FIX('completion-office-to-entity.txt'), 'utf8').replace('نرفق لكم الرأي القانوني النهائي', 'يرجى تزويدنا بالنسخة المعدلة لاستكمال الدراسة') }),
    model({ intent: 'update_project', matchRef: ref, messages: roles('REQUEST', 'REPLY', 'INTERNAL') }));
  assert.strictEqual(clar.result.status, 'APPLIED', JSON.stringify(clar.result));
  assert.notStrictEqual(project(ref).status, 'FINISHED');
  const done = await ingest(email({ subject: 'FW: إطار الحوكمة المؤسسية', sent: '2026-11-06T06:00:00Z', body: fs.readFileSync(FIX('completion-office-to-entity.txt'), 'utf8') }),
    model({ intent: 'update_project', matchRef: ref, messages: roles('REQUEST', 'COMPLETION', 'INTERNAL') }));
  assert.strictEqual(done.result.status, 'APPLIED', JSON.stringify(done.result));
  const p = project(ref);
  assert.strictEqual(p.status, 'FINISHED');
  assert.ok(p.events.some((e) => /صدر بريد من Legal Operations <legaloperations@ecouncil.ae> إلى Finance Legal <legal@dof.gov.ae> بتاريخ 2026-11-05/.test(e)), p.events.join('\n'));
  // Manual change, logged with who and why.
  const id = psql(`SELECT id FROM "Project" WHERE ref = ${q(ref)}`);
  const r = one(`SELECT tracker_set_project_status(${id}, 'IN_PROGRESS', 'tracker', 'أُعيد فتحه لطلب الجهة')`);
  assert.strictEqual(r.changed, true);
  assert.match(project(ref).events.pop(), /تغيّرت الحالة يدوياً من «انتهى» إلى «قيد الإجراء» \(tracker\): أُعيد فتحه لطلب الجهة/);
});

test('Model unreachable: the email is saved as failed and left unread for the next run, which reads it normally', async () => {
  const msg = email({ subject: 'مشروع قرار بشأن تنظيم المواقف', body: 'نرفق مشروع القرار للمراجعة.\n\nFrom: Finance <legal@dof.gov.ae>\nSent: 10/11/2026 09:00\nTo: Legal Operations <LegalOperations@ECOUNCIL.AE>\nSubject: مشروع قرار بشأن تنظيم المواقف\n\nنرفق مشروع القرار.' });
  const down = await ingest(msg, model({}), { llmError: 'connect ECONNREFUSED 10.0.0.5:4000' });
  assert.strictEqual(down.rec.retryLater, true);
  assert.strictEqual(down.result.status, 'FAILED', JSON.stringify(down.result));
  const up = await ingest(msg, model({ messages: roles('REQUEST', 'INTERNAL'), project: { title: 'تنظيم المواقف', typeCode: 'COUNCIL_DECISIONS', nature: 'LEGISLATIVE' } }));
  assert.strictEqual(up.rec.retryLater, false);
  assert.notStrictEqual(up.result.duplicate, true, JSON.stringify(up.result));
  assert.ok(['APPLIED', 'PENDING_REVIEW'].includes(up.result.status), JSON.stringify(up.result));
});

test('Long email (governance framework, 60,000 characters) is sent whole; a missing end code holds it as not fully read', async () => {
  const long = 'إطار الحوكمة المؤسسية وإطار حوكمة الوثائق\n' + Array.from({ length: 600 }, (_, i) => `البند ${i + 1}: تلتزم الجهات بتطبيق متطلبات الحوكمة المؤسسية وحوكمة الوثائق الواردة في هذا الإطار وتحديثها سنوياً.`).join('\n')
    + '\n\nFrom: Finance <legal@dof.gov.ae>\nSent: 15/10/2026 09:00\nTo: Legal Operations <LegalOperations@ECOUNCIL.AE>\nSubject: إطار الحوكمة المؤسسية وإطار حوكمة الوثائق\n\nللمراجعة.';
  assert.ok(long.length > 60000);
  const { result, req, payload } = await ingest(email({ subject: 'إطار الحوكمة المؤسسية وإطار حوكمة الوثائق', body: long }),
    model({ endCode: 'WRONG', messages: roles('REQUEST', 'INTERNAL'), project: { title: 'إطار الحوكمة المؤسسية وإطار حوكمة الوثائق', typeCode: 'POLICIES' } }));
  assert.match(req.user, /البند 600:/, 'the last line of the body reaches the model');
  assert.strictEqual(payload.email.readCheck.emailComplete, false);
  assert.strictEqual(result.status, 'PENDING_REVIEW');
  assert.match(result.reason, /لم تُقرأ الرسالة كاملة: لم يؤكد النموذج أنه قرأ الرسالة حتى نهايتها/);
  // A proxy that cut the prompt is caught too.
  const cut = await ingest(email({ subject: 'إطار الحوكمة المؤسسية وإطار حوكمة الوثائق', body: long }),
    model({ messages: roles('REQUEST', 'INTERNAL'), project: { title: 'إطار', typeCode: 'POLICIES' } }), { usage: { prompt_tokens: 2000, completion_tokens: 500 } });
  assert.match(cut.result.reason, /وصل إلى النموذج جزء من النص فقط/);
});

test('Not read in full: too long goes to review at once and is read again in full when marked unread after raising the limit; a passing problem is retried readAgainTries times', async () => {
  const long = 'مشروع لائحة تنظيم الأسواق\n' + Array.from({ length: 600 }, (_, i) => `المادة ${i + 1}: تلتزم الجهات المختصة بتطبيق أحكام هذه اللائحة.`).join('\n')
    + '\n\nFrom: Finance <legal@dof.gov.ae>\nSent: 16/10/2026 09:00\nTo: Legal Operations <LegalOperations@ECOUNCIL.AE>\nSubject: مشروع لائحة تنظيم الأسواق\n\nللمراجعة.';
  const msg = email({ subject: 'مشروع لائحة تنظيم الأسواق', body: long });
  const answer = model({ messages: roles('REQUEST', 'INTERNAL'), project: { title: 'لائحة تنظيم الأسواق', typeCode: 'COUNCIL_DECISIONS', nature: 'LEGISLATIVE' } });
  const was = cfg.maxInputChars;
  try { cfg.maxInputChars = 20000; assert.ok(long.length > 20000);
    const cut = await ingest(msg, answer);
    assert.strictEqual(cut.payload.email.readCheck.emailComplete, false);
    assert.strictEqual(cut.result.status, 'PENDING_REVIEW');
    assert.match(cut.result.reason, /أطول من الحد المسموح به/);
    assert.strictEqual(cut.result.readAgain, false, 'too long: not retried, goes to review');
  } finally { cfg.maxInputChars = was; }
  const again = await ingest(msg, answer);
  assert.notStrictEqual(again.result.duplicate, true, JSON.stringify(again.result));
  assert.strictEqual(again.result.reread, true, JSON.stringify(again.result));
  assert.strictEqual(again.result.status, 'APPLIED', JSON.stringify(again.result));
  assert.strictEqual(again.result.readAgain, false, 'read in full: marked as read');
  assert.strictEqual(psql(`SELECT count(*) FROM "InboundEmail" WHERE "messageId" = ${q(msg.id)}`), '1');
  assert.strictEqual(psql(`SELECT "readCheck"->>'emailComplete' FROM "InboundEmail" WHERE "messageId" = ${q(msg.id)}`), 'true');
  // The same email under a new Outlook id (moved back into the folder) replaces a held, not fully read copy.
  try { cfg.maxInputChars = 20000; await ingest({ ...msg, id: msg.id + '-old' }, answer); } finally { cfg.maxInputChars = was; }
  await ingest({ ...msg, id: msg.id + '-new' }, answer);
  assert.strictEqual(psql(`SELECT status FROM "InboundEmail" WHERE "messageId" = ${q(msg.id + '-old')}`), 'DISMISSED');
  // Read in full now: a third run of the same email is a duplicate again.
  assert.strictEqual((await ingest(msg, answer)).result.duplicate, true);
  // A reason that can pass (model skipped the end code) is retried up to readAgainTries reads, then stays held.
  const flaky = email({ subject: 'مشروع لائحة الأسواق المؤقتة', body: 'نرفق مشروع اللائحة للمراجعة.\n\nFrom: Finance <legal@dof.gov.ae>\nSent: 17/10/2026 09:00\nTo: Legal Operations <LegalOperations@ECOUNCIL.AE>\nSubject: مشروع لائحة الأسواق المؤقتة\n\nللمراجعة.' });
  const noEnd = model({ endCode: 'WRONG', messages: roles('REQUEST', 'INTERNAL'), project: { title: 'لائحة الأسواق المؤقتة', typeCode: 'COUNCIL_DECISIONS' } });
  const tries = []; for (let k = 0; k < 3; k++) tries.push((await ingest(flaky, noEnd)).result.readAgain);
  assert.deepStrictEqual(tries, [true, true, false]);
  const tries1 = cfg.readAgainTries; cfg.readAgainTries = '1';
  try { assert.strictEqual((await ingest(email({ subject: 'طلب آخر', body: 'يرجى الدراسة.' }), noEnd)).result.readAgain, false, 'readAgainTries 1 = no retry'); }
  finally { cfg.readAgainTries = tries1; }
});

test('A file whose name arrived as «????» is named after its own title, in the mailbox and in the upgrade', async () => {
  const msg = email({ subject: 'مشروع قرار مع مرفق', body: 'نرفق المشروع.', files: [file('????? ???? ?????????.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'sample.docx')] });
  const { result, req } = await ingest(msg, model({ messages: roles('REQUEST'), project: { title: 'مشروع قرار مع مرفق', typeCode: 'COUNCIL_DECISIONS', nature: 'LEGISLATIVE' } }));
  const f = req.files[0];
  assert.match(f.title, /مشروع قرار المجلس التنفيذي رقم/, f.title);
  const saved = one(`SELECT attachments FROM "InboundEmail" WHERE id = ${result.id}`);
  assert.strictEqual(saved[0].title, f.title);
  // The upgrade gives the same title to files saved before (from the saved attachment text).
  psql(`UPDATE "InboundEmail" SET attachments = jsonb_build_array((attachments->0) - 'title'::text) WHERE id = ${result.id}`);
  psqlFile(path.join(ROOT, 'db', 'upgrades', '2026-11-26-department-targets.sql'));
  assert.strictEqual(one(`SELECT attachments FROM "InboundEmail" WHERE id = ${result.id}`)[0].title, f.title);
});

test('Attachments: Word letterhead read; a 5-page PDF reads 2 pages and waits for the user; a scanned PDF is flagged; full read on request', async () => {
  const msg = email({ subject: 'مشروع قرار بشأن إطار حوكمة الوثائق', body: 'نرفق مشروع القرار والمرفقات.\n\nFrom: Finance <legal@dof.gov.ae>\nSent: 10/11/2026 09:00\nTo: Legal Operations <LegalOperations@ECOUNCIL.AE>\nSubject: مشروع قرار بشأن إطار حوكمة الوثائق\n\nللمراجعة.',
    files: [file('draft.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'sample.docx'), file('framework.pdf', 'application/pdf', 'governance-5-pages.pdf'),
            file('scan.pdf', 'application/pdf', 'scanned-3-pages.pdf'), { '@odata.type': '#microsoft.graph.fileAttachment', name: 'logo.png', contentType: 'image/png', size: 300, isInline: true }] });
  const answer = model({ messages: roles('REQUEST', 'INTERNAL'), project: { title: 'إطار حوكمة الوثائق', typeCode: 'COUNCIL_DECISIONS', typeReason: 'ترويسة الأمانة العامة للمجلس التنفيذي' } });
  const { result, req, payload } = await ingest(msg, answer);
  assert.match(req.user, /=== Attachment: draft.docx ===\nالأمانة العامة للمجلس التنفيذي/);
  assert.match(req.user, /=== Attachment: framework.pdf \(pages read 2 of 5\) ===/);
  assert.ok(!/Page 3 -/.test(req.user), 'page 3 not read yet');
  assert.ok(req.signals.type.some((t) => t.value === 'COUNCIL_DECISIONS' && t.evidence.some((e) => /ترويسة/.test(e))), JSON.stringify(req.signals.type));
  const reads = Object.fromEntries(payload.email.attachments.map((a) => [a.name, a.read]));
  assert.deepStrictEqual(reads, { 'draft.docx': 'FULL', 'framework.pdf': 'PARTIAL', 'scan.pdf': 'SCANNED' });
  assert.strictEqual(payload.email.readCheck.emailComplete, true, 'attachments do not make the email "not fully read"');
  assert.strictEqual(result.status, 'APPLIED', JSON.stringify(result));
  const row = emailRow(result.id);
  assert.strictEqual(row.pdfReview, 'PENDING');
  // The user asks for the full file on the dashboard; the next mailbox run reads it.
  assert.strictEqual(one(`SELECT tracker_pdf_decision(${result.id}, 'read', 'tracker')`).pdfReview, 'REQUESTED');
  assert.strictEqual(psql('SELECT "messageId" FROM tracker_full_read_requests()'), msg.id);
  const again = await ingest(msg, model({ messages: roles('REQUEST', 'INTERNAL'), project: { title: 'إطار حوكمة الوثائق (الإطار الكامل)', typeCode: 'COUNCIL_DECISIONS' } }), { fullRead: true });
  assert.match(again.req.user, /pages read 5 of 5/);
  assert.match(again.req.user, /Page 5 - Corporate Governance/);
  assert.strictEqual(again.result.status, 'APPLIED', JSON.stringify(again.result));
  const after = emailRow(result.id);
  assert.strictEqual(after.pdfReview, 'DONE');
  assert.strictEqual(after.attachments.find((a) => a.name === 'framework.pdf').read, 'FULL');
  const p = project(result.projectRef);
  assert.strictEqual(p.title, 'إطار حوكمة الوثائق (الإطار الكامل)');
  assert.ok(p.events.some((e) => /قُرئ المرفق كاملاً/.test(e)) && p.events.some((e) => /^FIELD_EDITED: بعد قراءة المرفق كاملاً: العنوان/.test(e)), p.events.join('\n'));
  assert.strictEqual(p.rounds.length, 1, 'no duplicate round');
  // Dismiss path: «الاكتفاء بالصفحات الأولى» and undo.
  const m2 = email({ subject: 'مشروع قرار آخر', body: 'نرفق.\n\nFrom: Finance <legal@dof.gov.ae>\nSent: 11/11/2026 09:00\nTo: Legal Operations <LegalOperations@ECOUNCIL.AE>\nSubject: مشروع قرار آخر\n\nللمراجعة.', files: [file('framework.pdf', 'application/pdf', 'governance-5-pages.pdf')] });
  const r2 = await ingest(m2, model({ messages: roles('REQUEST', 'INTERNAL'), project: { title: 'مشروع قرار آخر', typeCode: 'COUNCIL_DECISIONS' } }));
  assert.strictEqual(one(`SELECT tracker_pdf_decision(${r2.result.id}, 'dismiss', 'tracker')`).pdfReview, 'DISMISSED');
  assert.strictEqual(one(`SELECT tracker_pdf_decision(${r2.result.id}, 'reopen', 'tracker')`).pdfReview, 'PENDING');
});

test('No received date anywhere: a new project is held instead of using the email date', async () => {
  const { result } = await ingest(email({ subject: 'استفسار', body: 'هل يمكن تزويدنا بالرأي القانوني؟' }),
    model({ messages: roles('INTERNAL'), project: { title: 'استفسار', typeCode: 'OTHER' } }));
  assert.strictEqual(result.status, 'PENDING_REVIEW');
  assert.match(result.reason, /لم يُعثر على تاريخ الورود/);
});

test('Who works on what, and the target by department and request kind', async () => {
  const unit = one(`SELECT id FROM "OrgUnit" WHERE code = 'DEPT_LOCAL_LEGISLATION'`);
  psql(`INSERT INTO "TeamMember" ("nameAr", email, "orgUnitId") VALUES ('سارة محمد الكعبي', NULL, ${unit}), ('مريم علي', 'mariam@ecouncil.ae', ${unit})`);
  const body = 'يرجى من الأستاذة سارة الكعبي دراسة المشروع وإعداد الرد، مع مراجعة الصياغة من خالد المنصوري.\n\nFrom: Health <legal@doh.gov.ae>\nSent: 2/11/2026 09:00\nTo: Legal Operations <LegalOperations@ECOUNCIL.AE>\nSubject: مشروع قانون الصحة العامة\n\nنرفق مشروع القانون لدراسته.';
  const answer = (people) => model({ messages: roles('INTERNAL', 'REQUEST'), project: { title: 'مشروع قانون الصحة العامة', typeCode: 'LAWS', nature: 'LEGISLATIVE', natureReason: '«نرفق مشروع القانون لدراسته»', departmentCode: 'DEPT_LOCAL_LEGISLATION' }, assignees: people });
  const { result } = await ingest(email({ subject: 'مشروع قانون الصحة العامة', body }), answer([
    { name: 'الأستاذة سارة الكعبي', email: null, task: 'دراسة المشروع وإعداد الرد', lead: true, evidence: 'الرسالة 2: يرجى من الأستاذة سارة الكعبي دراسة المشروع' },
    { name: 'خالد المنصوري', email: null, task: 'مراجعة الصياغة', lead: false, evidence: 'الرسالة 2' },
    { name: 'Legal Operations', email: 'LegalOperations@ECOUNCIL.AE', task: 'استلام الطلب', lead: false, evidence: 'الرسالة 2' },
  ]));
  // A shared mailbox is never a team member.
  assert.match(one(`SELECT tracker_save_team_member(NULL, 'العمليات القانونية', 'legaloperations@ecouncil.ae', NULL)`).error, /بريد مشترك/);
  assert.strictEqual(result.status, 'APPLIED', JSON.stringify(result));
  const team = () => one(`SELECT jsonb_agg(jsonb_build_object('name', t."nameAr", 'lead', m."isLead", 'task', m.task) ORDER BY t."nameAr") FROM "ProjectMember" m JOIN "TeamMember" t ON t.id = m."teamMemberId" JOIN "Project" p ON p.id = m."projectId" WHERE p.ref = ${q(result.projectRef)}`);
  assert.deepStrictEqual(team(), [{ name: 'سارة محمد الكعبي', lead: true, task: 'دراسة المشروع وإعداد الرد' }]);
  const workers = one(`SELECT workers FROM "Project" WHERE ref = ${q(result.projectRef)}`);
  assert.deepStrictEqual(workers.map((w) => [w.name, w.task, w.memberId != null]), [['الأستاذة سارة الكعبي', 'دراسة المشروع وإعداد الرد', true], ['خالد المنصوري', 'مراجعة الصياغة', false]]);
  // خالد added to «فريق العمل» later: saving him puts him on the project, with his task, and links his name.
  const pid = psql(`SELECT id FROM "Project" WHERE ref = ${q(result.projectRef)}`);
  const saved = one(`SELECT tracker_save_team_member(NULL, 'خالد سعيد المنصوري', 'khaled@ecouncil.ae', 'DEPT_LOCAL_LEGISLATION')`);
  assert.ok(saved.ok && saved.projectsAdded >= 1, JSON.stringify(saved));
  assert.deepStrictEqual(team().map((m) => [m.name, m.task]), [['خالد سعيد المنصوري', 'مراجعة الصياغة'], ['سارة محمد الكعبي', 'دراسة المشروع وإعداد الرد']]);
  const linked = one(`SELECT workers FROM "Project" WHERE ref = ${q(result.projectRef)}`);
  assert.strictEqual(linked.length, 2, JSON.stringify(linked));
  assert.ok(linked.every((w) => w.memberId != null), JSON.stringify(linked));
  // Someone taken off by hand is not put back by a later run.
  const sara = psql(`SELECT id FROM "TeamMember" WHERE "nameAr" = 'سارة محمد الكعبي'`);
  one(`SELECT tracker_set_project_team(${pid}, ARRAY[${sara}], ${sara}, 'tracker')`);
  one('SELECT tracker_reassign_projects()');
  assert.deepStrictEqual(team().map((m) => m.name), ['سارة محمد الكعبي']);
  one(`SELECT tracker_set_project_team(${pid}, ARRAY[${sara}, (SELECT id FROM "TeamMember" WHERE "nameAr" = 'خالد سعيد المنصوري')], ${sara}, 'tracker')`);
  // The dashboard: 20 working days for a legislation study in local legislation; other departments have none yet.
  const dash = () => one(dashSql());
  let p = dash().projects.find((x) => x.ref === result.projectRef);
  assert.deepStrictEqual([p.targetDays, p.targetNote, p.rounds[0].target], [20, null, 20]);
  assert.strictEqual(p.team[0].task, 'دراسة المشروع وإعداد الرد');
  psql(`UPDATE "Project" SET nature = 'NON_LEGISLATIVE' WHERE ref = ${q(result.projectRef)}`);
  assert.strictEqual(dash().projects.find((x) => x.ref === result.projectRef).targetDays, 5);
  psql(`UPDATE "Project" SET "orgUnitId" = (SELECT id FROM "OrgUnit" WHERE code = 'DEPT_DECISIONS') WHERE ref = ${q(result.projectRef)}`);
  p = dash().projects.find((x) => x.ref === result.projectRef);
  assert.deepStrictEqual([p.targetDays, p.targetNote, p.rounds[0].target], [null, 'NO_KPI', null]);
  assert.ok(dash().lists.slaRules.length === 2);
});

test('Project page «تعديل البيانات»: wrong type, request kind, entity, department and date corrected by hand, each change logged', async () => {
  const body = 'نرفق مشروع اللائحة لإبداء الرأي.\n\nFrom: Health <legal@doh.gov.ae>\nSent: 4/11/2026 09:00\nTo: Legal Operations <LegalOperations@ECOUNCIL.AE>\nSubject: لائحة المنشآت الصحية\n\nنرفق مشروع اللائحة.';
  const { result } = await ingest(email({ subject: 'لائحة المنشآت الصحية', body }),
    model({ messages: roles('INTERNAL', 'REQUEST'), project: { title: 'لائحه المنشات', typeCode: 'LAWS', nature: 'LEGISLATIVE', departmentCode: 'DEPT_LOCAL_LEGISLATION' } }));
  assert.strictEqual(result.status, 'APPLIED', JSON.stringify(result));
  const id = one(`SELECT id FROM "Project" WHERE ref = ${q(result.projectRef)}`);
  const entity = psql(`SELECT "nameAr" FROM "Entity" WHERE active ORDER BY id LIMIT 1`);
  // The dashboard's own query, with the form's fields (the Postgres node passes them as $1..$6).
  const save = (decision, x) => { const sql = fs.readFileSync(path.join(ROOT, 'n8n', 'dashboard', 'save-review.sql'), 'utf8').replace(/;\s*$/, '');
    return JSON.parse(psql(`PREPARE s(int, text, jsonb, boolean, text, text) AS ${sql}; EXECUTE s(${id}, ${q(decision)}, ${q(JSON.stringify(x))}, false, 'tracker', '')`).split('\n').pop()); };
  const form = { title: 'لائحة المنشآت الصحية', typeCode: 'LAWS', nature: 'LEGISLATIVE', entityName: '', sectorId: '', departmentCode: 'DEPT_LOCAL_LEGISLATION', firstReceivedAt: project(result.projectRef).first };
  // Nothing changed: nothing logged. A wrong field changes nothing at all.
  const before = project(result.projectRef).events.length;
  assert.deepStrictEqual(save('details', { ...form, title: 'لائحه المنشات' }), { ok: true, changed: false, details: true, form: 'details' });
  assert.match(save('details', { ...form, entityName: 'جهة غير موجودة' }).error, /الجهة غير موجودة في القائمة/);
  assert.match(save('details', { ...form, firstReceivedAt: '2099-01-01' }).error, /في المستقبل/);
  assert.strictEqual(project(result.projectRef).title, 'لائحه المنشات');
  assert.strictEqual(project(result.projectRef).events.length, before);
  // The correction: type, kind, entity, department and the first date; the reference stays.
  const r = save('details', { ...form, typeCode: 'REGULATIONS', nature: 'NON_LEGISLATIVE', entityName: entity, departmentCode: 'DEPT_DECISIONS', firstReceivedAt: '2026-10-29', note: 'حسب كتاب الجهة' });
  assert.deepStrictEqual([r.ok, r.changed, r.count], [true, true, 6], JSON.stringify(r));
  const p = project(result.projectRef);
  assert.deepStrictEqual([p.ref, p.title, p.type, p.nature, p.first, p.rounds[0][1]], [result.projectRef, 'لائحة المنشآت الصحية', 'REGULATIONS', 'NON_LEGISLATIVE', '2026-10-29', '2026-10-29']);
  const ev = p.events.slice(before);
  assert.match(ev[0], /^FIELD_EDITED: عُدّلت البيانات يدوياً \(tracker\): الموضوع: «لائحه المنشات» ← «لائحة المنشآت الصحية» · النوع: «.+» ← «.+» · نوع الطلب: تشريعي ← غير تشريعي · الجهة: «—» ← «.+» · تاريخ الورود أول مرة: 2026-10-30 ← 2026-10-29 · السبب: حسب كتاب الجهة$/);
  assert.match(ev[1], /^TRANSFERRED: أُحيل المشروع من «إدارة التشريعات المحلية» إلى «.+» \(tracker\)$/);
  // The dashboard shows the new values (and the department's target, which this department does not have yet).
  const dp = one(dashSql()).projects.find((x) => x.ref === result.projectRef);
  assert.deepStrictEqual([dp.typeCode, dp.officeCode, dp.entity, dp.targetNote], ['REGULATIONS', 'DEPT_DECISIONS', entity, 'NO_KPI']);
  // A first date after the first reply is refused.
  psql(`UPDATE "Round" SET "repliedAt" = '2026-11-05' WHERE "projectId" = ${id} AND number = 1`);
  assert.match(save('details', { ...form, firstReceivedAt: '2026-11-12' }).error, /بعد تاريخ الرد على الجولة الأولى/);
});

test('Subjects that arrive as «????»: the dashboard shows the readable subject from the chain, and a new project gets a readable title', async () => {
  const body = 'للاطلاع.\n\nFrom: Finance <legal@dof.gov.ae>\nSent: 5/11/2026 09:00\nTo: Legal Operations <LegalOperations@ECOUNCIL.AE>\nSubject: مشروع قرار بشأن الرسوم الجمركية\n\nنرفق مشروع القرار لدراسته.';
  const { result } = await ingest(email({ subject: 'FW: ????? ??? ???? ?????? ????????', body }),
    model({ messages: roles('INTERNAL', 'REQUEST'), project: { title: '????? ??? ???? ??????', typeCode: 'LAWS', nature: 'LEGISLATIVE' } }));
  assert.strictEqual(result.status, 'APPLIED', JSON.stringify(result));
  assert.strictEqual(project(result.projectRef).title, 'مشروع قرار بشأن الرسوم الجمركية');
  const dash = one(dashSql());
  assert.strictEqual(dash.emails.find((e) => e.ref === result.projectRef).subject, 'مشروع قرار بشأن الرسوم الجمركية');
  assert.strictEqual(one(`SELECT to_jsonb(tracker_unreadable('FW: مشروع قرار؟ (60)?'))`), false);
  // Projects saved earlier with a «????» title are renamed by the upgrade, and the change is logged.
  psql(`UPDATE "Project" SET title = '????? ??? ????' WHERE ref = ${q(result.projectRef)}`);
  const up = fs.readFileSync(path.join(ROOT, 'db', 'upgrades', '2026-11-26-department-targets.sql'), 'utf8');
  const fix = path.join(require('os').tmpdir(), 'e2e-title-fix.sql');
  fs.writeFileSync(fix, up.slice(up.indexOf('-- 1 Dec 2026: projects whose title')));
  psqlFile(fix);
  const p = project(result.projectRef);
  assert.strictEqual(p.title, 'مشروع قرار بشأن الرسوم الجمركية');
  assert.match(p.events[p.events.length - 1], /^FIELD_EDITED: أُصلح عنوان المشروع/);
});

test('«صناديق البريد المشتركة» on «فريق العمل»: add, refuse wrong input, edit, switch off and on, shown on the page', async () => {
  const dwf = JSON.parse(fs.readFileSync(path.join(ROOT, 'n8n', 'dashboard.workflow.json'), 'utf8'));
  const dcode = (n) => dwf.nodes.find((x) => x.name === n).parameters.jsCode;
  const run = async (n, nodes) => { const $ = (k) => ({ first: () => nodes[k][0], all: () => nodes[k] }); return (await new AsyncFunction('$', '$input', '$json', dcode(n))($, { all: () => [], first: () => null }, {})); };
  const sql = fs.readFileSync(path.join(ROOT, 'n8n', 'dashboard', 'save-review.sql'), 'utf8').replace(/;\s*$/, '');
  const post = async (body) => {
    const nodes = { 'Login settings': [{ json: { body, query: { view: 'team' } } }], 'Check login': [{ json: { user: 'tracker', csrf: 'x' } }] };
    const r = (await run('Prepare review', nodes))[0].json;
    return JSON.parse(psql(`PREPARE m(int, text, jsonb, boolean, text, text) AS ${sql}; EXECUTE m(${r.id}, ${q(r.decision)}, ${q(r.extraction)}, false, 'tracker', '')`).split('\n').pop());
  };
  const form = { team_action: 'mailbox', csrf: 'x', address: 'Federal.Legislations@ECOUNCIL.AE', role: 'DEPARTMENT_TEAM', unit: 'DEPT_FEDERAL_LEGISLATION', names: 'Federal Legislations، إدارة التشريعات الاتحادية' };
  const added = await post(form);
  assert.ok(added.ok, JSON.stringify(added));
  assert.match((await post({ ...form, unit: '' })).error, /اختر الإدارة/);
  assert.match((await post(form)).error, /مسجّل مسبقاً/);
  assert.match((await post({ ...form, address: 'mariam@ecouncil.ae' })).error, /مسجّل لعضو في الفريق/);
  assert.match((await post({ ...form, address: 'not-an-address' })).error, /عنوان بريد صالح/);
  const row = () => one(`SELECT to_jsonb(m) FROM "MailboxRole" m WHERE id = ${added.id}`);
  assert.deepStrictEqual([row().address, row().role, row().orgUnitCode, row().names], ['federal.legislations@ecouncil.ae', 'DEPARTMENT_TEAM', 'DEPT_FEDERAL_LEGISLATION', ['Federal Legislations', 'إدارة التشريعات الاتحادية']]);
  // The DG office has no department.
  assert.ok((await post({ ...form, mailbox_id: String(added.id), role: 'DG_OFFICE', address: 'dg.office@ecouncil.ae' })).ok);
  assert.deepStrictEqual([row().role, row().orgUnitCode], ['DG_OFFICE', null]);
  assert.deepStrictEqual(await post({ team_action: 'mailbox', csrf: 'x', mailbox_id: String(added.id), switch: 'off' }), { ok: true, id: added.id, active: false, form: 'mailbox' });
  assert.strictEqual(row().active, false);
  // The page lists it as switched off, with «تفعيل».
  const data = one(dashSql());
  assert.ok(data.lists.mailboxes.some((m) => m.address === 'dg.office@ecouncil.ae' && !m.active));
  assert.strictEqual(data.lists.mailboxes.find((m) => m.role === 'OPERATIONS').address, 'legaloperations@ecouncil.ae');
  assert.ok((await post({ team_action: 'mailbox', csrf: 'x', mailbox_id: String(added.id), switch: 'on' })).ok);
  assert.strictEqual(row().active, true);
});

test('«إرسال ملاحظة» from any page and «ملاحظات الاختبار»: saved with the page and screenshot, wrong input refused, status and reply', async () => {
  const dwf = JSON.parse(fs.readFileSync(path.join(ROOT, 'n8n', 'dashboard.workflow.json'), 'utf8'));
  const dcode = (n) => dwf.nodes.find((x) => x.name === n).parameters.jsCode;
  const run = async (n, nodes) => { const $ = (k) => { if (!nodes[k]) throw new Error('Referenced node is unexecuted: ' + k); return { first: () => nodes[k][0], all: () => nodes[k] }; }; return (await new AsyncFunction('$', '$input', '$json', dcode(n))($, { all: () => [], first: () => null }, {})); };
  const sql = fs.readFileSync(path.join(ROOT, 'n8n', 'dashboard', 'save-review.sql'), 'utf8').replace(/;\s*$/, '');
  const login = (body, query) => ({ 'Login settings': [{ json: { body, query } }], 'Check login': [{ json: { user: 'سارة', csrf: 'x', ok: true } }] });
  const post = async (body, query = { view: 'projects' }, extra = {}) => {
    const r = (await run('Prepare review', { ...login(body, query), ...extra }))[0].json;
    assert.strictEqual(r.decision, 'feedback');
    return JSON.parse(psql(`PREPARE f(int, text, jsonb, boolean, text, text) AS ${sql}; EXECUTE f(${r.id}, ${q(r.decision)}, ${q(r.extraction)}, false, ${q(r.reviewer)}, '')`).split('\n').pop());
  };
  const page = async (query, body = {}, result) => {
    const data = one(dashSql(query));
    const nodes = { ...login(body, query), 'Read tracker data': [{ json: { data } }] };
    if (result) nodes['Save review'] = [{ json: { result } }];
    return (await run('Build page', nodes))[0].json.html;
  };
  // The send panel opens over the page the tester is on and records it with its filters.
  const panel = await page({ view: 'projects', q: 'الجمارك', h: 'OPEN', fbsend: '1' });
  assert.match(panel, /id="fbform"/);
  assert.match(panel, /name="page" value="قائمة المشاريع · تصفية: بحث: الجمارك، الحالة: المفتوحة"/);
  assert.match(panel, /name="url" value="\?view=projects&amp;q=/);
  assert.match(panel, /<a class="fbbtn" href="\?view=projects&amp;q=[^"]*&amp;fbsend=1"/);
  const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==';
  const form = { feedback_action: 'new', csrf: 'x', kind: 'PROBLEM', priority: 'HIGH', page: 'صفحة المشروع · ق-2026-0001', url: '?view=project&ref=ق-2026-0001', projectRef: 'ق-2026-0001',
    checkNo: '22', comment: 'فريق العمل يظهر «لم يُسند بعد» رغم ذكر اسمي', shot: 'data:image/png;base64,' + PNG };
  const sent = await post(form, { view: 'project', ref: 'ق-2026-0001' });
  assert.deepStrictEqual([sent.ok, sent.screenshot, sent.action], [true, true, 'new']);
  const row = () => one(`SELECT to_jsonb(f) - 'screenshot' || jsonb_build_object('bytes', length(screenshot)) FROM "Feedback" f WHERE id = ${sent.id}`);
  assert.deepStrictEqual([row().author, row().kind, row().priority, row().status, row().checkNo, row().projectRef, row().screenshotType, row().bytes], ['سارة', 'PROBLEM', 'HIGH', 'NEW', 22, 'ق-2026-0001', 'image/png', 70]);
  // Wrong input: no comment, no type, a file that is not an image. The panel stays open with what was typed.
  const noText = await post({ ...form, comment: ' ' });
  assert.match(noText.error, /اكتب الملاحظة/);
  assert.match((await post({ ...form, kind: '' })).error, /اختر نوع الملاحظة/);
  assert.match((await post({ ...form, shot: 'data:text/html;base64,PGI+' })).ok ? 'ok' : 'x', /ok/); // not an image data URL: sent without it
  const reopened = await page({ view: 'project', ref: 'ق-2026-0001' }, { ...form, comment: ' ' }, noText);
  assert.match(reopened, /لم تُرسل: اكتب الملاحظة/);
  assert.match(reopened, /name="page" value="صفحة المشروع · ق-2026-0001"/);
  // A file sent without the page's script (multipart, no data URL) is taken from the webhook's binary.
  const viaFile = await post({ ...form, shot: '' }, { view: 'projects' }, { 'Open dashboard': [{ json: {}, binary: { shot_file: { mimeType: 'image/png', data: PNG.repeat(2) } } }] });
  assert.strictEqual(viaFile.screenshot, true);
  // Success: a message on the page it was sent from.
  assert.match(await page({ view: 'projects' }, form, sent), new RegExp(`أُرسلت ملاحظتك \\(#${sent.id}\\)`));
  // «ملاحظات الاختبار»: listed, counted in the menu, opened in the side panel with its screenshot.
  const list = await page({ view: 'feedback' });
  assert.match(list, /فريق العمل يظهر «لم يُسند بعد»/);
  assert.match(list, /download="الملاحظات-/);
  assert.match(list, /كيف تتغير حالة الملاحظة؟/);
  assert.match(list, /value="IN_PROGRESS" aria-label="بدء المعالجة: الملاحظة #/);
  const detail = await page({ view: 'feedback', fb: String(sent.id) });
  assert.match(detail, /<img class="fbshot" src="data:image\/png;base64,iVBOR/);
  assert.match(detail, /22 · صفحة «من يعمل على ماذا»/);
  // Status and reply; a wrong status is refused.
  assert.match((await post({ feedback_action: 'update', csrf: 'x', feedback_id: String(sent.id), status: 'MAYBE' }, { view: 'feedback' })).error, /اختر حالة/);
  const upd = await post({ feedback_action: 'update', csrf: 'x', feedback_id: String(sent.id), status: 'DONE', reply: 'أُصلح في تحديث اليوم' }, { view: 'feedback' });
  assert.deepStrictEqual([upd.ok, upd.changed], [true, true]);
  assert.deepStrictEqual([row().status, row().reply, row().updatedBy], ['DONE', 'أُصلح في تحديث اليوم', 'سارة']);
  assert.strictEqual((await post({ feedback_action: 'update', csrf: 'x', feedback_id: String(sent.id), status: 'DONE', reply: 'أُصلح في تحديث اليوم' }, { view: 'feedback' })).changed, false);
  // The list's one-click step keeps the reply.
  assert.ok((await post({ feedback_action: 'update', csrf: 'x', feedback_id: String(sent.id), status: 'IN_PROGRESS' }, { view: 'feedback' })).ok);
  assert.deepStrictEqual([row().status, row().reply], ['IN_PROGRESS', 'أُصلح في تحديث اليوم']);
  assert.ok((await post({ feedback_action: 'update', csrf: 'x', feedback_id: String(sent.id), status: 'DONE' }, { view: 'feedback' })).ok);
  // ITSD: a problem is emailed with its screenshot and a link; a suggestion is not; no address → nothing sent, and a request by hand is recorded as failed.
  const itsdRun = async (result, settings) => (await run('Prepare ITSD email', { 'Login settings': [{ json: { headers: { host: 'n8n.example.org' }, ...settings } }], 'Save review': [{ json: { result } }] }))[0].json;
  const rec = (id, ok, to, err) => one(`SELECT tracker_feedback_itsd(${id}, ${ok}, ${q(to)}, ${q(err)})`);
  const problem = await post(form);
  const out = await itsdRun(problem, { itsdEmail: 'itsd@ecouncil.ae; bad-address' });
  assert.strictEqual(out.send, true);
  assert.deepStrictEqual(out.mail.message.toRecipients, [{ emailAddress: { address: 'itsd@ecouncil.ae' } }]);
  assert.match(out.mail.message.subject, new RegExp(`^\\[ملاحظة #${problem.id}\\] مشكلة · عالي`));
  assert.match(out.mail.message.body.content, new RegExp(`https://n8n.example.org/webhook/legal-tracker-dashboard\\?view=feedback&amp;f=all&amp;fb=${problem.id}`));
  assert.deepStrictEqual([out.mail.message.attachments[0].contentType, out.mail.message.attachments[0].contentBytes], ['image/png', PNG]);
  assert.strictEqual((await itsdRun(await post({ ...form, kind: 'SUGGESTION' }), { itsdEmail: 'itsd@ecouncil.ae' })).send, false);
  assert.deepStrictEqual(await itsdRun(problem, { itsdEmail: '' }), { send: false, id: 0, reason: 'لم يُضبط عنوان بريد ITSD (itsdEmail في «Login settings»)' });
  const again = await post({ feedback_action: 'update', itsd: '1', csrf: 'x', feedback_id: String(problem.id), status: 'NEW' }, { view: 'feedback' });
  assert.deepStrictEqual([again.action, again.mail.id], ['itsd', problem.id]);
  assert.strictEqual((await itsdRun(again, {})).id, problem.id);
  rec(problem.id, false, '', 'Forbidden: Mail.Send');
  assert.match(await page({ view: 'feedback', f: 'all', fb: String(problem.id) }, {}, undefined), /لم تُرسل إلى ITSD[\s\S]*Forbidden: Mail.Send[\s\S]*إعادة الإرسال/);
  rec(problem.id, true, 'itsd@ecouncil.ae', '');
  assert.match(await page({ view: 'feedback', f: 'all' }), /أُرسلت إلى ITSD/);
  const done = await page({ view: 'feedback', f: 'DONE' });
  assert.match(done, /رد الفريق:<\/b> أُصلح في تحديث اليوم/);
});

test('Dashboard chat: saved conversations, automatic title, rename, 30-day retention', async () => {
  // «Chat record» turns the assistant's answer into a saved turn, taking the title line off the answer.
  const code = fs.readFileSync(path.join(ROOT, 'n8n', 'dashboard', 'chat-record.js'), 'utf8');
  const record = (nodes) => JSON.parse(new Function('$', code)((n) => ({ first: () => { if (!nodes[n]) throw new Error('no ' + n); return { json: nodes[n] }; } }))[0].json.payload);
  const base = { 'Check login': { chatAction: '', user: 'Tracker' }, 'Login settings': { username: 'tracker', body: {}, query: {} } };
  const rec = record({ ...base, 'Prepare chat': { asked: true, question: 'ما المشاريع المتأخرة؟', conv: '' },
    'Ask DeepSeek': { choices: [{ message: { content: 'لا توجد مشاريع متأخرة.\n\nالعنوان: المشاريع المتأخرة' } }] } });
  assert.strictEqual(rec.owner, 'tracker', 'the signed-in person, in lower case');
  assert.deepStrictEqual([rec.action, rec.answer, rec.title, rec.failed], ['ask', 'لا توجد مشاريع متأخرة.', 'المشاريع المتأخرة', false]);
  const failed = record({ ...base, 'Prepare chat': { asked: true, question: 'سؤال', conv: '' }, 'Ask DeepSeek': { error: 'timeout' } });
  assert.strictEqual(failed.failed, true);
  const chat = (x) => one(`SELECT tracker_chat(${q(JSON.stringify(x))}::jsonb)`);
  let r = chat(failed);
  const id = r.current.id;
  assert.deepStrictEqual([r.current.title, r.current.titleSource], ['سؤال', 'QUESTION']);
  // A later answer with a title names a conversation still named after its question.
  r = chat({ ...rec, conv: String(id) });
  assert.deepStrictEqual([r.current.title, r.current.messages.length], ['المشاريع المتأخرة', 2]);
  r = chat({ owner: 'tracker', action: 'rename', conv: String(id), title: 'متأخرات نوفمبر' });
  r = chat({ ...rec, conv: String(id), title: 'عنوان آخر' });
  assert.deepStrictEqual([r.current.title, r.current.titleSource], ['متأخرات نوفمبر', 'USER']);
  // Each person has their own conversations: another sign-in neither sees nor continues, renames or deletes it.
  const other = { owner: 'Fatima@ecouncil.ae' };
  assert.strictEqual(chat({ ...other, action: 'view', open: String(id) }).current, null);
  assert.deepStrictEqual(chat(other).conversations, []);
  const hers = chat({ ...other, action: 'ask', conv: String(id), question: 'سؤالها', answer: 'جواب' }).current;
  assert.notStrictEqual(hers.id, id, 'a new conversation of her own, not his');
  chat({ ...other, action: 'rename', conv: String(id), title: 'اختراق' });
  chat({ ...other, action: 'delete', conv: String(id) });
  assert.strictEqual(chat({ owner: 'tracker', action: 'view', open: String(id) }).current.title, 'متأخرات نوفمبر');
  assert.deepStrictEqual(chat({ owner: 'tracker' }).conversations.map((c) => c.id), [id]);
  // Linked to the tracker user with the same email.
  psql(`INSERT INTO "User" (email, "displayName", role) VALUES ('fatima@ecouncil.ae', 'فاطمة', 'EXECUTIVE')`);
  const linked = chat({ ...other, action: 'ask', question: 'ثانٍ', answer: 'ب' }).current.id;
  assert.strictEqual(one(`SELECT to_jsonb("userId" IS NOT NULL) FROM "ChatConversation" WHERE id = ${linked}`), true);
  chat({ ...other, action: 'delete', conv: String(hers.id) }); chat({ ...other, action: 'delete', conv: String(linked) });
  psql(`UPDATE "ChatConversation" SET "updatedAt" = now() - interval '31 days' WHERE id = ${id}`);
  assert.ok(!chat({ owner: 'tracker' }).conversations.some((c) => c.id === id), 'deleted after 30 days');
  r = chat({ ...rec });
  assert.strictEqual(chat({ owner: 'tracker', action: 'delete', conv: String(r.current.id) }).conversations.length, 0);
});

test('English version and «جودة الوكيل»: the language switch is kept per person; the quality page counts reviews, corrections and rejections, hides confidential subjects', async () => {
  const dwf = JSON.parse(fs.readFileSync(path.join(ROOT, 'n8n', 'dashboard.workflow.json'), 'utf8'));
  const dcode = (n) => dwf.nodes.find((x) => x.name === n).parameters.jsCode;
  const run = async (n, nodes) => { const $ = (k) => { if (!nodes[k]) throw new Error('Referenced node is unexecuted: ' + k); return { first: () => nodes[k][0], all: () => nodes[k] }; }; return (await new AsyncFunction('$', '$input', '$json', dcode(n))($, { all: () => [], first: () => null }, {})); };
  const sql = fs.readFileSync(path.join(ROOT, 'n8n', 'dashboard', 'save-review.sql'), 'utf8').replace(/;\s*$/, '');
  const login = (user, body, query) => ({ 'Login settings': [{ json: { body, query } }], 'Check login': [{ json: { user, csrf: 'x', ok: true } }] });
  const page = async (user, query) => (await run('Build page', { ...login(user, {}, query), 'Read tracker data': [{ json: { data: one(dashSql(query, user)) } }] }))[0].json.html;
  const setLang = async (user, lang) => {
    const r = (await run('Prepare review', login(user, { lang_action: lang, csrf: 'x' }, {})))[0].json;
    assert.strictEqual(r.decision, 'lang');
    return JSON.parse(psql(`PREPARE l(int, text, jsonb, boolean, text, text) AS ${sql}; EXECUTE l(${r.id}, ${q(r.decision)}, ${q(r.extraction)}, false, ${q(r.reviewer)}, '')`).split('\n').pop());
  };
  // Arabic by default; English for the person who chose it only.
  assert.match(await page('Sara@ecouncil.ae', {}), /<html lang="ar" dir="rtl">/);
  assert.deepStrictEqual(await setLang('Sara@ecouncil.ae', 'en'), { ok: true, form: 'lang', lang: 'en' });
  const en = await page('sara@ecouncil.ae', { view: 'projects' });
  assert.match(en, /<html lang="en" dir="ltr">/);
  assert.match(en, />Agent quality</); assert.match(en, />Send feedback</); assert.match(en, /<div class="topbar"><form class="langsw lang-top"[\s\S]*?value="ar" title="Show the dashboard in Arabic">[\s\S]*?<span lang="ar" class="lfull">العربية<\/span>/);
  assert.doesNotMatch(en.replace(/<script[\s\S]*?<\/script>/g, ''), />(?:المشاريع|إرسال ملاحظة|جودة الوكيل)</, 'fixed labels are translated');
  assert.match(await page('other@ecouncil.ae', {}), /<html lang="ar" dir="rtl">/, 'another person keeps Arabic');
  // The quality page: a reviewed email with a corrected type, a rejected one, and an email about a confidential project.
  const ids = one(`SELECT jsonb_agg(id ORDER BY id) FROM "InboundEmail" WHERE status = 'APPLIED' AND jsonb_typeof("finalExtraction") = 'object' AND "finalExtraction" #>> '{project,typeCode}' IS NOT NULL`);
  assert.ok(ids.length >= 2, 'needs two applied emails from the earlier cases');
  psql(`UPDATE "InboundEmail" SET "reviewedAt" = "createdAt" + interval '2 hours', reason = 'اعتمدها ريم الكعبي', edited = true,
          extraction = jsonb_set(extraction, '{project,typeCode}', '"GUIDES"') WHERE id = ${ids[0]}`);
  psql(`UPDATE "InboundEmail" SET "reviewedAt" = "createdAt" + interval '4 hours', reason = 'اعتمدها ريم الكعبي', extraction = "finalExtraction" WHERE id = ${ids[1]}`);
  const rej = one(`SELECT to_jsonb(id) FROM "InboundEmail" WHERE id NOT IN (${ids.join(',')}) ORDER BY id DESC LIMIT 1`);
  psql(`UPDATE "InboundEmail" SET status = 'DISMISSED', "reviewedAt" = now(), reason = 'استبعدها هند', "finalExtraction" = '{"rejectReason":"ليست عن مشروع"}' WHERE id = ${rej}`);
  const qd = one(dashSql({ view: 'quality' })).quality;
  assert.strictEqual(qd.periods.cur.reviewed, 2); assert.strictEqual(qd.periods.cur.edited, 1); assert.strictEqual(qd.periods.cur.rejected, 1);
  assert.deepStrictEqual([qd.periods.cur.cls, qd.periods.cur.cls_ok], [2, 1]);
  assert.ok(qd.corrections.some((c) => c.field === 'typeCode' && c.from === 'GUIDES' && c.by === 'ريم الكعبي'));
  assert.deepStrictEqual(qd.rejectReasons, [{ reason: 'ليست عن مشروع', n: 1 }]);
  assert.strictEqual(one(dashSql({ view: 'projects' })).quality, null, 'only computed on the quality page');
  const secret = one(`SELECT to_jsonb(e.id) FROM "InboundEmail" e WHERE e."projectId" IS NOT NULL ORDER BY e.id DESC LIMIT 1`);
  psql(`UPDATE "Project" SET confidential = true WHERE id = (SELECT "projectId" FROM "InboundEmail" WHERE id = ${secret})`);
  const hidden = one(dashSql({ view: 'quality', qr: '90' })).quality.recent.find((r) => r.id === secret);
  assert.ok(!hidden || (hidden.secret && hidden.subject === null && hidden.ref === null), 'a confidential project\'s email shows no subject or ref');
  psql(`UPDATE "Project" SET confidential = false WHERE id = (SELECT "projectId" FROM "InboundEmail" WHERE id = ${secret})`);
  const ar = await page('other@ecouncil.ae', { view: 'quality' });
  assert.match(ar, /<h1>جودة الوكيل والاستخدام<\/h1>/); assert.match(ar, /دقة التصنيف<\/div><div class="kv">50%/); assert.match(ar, /رسائل يومياً \(متوسط\)/);
  assert.doesNotMatch(ar, /وسيط/);
  const enq = await page('sara@ecouncil.ae', { view: 'quality', qr: '7' });
  assert.match(enq, />Classification accuracy</); assert.match(enq, />Emails per day \(average\)</); assert.match(enq, /aria-current="true">Last 7 days</);
  assert.doesNotMatch(enq, /[Mm]edian/);
  await setLang('Sara@ecouncil.ae', 'ar');
  psql(`UPDATE "InboundEmail" SET "reviewedAt" = NULL, edited = false, extraction = "finalExtraction" WHERE id IN (${ids.join(',')})`);
});

(async () => {
  execFileSync('psql', [`${PGURL}/postgres`, '-qc', `DROP DATABASE IF EXISTS ${DB}`, '-c', `CREATE DATABASE ${DB}`]);
  // The test database as the user has it (setup + earlier upgrades), then this upgrade.
  psqlFile(process.env.SETUP_SQL || path.join(ROOT, 'db', 'tracker-test-setup.sql'));
  psqlFile(path.join(ROOT, 'db', 'upgrades', '2026-11-26-department-targets.sql'));
  let ok = 0;
  for (const [name, fn] of cases) {
    try { await fn(); ok++; console.log('ok  ', name); } catch (e) { console.log('FAIL', name, '\n    ', e.message.split('\n').slice(0, 12).join('\n     ')); process.exitCode = 1; }
  }
  console.log(`\n${ok} of ${cases.length} cases passed`);
})();
