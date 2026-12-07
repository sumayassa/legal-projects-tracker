// Regression tests for the mailbox helpers: node n8n/mailbox/test/run-tests.js
const assert = require('assert');
const fs = require('fs'), path = require('path');
const L = require('./load')();
let passed = 0;
const J = (v) => JSON.parse(JSON.stringify(v));
const test = (name, fn) => { try { fn(); passed++; console.log('ok  ', name); } catch (e) { console.log('FAIL', name, '\n    ', e.message); process.exitCode = 1; } };

test('dates: day first, month names, Arabic digits and months', () => {
  assert.strictEqual(L.parseDate('30/10/2026 10:15 AM'), '2026-10-30');
  assert.strictEqual(L.parseDate('28-7-2026'), '2026-07-28');
  assert.strictEqual(L.parseDate('07/10/2026'), '2026-10-07');       // 7 October, not 10 July
  assert.strictEqual(L.parseDate('10/30/2026'), '2026-10-30');       // impossible day first → month first
  assert.strictEqual(L.parseDate('Tuesday, October 7, 2026 10:21 AM'), '2026-10-07');
  assert.strictEqual(L.parseDate('Tuesday, 7 October 2026 10:21'), '2026-10-07');
  assert.strictEqual(L.parseDate('الثلاثاء، ٧ أكتوبر، ٢٠٢٦ ١٠:٢١ ص'), '2026-10-07');
  assert.strictEqual(L.parseDate('الإثنين، 28 يوليو 2026 9:00 م'), '2026-07-28');
  assert.strictEqual(L.parseDate('12 تشرين الأول 2026'), '2026-10-12');
  assert.strictEqual(L.parseDate('2026-10-12T08:00:00Z'), '2026-10-12');
  assert.strictEqual(L.parseDate('31/06/2026'), null);
  assert.strictEqual(L.parseDate('غداً'), null);
});

const fixture = (f) => fs.readFileSync(path.join(__dirname, 'fixtures', f), 'utf8');
const TOP = { from: [{ name: 'Legal Operations', address: 'legaloperations@ecouncil.ae' }], to: [{ name: 'Tracker', address: 'tracker@ecouncil.ae' }],
  sentAt: '2026-10-30T06:00:00Z', subject: 'FW: محضر اجتماع لجنة الشؤون الاقتصادية الجلسة 24-2026' };

test('chain: committee minutes 24-2026 (received 7 Oct, reply 12 Oct)', () => {
  const c = L.splitChain(fixture('committee-minutes-24-2026.txt'), TOP, 'DMY');
  assert.strictEqual(c.length, 4, 'four messages');
  assert.deepStrictEqual(J(c.map((m) => m.date)), ['2026-10-07', '2026-10-08', '2026-10-12', '2026-10-30']);
  assert.strictEqual(c[0].from[0].address, 'secretariat@ecouncil.ae');
  assert.match(c[0].text, /مرفق محضر اجتماع/);
  // Roles as the model gives them → one round, 7 Oct → 12 Oct.
  const rounds = L.roundsFromChain(c, { 1: 'REQUEST', 2: 'INTERNAL', 3: 'REPLY', 4: 'INTERNAL' });
  assert.deepStrictEqual(J(rounds.map((r) => [r.receivedAt, r.repliedAt])), [['2026-10-07', '2026-10-12']]);
});

test('chain: Arabic Outlook headers, two rounds, first received 28 Jul (not the forward date 30 Oct)', () => {
  const c = L.splitChain(fixture('two-rounds-arabic.txt'), TOP, 'DMY');
  assert.deepStrictEqual(J(c.map((m) => m.date)), ['2026-07-28', '2026-08-10', '2026-09-02', '2026-09-20', '2026-10-30']);
  const rounds = L.roundsFromChain(c, { 1: 'REQUEST', 2: 'REPLY', 3: 'REQUEST', 4: 'REPLY', 5: 'INTERNAL' });
  assert.deepStrictEqual(J(rounds.map((r) => [r.receivedAt, r.repliedAt])), [['2026-07-28', '2026-08-10'], ['2026-09-02', '2026-09-20']]);
  assert.match(L.chainForModel(c), /=== Message 1 of 5 \(oldest\) ===/);
});

const ROLES = [
  { address: 'legislationsteam2@ecouncil.ae', role: 'DEPARTMENT_TEAM', names: ['Legislations Team 2'] },
  { address: 'legaloperations@ecouncil.ae', role: 'OPERATIONS', names: ['Legal Operations'] },
];
test('«منجز»: Legal Operations sends the final opinion to the entity; not a clarification, not inside the legal affairs, not before a new request', () => {
  const c = L.splitChain(fixture('completion-office-to-entity.txt'), TOP, 'DMY');
  // 1 = entity's request (20 Oct), 2 = Legal Operations → entity (5 Nov), 3 = the forward to the tracker.
  assert.strictEqual(c.length, 3);
  const ok = L.completionCheck(c, { 1: 'REQUEST', 2: 'COMPLETION', 3: 'INTERNAL' }, ROLES, []);
  assert.strictEqual(ok.verified, true, JSON.stringify(ok));
  assert.strictEqual(ok.date, '2026-11-05');
  assert.match(ok.to, /legal@dof\.gov\.ae/); assert.doesNotMatch(ok.to, /legislationsteam2/);
  // The same email read as a clarification or question (REPLY) is not «منجز», but the reviewer is told it went out.
  const clar = L.completionCheck(c, { 1: 'REQUEST', 2: 'REPLY', 3: 'INTERNAL' }, ROLES, []);
  assert.deepStrictEqual([clar.found, clar.verified, clar.outgoingNotFinal && clar.outgoingNotFinal.date], [false, false, '2026-11-05']);
  // Sent only inside the legal affairs (the recipient is a team member): not «منجز».
  const inside = L.completionCheck(c, { 1: 'REQUEST', 2: 'COMPLETION', 3: 'INTERNAL' }, ROLES, ['legal@dof.gov.ae']);
  assert.deepStrictEqual([inside.found, inside.verified, inside.why], [true, false, 'NOT_FROM_OFFICE_TO_OUTSIDE']);
  // The old rule no longer counts: a department team telling Legal Operations it is done.
  const old = L.splitChain(fixture('completion-notice.txt'), TOP, 'DMY');
  const oldRoles = Object.fromEntries(old.map((m) => [m.n, 'INTERNAL'])); oldRoles[old.length - 1] = 'COMPLETION';
  assert.strictEqual(L.completionCheck(old, oldRoles, ROLES, []).verified, false);
  // A new request after the final opinion: the work started again.
  const again = [...c, { n: 4, from: [{ name: 'Finance Legal', address: 'legal@dof.gov.ae' }], to: [{ name: '', address: 'legaloperations@ecouncil.ae' }], cc: [], date: '2026-11-20' }];
  const re = L.completionCheck(again, { 1: 'REQUEST', 2: 'COMPLETION', 3: 'INTERNAL', 4: 'REQUEST' }, ROLES, []);
  assert.deepStrictEqual([re.verified, re.why, re.reopened.date], [false, 'NEW_REQUEST_AFTER', '2026-11-20']);
});

const RULES = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', '..', 'backend', 'prisma', 'data', 'classification-rules.json'), 'utf8'));
test('signals: «قرار إداري بشأن اعتماد دليل …» → Executive Council decision, legislative', () => {
  const s = L.classificationSignals({ subject: 'قرار إداري بشأن اعتماد دليل تنظيم إجراءات تطبيق واحتساب وتحصيل الرسوم', body: 'نرفق لكم مشروع القرار للعرض على المجلس التنفيذي', attachments: '', letterhead: 'الأمانة العامة للمجلس التنفيذي', senders: [] }, RULES, []);
  assert.strictEqual(s.type[0].value, 'COUNCIL_DECISIONS', JSON.stringify(s.type));
  assert.strictEqual(s.nature[0].value, 'LEGISLATIVE', JSON.stringify(s.nature));
});
test('signals: delegation for بيت العائلة الإبراهيمية → Executive Council decision', () => {
  const s = L.classificationSignals({ subject: 'قرار تفويض الصلاحيات لمركز بيت العائلة الإبراهيمية', body: 'بشأن مشروع قرار المجلس التنفيذي بتفويض الصلاحيات', attachments: '', letterhead: '', senders: [] }, RULES, []);
  assert.strictEqual(s.type[0].value, 'COUNCIL_DECISIONS', JSON.stringify(s.type));
});
test('signals: request kind — a draft to study is legislative, an opinion or a copy of a law is not', () => {
  const study = L.classificationSignals({ subject: 'مشروع قرار بشأن إعادة تشكيل مجلس أمناء الجامعة', body: 'نأمل التكرم بدراسة المشروع وموافاتنا بمرئياتكم', attachments: '', letterhead: '', senders: [] }, RULES, []);
  assert.strictEqual(study.nature[0].value, 'LEGISLATIVE', JSON.stringify(study.nature));
  const opinion = L.classificationSignals({ subject: 'طلب رأي قانوني', body: 'نرجو إبداء الرأي القانوني في مدى جواز تمديد العقد', attachments: '', letterhead: '', senders: [] }, RULES, []);
  assert.strictEqual(opinion.nature[0].value, 'NON_LEGISLATIVE', JSON.stringify(opinion.nature));
  const copy = L.classificationSignals({ subject: 'طلب نسخة من القانون', body: 'يرجى موافاتنا بنسخة من القانون رقم 3 لسنة 2020 وتعديلاته', attachments: '', letterhead: '', senders: [] }, RULES, []);
  assert.strictEqual(copy.nature[0].value, 'NON_LEGISLATIVE', JSON.stringify(copy.nature));
  const c = L.classificationSignals({ subject: 'قرار رئيس المجلس التنفيذي بتعيين مدير عام', body: '', attachments: '', letterhead: '', senders: [] }, RULES, []);
  assert.strictEqual(c.type[0].value, 'CHAIRMAN_DECISIONS', JSON.stringify(c.type));
});

test('attachments: Word file text with its letterhead (header part)', () => {
  const b = fs.readFileSync(path.join(__dirname, 'fixtures', 'sample.docx'));
  const r = L.officeText(new Uint8Array(b), 'docx');
  assert.match(r.letterhead, /الأمانة العامة للمجلس التنفيذي/);
  assert.match(r.text, /مشروع قرار المجلس التنفيذي رقم/);
  assert.ok(r.text.length > 20000, 'long document fully read: ' + r.text.length);
});
test('attachments: Excel and PowerPoint text', () => {
  const x = L.officeText(new Uint8Array(fs.readFileSync(path.join(__dirname, 'fixtures', 'sample.xlsx'))), 'xlsx');
  assert.match(x.text, /الجهة \| الموعد/);
  const p = L.officeText(new Uint8Array(fs.readFileSync(path.join(__dirname, 'fixtures', 'sample.pptx'))), 'pptx');
  assert.match(p.text, /\[شريحة 2\]\nالشريحة الثانية/);
});
test('inflate: every block type', () => {
  for (const f of ['stored.bin', 'fixed.bin', 'dynamic.bin']) {
    const raw = fs.readFileSync(path.join(__dirname, 'fixtures', f));
    const want = fs.readFileSync(path.join(__dirname, 'fixtures', 'inflate-source.txt'));
    assert.ok(Buffer.from(L.inflateRaw(new Uint8Array(raw))).equals(want), f);
  }
});
test('chain: long paragraphs repeated from earlier messages are kept once', () => {
  const disc = 'تنويه: هذه الرسالة وأي مرفقات بها سرية ومخصصة فقط للمرسل إليه. إذا وصلتك هذه الرسالة عن طريق الخطأ فيرجى إبلاغ المرسل وحذفها فوراً دون نسخها أو الإفصاح عنها لأي طرف.';
  const msgs = [1, 2, 3].map((n) => ({ text: `نص الرسالة ${n}\n\n${disc}` }));
  const saved = L.dropRepeatedParagraphs(msgs);
  assert.ok(msgs[0].text.includes(disc));
  assert.ok(!msgs[1].text.includes(disc) && !msgs[2].text.includes(disc));
  assert.match(msgs[2].text, /نص الرسالة 3[\s\S]*فقرة مكررة/);
  assert.equal(saved, disc.length * 2);
  const short = [{ text: 'شكراً' }, { text: 'شكراً' }];
  assert.equal(L.dropRepeatedParagraphs(short), 0);
});
console.log(`\n${passed} passed${process.exitCode ? ', some FAILED' : ''}`);
