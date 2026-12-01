// Builds the model request for one email: the whole chain split into numbered messages (oldest first, with the
// dates read from their headers), the attachments' text, the classification signals and a read check.
const cfg = $('Config').first().json;
const ctx = $('Load lists').first().json.ctx;
const m = $('Loop over emails').first().json;
const order = String(cfg.dateOrder || 'DMY').toUpperCase();
const budget = Math.max(20000, Number(cfg.maxInputChars) || 400000);
const issues = []; // why the EMAIL (body and chain) was not read in full; attachments have their own status

// Files: Word/Excel/text were read in «Read attachments»; PDFs in «Read PDF text» (same item order).
const pdfOut = $input.all();
const files = $('Read attachments').all().map((it, i) => {
  const j = { ...it.json };
  if (j.none) return null;
  if (j.kind === 'pdf') {
    const r = (pdfOut[i] || {}).json || {};
    if (r.error) { j.read = 'FAILED'; j.note = /password/i.test(r.error) ? 'الملف محمي بكلمة مرور' : String(r.error).slice(0, 200); }
    else {
      const pages = Array.isArray(r.text) ? r.text.map(String) : [String(r.text ?? '')];
      j.pages = Number(r.numpages) || pages.length; j.pagesRead = Math.min(pages.length, j.pages);
      j.text = cleanText(pages.map((t, k) => (pages.length > 1 ? `[صفحة ${k + 1}]\n` : '') + t).join('\n\n'));
      j.letterhead = cleanText(pages[0] || '').slice(0, 400);
      const perPage = pages.join('').replace(/\s/g, '').length / Math.max(1, pages.length);
      j.read = perPage < 25 ? 'SCANNED' : j.pagesRead < j.pages ? 'PARTIAL' : 'FULL';
    }
  }
  delete j.pageLimit;
  return j;
}).filter(Boolean);
for (const f of files) if (f.text && unreadableName(f.name)) f.title = fileTitle(f.text);

// Emails attached to this one (Outlook item attachments): read as more messages of the chain.
const att = $('Read attached emails').first().json;
const hadItems = ($('Read attachment files').first().json.value ?? []).some((a) => /itemAttachment/i.test(String(a['@odata.type'] ?? '')));
if (att.error && hadItems) issues.push('تعذّرت قراءة الرسائل المرفقة بالرسالة (رفض Outlook الطلب)');
const people = (list) => (list || []).map((r) => ({ name: String(r.emailAddress?.name ?? ''), address: String(r.emailAddress?.address ?? '').toLowerCase() }));
const sequences = [];
for (const it of (att.value ?? []).map((a) => a.item).filter((it) => it && typeof it === 'object' && !/event|contact|task/i.test(String(it['@odata.type'] ?? '')))) {
  sequences.push(splitChain(String(it.body?.content ?? '').replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<[^>]+>/g, ' '),
    { from: people([it.from]), to: people(it.toRecipients), cc: people(it.ccRecipients), sentAt: it.sentDateTime ?? it.receivedDateTime, subject: it.subject ?? '' }, order));
}
sequences.push(splitChain(String(m.body?.content ?? ''),
  { from: people([m.from]), to: people(m.toRecipients), cc: people(m.ccRecipients), sentAt: m.sentDateTime ?? m.receivedDateTime, subject: m.subject ?? '' }, order));
// One chain, oldest first. The same message quoted twice (in the email and in an attached email) is kept once.
let seq = 0;
const all = sequences.flatMap((s) => { let last = '0000-00-00'; seq++; return s.map((x, i) => { if (x.date) last = x.date; return { ...x, eff: last, seq, i }; }); });
// Within one email the quoted order is reliable; emails attached to it are placed among its messages by date.
if (sequences.length > 1) all.sort((a, b) => (a.eff < b.eff ? -1 : a.eff > b.eff ? 1 : a.seq - b.seq || a.i - b.i));
const seen = new Set();
const chain = all.filter((x) => {
  const key = [x.date, (x.from[0] || {}).address || normAr((x.from[0] || {}).name), normAr(x.text).slice(0, 120)].join('|');
  if (seen.has(key)) return false; seen.add(key); return true;
}).map(({ eff, seq: _s, i: _i, ...x }, k) => ({ ...x, n: k + 1 }));
const undated = chain.filter((x) => !x.date && x.sentRaw).map((x) => x.n);

// The whole chain goes to the model, without long paragraphs repeated from earlier messages (disclaimers, signatures,
// the same letter quoted again). Attachments share what is left of the budget.
const repeatedChars = dropRepeatedParagraphs(chain);
let chainText = chainForModel(chain);
const chainChars = chainText.length;
if (chainChars > budget) {
  issues.push(`نص الرسالة وسلسلتها (${chainChars.toLocaleString('en')} حرف) أطول من الحد المسموح به (${budget.toLocaleString('en')} حرف)؛ قُرئ أوله فقط. يمكن رفع maxInputChars في Config.`);
  chainText = chainText.slice(0, budget);
}
let left = Math.max(0, budget - chainText.length);
const readable = files.filter((f) => f.text);
readable.sort((a, b) => a.text.length - b.text.length).forEach((f, k) => {
  const share = Math.floor(left / (readable.length - k));
  if (f.text.length > share) { f.text = f.text.slice(0, share); f.read = 'TRIMMED'; }
  left -= f.text.length;
});
const fileList = files.map((f) => `- ${f.name}: ${READ_LABEL[f.read] || f.read}${f.pages ? ` (${f.pagesRead} من ${f.pages} صفحة)` : ''}`).join('\n');
const fileText = files.filter((f) => f.text).map((f) => `=== Attachment: ${f.name}${f.pages ? ` (pages read ${f.pagesRead} of ${f.pages})` : ''} ===\n${f.text}`).join('\n\n');

const signals = classificationSignals({
  subject: [...new Set(chain.map((x) => x.subject))].join(' \n '),
  body: chain.map((x) => x.text).join('\n'),
  attachments: files.map((f) => f.text).join('\n'),
  letterhead: files.map((f) => f.letterhead).join('\n'),
  senders: chain.flatMap((x) => x.from),
}, ctx.rules, ctx.mailboxRoles);
const endCode = 'K' + Math.random().toString(36).slice(2, 8).toUpperCase();
const user = [
  `Email received by the tracker mailbox on ${dubaiDay(m.receivedDateTime)}. Subject: ${m.subject ?? ''}`,
  `The email holds ${chain.length} message(s), listed oldest first. Give a role for each of them in "messages".`,
  '',
  chainText,
  '',
  `Attachments (${files.length}):`, fileList || '- none',
  '', fileText,
  '',
  `SIGNALS found by the system for the type and nature (weigh them, they are not final): ${JSON.stringify({ type: signals.type.slice(0, 4), nature: signals.nature.slice(0, 3) })}`,
  `Reference numbers found: ${signals.refs.join(' | ') || 'none'}`,
  '',
  `=== END OF INPUT · code ${endCode} ===`,
].join('\n');

return [{ json: {
  system: makeSystem(ctx),
  user,
  endCode,
  sentChars: user.length,
  chain: chain.map(({ text, ...x }) => ({ ...x, chars: text.length, text })),
  files: files.map(({ text, letterhead, ...f }) => ({ ...f, chars: text.length, text })),
  signals,
  readCheck: { emailComplete: issues.length === 0, tooLong: chainChars > budget, issues, undated, messages: chain.length, chainChars, budget, repeatedChars },
} }];
