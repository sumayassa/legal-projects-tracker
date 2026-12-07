// Shared helpers for the mailbox workflow's Code nodes. The build script puts this file in front of each
// node's own code, because n8n Code nodes cannot import files. Plain JavaScript, no modules, no Node built-ins
// beyond Buffer (available in n8n Code nodes). Tested by n8n/mailbox/test/run-tests.js.

// ── Text ────────────────────────────────────────────────────────────────────────────────────────
const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩', FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const latinDigits = (s) => String(s ?? '').replace(/[٠-٩۰-۹]/g, (c) => String(AR_DIGITS.includes(c) ? AR_DIGITS.indexOf(c) : FA_DIGITS.indexOf(c)));
// Arabic text in a comparable form (same rules as tracker_norm_ar in the database): no diacritics or tatweel,
// one alef, ة→ه, ى→ي, lower-case Latin, only letters and digits separated by single spaces.
const normAr = (s) => ' ' + latinDigits(String(s ?? '').toLowerCase())
  .replace(/[ً-ْٰـ]/g, '')
  .replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
  .replace(/[^ء-ي0-9a-z]+/g, ' ').replace(/\s+/g, ' ').trim() + ' ';
const cleanText = (s) => String(s ?? '').replace(/\r\n?/g, '\n').replace(/ /g, ' ').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();

// ── Dates ───────────────────────────────────────────────────────────────────────────────────────
const MONTHS = [
  ['january', 'jan', 'يناير', 'كانون الثاني'], ['february', 'feb', 'فبراير', 'شباط'], ['march', 'mar', 'مارس', 'اذار'],
  ['april', 'apr', 'ابريل', 'نيسان'], ['may', 'مايو', 'ايار'], ['june', 'jun', 'يونيو', 'يونيه', 'حزيران'],
  ['july', 'jul', 'يوليو', 'يوليه', 'تموز'], ['august', 'aug', 'اغسطس', 'اب'], ['september', 'sep', 'sept', 'سبتمبر', 'ايلول'],
  ['october', 'oct', 'اكتوبر', 'تشرين الاول'], ['november', 'nov', 'نوفمبر', 'تشرين الثاني'], ['december', 'dec', 'ديسمبر', 'كانون الاول'],
];
const ymd = (y, m, d) => {
  if (y < 100) y += 2000;
  if (!(y >= 2000 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31)) return null;
  const t = new Date(Date.UTC(y, m - 1, d));
  if (t.getUTCMonth() !== m - 1) return null; // 31 June and the like
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
};
/** A date written in an email header or text, as YYYY-MM-DD. Numbers are read day first (30/10/2026 = 30 Oct)
 *  unless that is impossible (10/30/2026). Month names in English and Arabic. null when it cannot be read. */
function parseDate(input, order) {
  // Times (10:21, 10:21:05, with am/pm or ص/م) are not part of the date; "/", "-" and "." separate numbers.
  const s = ' ' + latinDigits(String(input ?? '').toLowerCase())
    .replace(/\d{1,2}:\d{2}(:\d{2})?\s*(am|pm|a\.m\.|p\.m\.|صباحاً|مساءً|صباحا|مساء|ص|م)?(?![\u0621-\u064A])/gi, ' ')
    .replace(/[\u064B-\u0652\u0670\u0640]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
    .replace(/[^\u0621-\u064A0-9a-z/.-]+/g, ' ').replace(/\s+/g, ' ').trim() + ' ';
  if (!s.trim()) return null;
  let m = s.match(/(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m) return ymd(+m[1], +m[2], +m[3]);
  for (let i = 0; i < 12; i++) {
    for (const name of MONTHS[i]) {
      const re = new RegExp('(^|\\s)' + name.replace(/ /g, '\\s') + '(\\s|$)');
      if (!re.test(s)) continue;
      const nums = s.replace(re, ' # ').match(/\d+|#/g) || [];
      const at = nums.indexOf('#');
      const year = nums.find((n) => /^\d{4}$/.test(n));
      const day = [nums[at - 1], nums[at + 1]].find((n) => n && /^\d{1,2}$/.test(n) && +n >= 1 && +n <= 31);
      if (year && day) return ymd(+year, i + 1, +day);
    }
  }
  m = s.match(/(^|\s)(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})(\s|$)/);
  if (m) {
    const a = +m[2], b = +m[3], y = +m[4];
    const monthFirst = order === 'MDY' ? a <= 12 : b > 12 && a <= 12;
    return monthFirst ? ymd(y, a, b) : ymd(y, b, a);
  }
  return null;
}
/** The calendar date in the UAE (UTC+4) of an ISO timestamp from Microsoft Graph. */
const dubaiDay = (iso) => { const t = Date.parse(iso); return isNaN(t) ? null : new Date(t + 4 * 3600e3).toISOString().slice(0, 10); };

// ── Email chain ─────────────────────────────────────────────────────────────────────────────────
// Header labels of a quoted earlier message, as Outlook writes them in English and Arabic.
const H_FROM = /^\s*\**\s*(from|من|المرسل|مرسل)\s*\**\s*[:：]\s*(.*)$/i;
const H_SENT = /^\s*\**\s*(sent|date|تاريخ الإرسال|تاريخ الارسال|أرسل|ارسل|أُرسل|تم الإرسال|التاريخ|بتاريخ)\s*\**\s*[:：]\s*(.*)$/i;
const H_TO = /^\s*\**\s*(to|إلى|الى|إلي|المرسل إليه)\s*\**\s*[:：]\s*(.*)$/i;
const H_CC = /^\s*\**\s*(cc|نسخة|نسخة إلى|نسخة الى|نسخه)\s*\**\s*[:：]\s*(.*)$/i;
const H_SUBJ = /^\s*\**\s*(subject|الموضوع|موضوع)\s*\**\s*[:：]\s*(.*)$/i;
const H_WROTE = /^\s*(on\s+(.+?),?\s+(.+?)\s+wrote:|في\s+(.+?)،?\s+كتب\s+(.+?):)\s*$/i;
const SEPARATOR = /^\s*(_{8,}|-{3,}\s*(original message|forwarded message|الرسالة الأصلية|رسالة معاد توجيهها)\s*-{3,}|-{8,})\s*$/i;

/** People in a header value: "Name <a@b>; Name2 [mailto:c@d]; e@f" → [{name, address}]. */
function parsePeople(v) {
  return String(v ?? '').split(/[;؛]|,(?=[^<>]*(<|$))/).map((p) => p && p.trim()).filter(Boolean).map((p) => {
    const a = (p.match(/[\w.+'-]+@[\w-]+(\.[\w-]+)+/) || [])[0] || '';
    const name = p.replace(/<[^>]*>|\[mailto:[^\]]*\]|mailto:\S+/gi, '').replace(/["']/g, '').trim();
    return { name: name && name !== a ? name : '', address: a.toLowerCase() };
  }).filter((x) => x.name || x.address);
}

/**
 * Splits an email body into its messages: the email itself and every earlier message quoted below it
 * (Outlook "From/Sent/To/Subject" blocks, "On … wrote:" lines). Returns them OLDEST FIRST, numbered 1…N,
 * each with from, to, cc, the header date (YYYY-MM-DD, null when unreadable), subject and text.
 * `top` describes the email itself (its Graph from / to / cc / sentDateTime).
 */
function splitChain(body, top, order) {
  const lines = cleanText(body).split('\n');
  const starts = []; // { line, header lines count, fields }
  for (let i = 0; i < lines.length; i++) {
    const f = lines[i].match(H_FROM);
    if (f) {
      // A From line starts a quoted message when a date line follows within the next 6 lines.
      const fields = { from: f[2] };
      let j = i + 1, seenDate = false;
      for (; j < lines.length && j <= i + 7; j++) {
        const l = lines[j];
        let m;
        if ((m = l.match(H_SENT))) { fields.sent = m[2]; seenDate = true; }
        else if ((m = l.match(H_TO))) fields.to = m[2];
        else if ((m = l.match(H_CC))) fields.cc = m[2];
        else if ((m = l.match(H_SUBJ))) fields.subject = m[2];
        else if (l.trim() === '' && seenDate) break;
        else if (l.trim() !== '' && !seenDate && j > i + 2) break;
        else if (l.trim() !== '' && seenDate && !/[:：]/.test(l)) break;
      }
      if (seenDate) { starts.push({ at: i, end: j, fields }); i = j - 1; }
      continue;
    }
    const w = lines[i].match(H_WROTE);
    if (w) starts.push({ at: i, end: i + 1, fields: { sent: w[2] || w[4], from: w[3] || w[5] } });
  }
  const msgs = [];
  const chunk = (a, b) => {
    const t = lines.slice(a, b);
    while (t.length && (SEPARATOR.test(t[t.length - 1]) || !t[t.length - 1].trim())) t.pop();
    return t.join('\n').trim();
  };
  msgs.push({
    from: top.from || [], to: top.to || [], cc: top.cc || [], sentRaw: top.sentAt || '', date: dubaiDay(top.sentAt), dateSource: 'header',
    subject: top.subject || '', text: chunk(0, starts.length ? starts[0].at : lines.length), quoted: false,
  });
  starts.forEach((s, k) => {
    const date = parseDate(s.fields.sent || '', order);
    msgs.push({
      from: parsePeople(s.fields.from), to: parsePeople(s.fields.to), cc: parsePeople(s.fields.cc), sentRaw: String(s.fields.sent || '').trim(),
      date, dateSource: date ? 'header' : null, subject: String(s.fields.subject || '').trim(),
      text: chunk(s.end, k + 1 < starts.length ? starts[k + 1].at : lines.length), quoted: true,
    });
  });
  // Newest first in the email; the tracker numbers them oldest first.
  return msgs.reverse().map((m, i) => ({ n: i + 1, ...m }));
}
const who = (list) => (list || []).map((p) => (p.name && p.address ? `${p.name} <${p.address}>` : p.name || p.address)).join('; ');
/** The chain as the model reads it: each message with a numbered header the model refers to. */
/** Long paragraphs already seen in an earlier message of the chain (legal disclaimers, signatures, the same letter quoted
 *  again) are left out of the later messages, with a short marker, so a long chain fits what the model can read.
 *  Paragraphs under minChars and anything in the first message are kept. Returns how many characters were saved. */
// Some mail clients send Arabic file names as «????». Such a file is named after its own title instead: the first line
// that names a kind of document (مشروع، قرار، قانون…) near the top, else its first Arabic line.
const unreadableName = (n) => { const t = String(n || '').replace(/\.[A-Za-z0-9]{2,5}$/, ''); const q = (t.match(/\?/g) || []).length; return q > 0 && q >= t.replace(/\s/g, '').length / 3; };
function fileTitle(text) {
  const lines = String(text || '').split('\n').map((l) => l.replace(/\s+/g, ' ').trim())
    .filter((l) => l.length >= 6 && l.length <= 160 && /[\u0600-\u06FF]/.test(l) && !/^\[(صفحة|شريحة)/.test(l)).slice(0, 40);
  const t = lines.find((l) => /(مشروع|قرار|قانون|لائحة|سياسة|دليل|مذكرة|محضر|نظام|اتفاقية|تعميم|مرسوم|إطار|خطة|تقرير)/.test(l)) || lines[0] || '';
  return t.length > 100 ? t.slice(0, 99) + '…' : t;
}
function dropRepeatedParagraphs(msgs, minChars = 120) {
  const seen = new Set();
  let saved = 0;
  for (const m of msgs) {
    const paras = String(m.text || '').split(/\n\s*\n/);
    const kept = [];
    let dropped = 0;
    for (const p of paras) {
      const key = normAr(p).replace(/\s+/g, ' ').trim();
      if (key.length >= minChars && seen.has(key)) { dropped++; saved += p.length; continue; }
      if (key.length >= minChars) seen.add(key);
      kept.push(p);
    }
    if (dropped) m.text = kept.join('\n\n') + `\n\n[${dropped === 1 ? 'فقرة مكررة' : dropped + ' فقرات مكررة'} من رسالة سابقة في السلسلة لم تُعَد هنا]`;
  }
  return saved;
}

function chainForModel(msgs) {
  return msgs.map((m) => [
    `=== Message ${m.n} of ${msgs.length}${m.n === 1 ? ' (oldest)' : ''}${m.n === msgs.length ? ' (newest, the email itself)' : ''} ===`,
    `From: ${who(m.from)}`, `To: ${who(m.to)}`, ...(m.cc && m.cc.length ? [`Cc: ${who(m.cc)}`] : []),
    `Date: ${m.date || (m.sentRaw ? m.sentRaw + ' (not readable)' : 'unknown')}`, `Subject: ${m.subject}`, '', m.text,
  ].join('\n')).join('\n\n');
}

// ── Rounds and completion ───────────────────────────────────────────────────────────────────────
/** Rounds from the messages' roles, oldest first: a REQUEST opens a round when none is open; a REPLY (or a
 *  COMPLETION notice) closes the open round. Later requests while a round is open are follow-ups. */
function roundsFromChain(msgs, roles) {
  const rounds = [];
  let open = null;
  for (const m of msgs) {
    const role = roles[m.n];
    if (!m.date) continue;
    if (role === 'REQUEST' && !open) { open = { receivedAt: m.date, repliedAt: null, receivedMsg: m.n, repliedMsg: null }; rounds.push(open); }
    else if ((role === 'REPLY' || role === 'COMPLETION') && open && m.date >= open.receivedAt) { open.repliedAt = m.date; open.repliedMsg = m.n; open = null; }
  }
  return rounds;
}
/** Mailbox roles (from the tracker's MailboxRole table) of a person in a header. */
function roleOf(person, roles) {
  const addr = String(person.address || '').toLowerCase(), local = addr.split('@')[0];
  const name = normAr(person.name).replace(/\s/g, '');
  return (roles || []).filter((r) => {
    const a = String(r.address || '').toLowerCase();
    if (a && addr && a === addr) return true;
    const names = [a.split('@')[0], ...(r.names || [])].map((x) => normAr(x).replace(/\s/g, '')).filter((x) => x.length >= 4);
    return names.some((x) => (local && x === local) || (name && (name === x || name.includes(x))));
  }).map((r) => r.role);
}
/** Mailboxes of the legal affairs themselves; any other address is outside it. */
const LEGAL_AFFAIRS = ['OPERATIONS', 'DEPARTMENT_TEAM', 'DG_OFFICE'];
/**
 * «منجز» (rules of 26 Nov 2026), both needed:
 * 1. Who: Legal Operations or the DG office sends the email to the requesting entity or to anyone outside the legal
 *    affairs. Inside = the legal affairs mailboxes (MailboxRole OPERATIONS, DEPARTMENT_TEAM, DG_OFFICE) and the team
 *    members' emails; a recipient known only by name is not counted as outside.
 * 2. What: the email means the work is done (final opinion, final reply or draft): the model marks it COMPLETION.
 *    A clarification, a question or a request for documents sent out is a REPLY, not «منجز».
 * A request that reaches the office after it means the work started again.
 */
function completionCheck(msgs, roles, mailboxRoles, teamEmails) {
  const team = new Set((teamEmails || []).map((e) => String(e || '').toLowerCase()).filter(Boolean));
  const inside = (p) => roleOf(p, mailboxRoles).some((r) => LEGAL_AFFAIRS.includes(r)) || team.has(String(p.address || '').toLowerCase());
  const outward = (m) => {
    const fromRoles = m.from.flatMap((p) => roleOf(p, mailboxRoles));
    if (!fromRoles.includes('OPERATIONS') && !fromRoles.includes('DG_OFFICE')) return [];
    return [...m.to, ...m.cc].filter((p) => p.address && !inside(p));
  };
  const newestFirst = [...msgs].reverse();
  const notice = newestFirst.find((m) => roles[m.n] === 'COMPLETION');
  if (notice) {
    const outside = outward(notice);
    const base = { found: true, n: notice.n, date: notice.date, from: who(notice.from), to: who(outside.length ? outside : [...notice.to, ...notice.cc]), rule: 'OFFICE_TO_OUTSIDE_FINAL' };
    if (!outside.length) return { ...base, verified: false, why: 'NOT_FROM_OFFICE_TO_OUTSIDE' };
    const reopened = msgs.find((r) => r.n > notice.n && roles[r.n] === 'REQUEST');
    if (reopened) return { ...base, verified: false, why: 'NEW_REQUEST_AFTER', reopened: { n: reopened.n, date: reopened.date } };
    return { ...base, verified: true };
  }
  // The office answered outside, but not to close the work (a clarification, a question, documents asked for).
  const sent = newestFirst.find((m) => roles[m.n] === 'REPLY' && outward(m).length);
  if (sent) return { found: false, verified: false, outgoingNotFinal: { n: sent.n, date: sent.date, role: roles[sent.n] || null, to: who(outward(sent)) } };
  return { found: false, verified: false };
}

// ── Classification signals ──────────────────────────────────────────────────────────────────────
/**
 * Scores the project type and nature from wording rules (tracker table ClassificationRule): phrases in the
 * subject, the decision title, the attachments' letterhead (first lines) or anywhere, plus sender mailboxes with
 * a usual type. Returns {type:[{value, score, evidence}], nature:[…], refs:[reference numbers]} sorted by score.
 */
function classificationSignals(parts, rules, mailboxRoles) {
  const scopes = {
    SUBJECT: normAr(parts.subject), LETTERHEAD: normAr(parts.letterhead), ANY: normAr([parts.subject, parts.body, parts.attachments].join(' ')),
  };
  const WHERE = { SUBJECT: 'في الموضوع', LETTERHEAD: 'في ترويسة المرفق', ANY: 'في الرسالة أو المرفقات' };
  const acc = { TYPE: {}, NATURE: {} };
  const add = (target, value, w, ev) => { const o = (acc[target][value] = acc[target][value] || { value, score: 0, evidence: [] }); o.score += w; if (o.evidence.length < 4) o.evidence.push(ev); };
  for (const r of rules || []) {
    const phrase = normAr(r.phrase);
    if (phrase.trim().length < 2) continue;
    const scope = scopes[r.scope] != null ? r.scope : 'ANY';
    if (scopes[scope].includes(phrase)) add(r.target, r.value, Number(r.weight) || 1, `«${String(r.phrase).trim()}» ${WHERE[scope]}`);
  }
  for (const p of parts.senders || []) {
    for (const r of mailboxRoles || []) {
      if (r.typeCode && roleOf(p, [r]).length) add('TYPE', r.typeCode, 3, `المرسل ${who([p])} يرسل عادة هذا النوع`);
    }
  }
  const sorted = (o) => Object.values(o).sort((a, b) => b.score - a.score);
  const refs = [...new Set((latinDigits([parts.subject, parts.body, parts.letterhead].join('\n'))
    .match(/(رقم|المرجع|مرجعنا|مرجعكم|ref(erence)?\.?( no\.?)?)\s*[:：]?\s*\(?[\wء-ي]{0,6}[\s/-]*\d[\d/\-\s]{2,20}\d/gi) || []).map((x) => x.replace(/\s+/g, ' ').trim()))].slice(0, 8);
  return { type: sorted(acc.TYPE), nature: sorted(acc.NATURE), refs };
}

// ── Attachments ─────────────────────────────────────────────────────────────────────────────────
const b64bytes = (b64) => new Uint8Array(Buffer.from(String(b64 || ''), 'base64'));
const utf8 = (u8) => Buffer.from(u8.buffer, u8.byteOffset, u8.byteLength).toString('utf8');

/** Raw DEFLATE decoder (RFC 1951), enough to open Word / Excel / PowerPoint files (zip archives). */
function inflateRaw(data) {
  let out = new Uint8Array(Math.max(4096, data.length * 4)), outLen = 0, inPos = 0, bitBuf = 0, bitCnt = 0;
  const grow = (n) => { if (outLen + n <= out.length) return; let len = out.length * 2; while (len < outLen + n) len *= 2; const o = new Uint8Array(len); o.set(out.subarray(0, outLen)); out = o; };
  const bits = (n) => {
    while (bitCnt < n) { if (inPos >= data.length) throw new Error('compressed data ends early'); bitBuf |= data[inPos++] << bitCnt; bitCnt += 8; }
    const v = bitBuf & ((1 << n) - 1); bitBuf >>>= n; bitCnt -= n; return v;
  };
  const table = (lengths) => {
    const count = new Uint16Array(16), offs = new Uint16Array(16), sym = new Uint16Array(lengths.length);
    for (const l of lengths) count[l]++;
    count[0] = 0;
    for (let i = 1; i < 16; i++) offs[i] = offs[i - 1] + count[i - 1];
    lengths.forEach((l, i) => { if (l) sym[offs[l]++] = i; });
    return { count, sym };
  };
  const decode = (h) => {
    let code = 0, first = 0, index = 0;
    for (let len = 1; len < 16; len++) {
      code |= bits(1);
      const c = h.count[len];
      if (code - c < first) return h.sym[index + (code - first)];
      index += c; first += c; first <<= 1; code <<= 1;
    }
    throw new Error('bad compressed data');
  };
  const LB = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
  const LE = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
  const DB = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
  const DE = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
  let fixed = null;
  for (let last = 0; !last;) {
    last = bits(1);
    const type = bits(2);
    if (type === 0) {
      bitBuf = 0; bitCnt = 0;
      if (inPos + 4 > data.length) throw new Error('compressed data ends early');
      const len = data[inPos] | (data[inPos + 1] << 8); inPos += 4;
      grow(len); out.set(data.subarray(inPos, inPos + len), outLen); outLen += len; inPos += len;
      continue;
    }
    let lit, dist;
    if (type === 1) {
      if (!fixed) {
        const l = new Array(288).fill(8, 0, 144).fill(9, 144, 256).fill(7, 256, 280).fill(8, 280, 288);
        fixed = [table(l), table(new Array(30).fill(5))];
      }
      [lit, dist] = fixed;
    } else if (type === 2) {
      const hlit = bits(5) + 257, hdist = bits(5) + 1, hclen = bits(4) + 4;
      const ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];
      const cl = new Array(19).fill(0);
      for (let i = 0; i < hclen; i++) cl[ORDER[i]] = bits(3);
      const clt = table(cl);
      const lens = [];
      while (lens.length < hlit + hdist) {
        const s = decode(clt);
        if (s < 16) lens.push(s);
        else if (s === 16) { if (!lens.length) throw new Error('bad lengths'); const p = lens[lens.length - 1]; for (let r = 3 + bits(2); r > 0; r--) lens.push(p); }
        else if (s === 17) for (let r = 3 + bits(3); r > 0; r--) lens.push(0);
        else for (let r = 11 + bits(7); r > 0; r--) lens.push(0);
      }
      lit = table(lens.slice(0, hlit)); dist = table(lens.slice(hlit, hlit + hdist));
    } else throw new Error('bad block type');
    for (;;) {
      const s = decode(lit);
      if (s < 256) { grow(1); out[outLen++] = s; }
      else if (s === 256) break;
      else {
        const li = s - 257; if (li >= 29) throw new Error('bad length');
        const len = LB[li] + bits(LE[li]);
        const di = decode(dist); if (di >= 30) throw new Error('bad distance');
        const d = DB[di] + bits(DE[di]);
        if (d > outLen) throw new Error('distance too far');
        grow(len);
        for (let k = 0; k < len; k++, outLen++) out[outLen] = out[outLen - d];
      }
    }
  }
  return out.subarray(0, outLen);
}
/** The files inside a zip archive whose names match `want`, as {name: bytes}. */
function unzip(u8, want) {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let eocd = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('not a zip file');
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const files = {};
  for (let k = 0; k < count; k++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true);
    const nlen = dv.getUint16(p + 28, true), elen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
    const name = utf8(u8.subarray(p + 46, p + 46 + nlen));
    p += 46 + nlen + elen + clen;
    if (!want.test(name)) continue;
    const start = off + 30 + dv.getUint16(off + 26, true) + dv.getUint16(off + 28, true);
    const raw = u8.subarray(start, start + csize);
    files[name] = method === 0 ? raw : method === 8 ? inflateRaw(raw) : null;
  }
  return files;
}
const xmlText = (xml, para) => String(xml)
  .replace(para, '\n').replace(/<w:tab\/>|<a:tab\/>/g, '\t').replace(/<w:br[^>]*\/>|<a:br[^>]*\/>/g, '\n')
  .replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&amp;/g, '&');
const byNumber = (a, b) => (Number((a.match(/(\d+)\.xml$/) || [])[1]) || 0) - (Number((b.match(/(\d+)\.xml$/) || [])[1]) || 0);
/** Text of a Word (.docx), PowerPoint (.pptx) or Excel (.xlsx) file. Word headers come first: they hold the letterhead. */
function officeText(u8, kind) {
  if (kind === 'docx') {
    const f = unzip(u8, /^word\/(document|header\d*|footnotes)\.xml$/);
    const heads = Object.keys(f).filter((n) => /header/.test(n)).sort(byNumber).map((n) => xmlText(utf8(f[n]), /<\/w:p>/g));
    return { text: cleanText([...heads, f['word/document.xml'] ? xmlText(utf8(f['word/document.xml']), /<\/w:p>/g) : '', f['word/footnotes.xml'] ? xmlText(utf8(f['word/footnotes.xml']), /<\/w:p>/g) : ''].join('\n')),
             letterhead: cleanText(heads.join('\n')) };
  }
  if (kind === 'pptx') {
    const f = unzip(u8, /^ppt\/slides\/slide\d+\.xml$/);
    return { text: cleanText(Object.keys(f).sort(byNumber).map((n, i) => `[شريحة ${i + 1}]\n` + xmlText(utf8(f[n]), /<\/a:p>/g)).join('\n')) };
  }
  const f = unzip(u8, /^xl\/(sharedStrings|worksheets\/sheet\d+)\.xml$/);
  const shared = f['xl/sharedStrings.xml'] ? (utf8(f['xl/sharedStrings.xml']).match(/<si>[\s\S]*?<\/si>/g) || []).map((s) => xmlText(s, /$^/g).trim()) : [];
  const rows = [];
  for (const n of Object.keys(f).filter((x) => /worksheets/.test(x)).sort(byNumber)) {
    for (const row of utf8(f[n]).match(/<row[\s\S]*?<\/row>/g) || []) {
      const cells = (row.match(/<c [^>]*?(\/>|>[\s\S]*?<\/c>)/g) || []).map((c) => {
        const v = (c.match(/<v>([\s\S]*?)<\/v>/) || [])[1], t = (c.match(/ t="(\w+)"/) || [])[1];
        if (t === 's' && v != null) return shared[Number(v)] ?? '';
        if (t === 'inlineStr') return xmlText(c, /$^/g).trim();
        return v ?? '';
      }).filter((x) => x !== '');
      if (cells.length) rows.push(cells.join(' | '));
    }
  }
  return { text: cleanText(rows.join('\n')) };
}
/** What kind of file the tracker can read, from its name and content type. */
function fileKind(name, type) {
  const ext = (String(name).toLowerCase().match(/\.([a-z0-9]+)$/) || [])[1] || '';
  const t = String(type).toLowerCase();
  if (ext === 'pdf' || t.includes('pdf')) return 'pdf';
  if (ext === 'docx' || t.includes('wordprocessingml')) return 'docx';
  if (ext === 'pptx' || t.includes('presentationml')) return 'pptx';
  if (ext === 'xlsx' || t.includes('spreadsheetml')) return 'xlsx';
  if (['txt', 'csv', 'md'].includes(ext) || t.startsWith('text/plain') || t.includes('csv')) return 'text';
  if (['htm', 'html'].includes(ext) || t.includes('html')) return 'html';
  if (['png', 'jpg', 'jpeg', 'gif', 'bmp', 'tif', 'tiff', 'heic'].includes(ext) || t.startsWith('image/')) return 'image';
  if (ext === 'doc') return 'doc';
  return 'other';
}
const READ_LABEL = {
  FULL: 'قُرئ كاملاً', PARTIAL: 'قُرئت الصفحات الأولى فقط', TRIMMED: 'قُرئ جزء منه (تجاوز الحد المسموح به للنص)',
  SCANNED: 'ملف ممسوح ضوئياً (صورة) لا يمكن قراءته آلياً', IMAGE: 'صورة لا يمكن قراءتها آلياً', UNSUPPORTED: 'نوع ملف غير مدعوم',
  TOO_LARGE: 'الملف أكبر من الحد المسموح به للقراءة', FAILED: 'تعذّرت قراءة الملف', EMPTY: 'الملف فارغ',
};
