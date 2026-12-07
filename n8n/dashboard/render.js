// Builds the dashboard pages from the database query («Read tracker data»), following the approved prototype:
// a navy side menu and three views chosen by ?view= : the landing page (لوحة المتابعة), the projects list
// (المشاريع) and the review queue (قائمة المراجعة). Everything is rendered here and every control is a plain
// link or form, so the pages work even where n8n blocks scripts in webhook pages.
const D = $('Read tracker data').first().json.data || {};
const req = $('Login settings').first().json;
const Q = req.query || {};
const projects = D.projects || [];
const emails = D.emails || [];
const review = D.review || [];
const LISTS = D.lists || {};
const CSRF = $('Check login').first().json.csrf || '';
const USER = String($('Check login').first().json.user || req.username || '');
// The person's language (عربي / English, kept per sign-in): the page is built in Arabic and translated at the end (i18n.js).
const LANG = D.lang === 'en' ? 'en' : 'ar';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const day = (v) => (v ? String(v).slice(0, 10) : '—');
const avg = (a) => (a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : null);
const pct = (n, d) => (d ? (n / d) * 100 : 0);
const AR_MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const when = (v) => { if (!v) return '—'; const d = new Date(new Date(v).getTime() + 4 * 3600e3); const hh = String(d.getUTCHours()).padStart(2, '0'), mm = String(d.getUTCMinutes()).padStart(2, '0'); return `${d.getUTCDate()} ${AR_MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}، ${hh}:${mm}`; };
const href = (params) => '?' + Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '').map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');

const VIEW = ['projects', 'review', 'project', 'team', 'chat', 'feedback', 'quality'].includes(Q.view) ? Q.view : 'main';
// Result of a team change posted from this page (team page or project page), shown as a message.
const teamFlash = () => {
  let r = null;
  try { r = $('Save review').first().json.result; } catch (e) { return ''; }
  // Only for a team change (a status or details change has its own message in «بيانات المشروع»).
  if (!r || r.ok === undefined || !String((req.body || {}).team_action || '')) return '';
  // A mailbox form shows its own error beside the form (the add card or the side panel).
  if (!r.ok && r.form === 'mailbox' && !(req.body || {}).switch) return '';
  if (!r.ok) return `<div class="flash err">لم يُحفظ: ${esc(r.error || 'خطأ غير معروف')}</div>`;
  if (r.form === 'mailbox' && r.active !== undefined) return `<div class="flash ok">${r.active ? 'فُعّل صندوق البريد، وتُحتسب رسائله من داخل الشؤون القانونية من الآن.' : 'أُوقف صندوق البريد. يمكن تفعيله مرة أخرى في أي وقت.'}</div>`;
  if (r.form === 'mailbox') return '<div class="flash ok">حُفظ صندوق البريد. يُطبَّق على الرسائل التي تُقرأ من الآن.</div>';
  return `<div class="flash ok">${r.changed === false ? 'لم يتغير شيء' : 'تم الحفظ'}</div>`;
};
const NAV_ON = VIEW === 'project' ? 'projects' : VIEW;
const TODAY = String(D.today || new Date().toISOString().slice(0, 10)).slice(0, 10);
const YEAR = TODAY.slice(0, 4);

// Waiting place colours and labels, as in the prototype.
const HOLDERS = [
  ['OFFICE', 'لدى الشؤون القانونية والتشريعات', '#163F5F'],
  ['ENTITY', 'مع الجهة', '#86784E'],
  ['SECTOR', 'مع القطاع', '#9BC7CA'],
  ['STOPPED', 'موقوف', '#A08EB9'],
];
const HOLDER_NAME = Object.fromEntries([...HOLDERS.map(([k, l]) => [k, l]), ['CLOSED', 'منجز']]);
const HOLDER_SHORT = { OFFICE: 'لدى الشؤون القانونية', ENTITY: 'مع الجهة', SECTOR: 'مع القطاع', STOPPED: 'موقوف', CLOSED: 'منجز' };
const HOLDER_CHIP = { OFFICE: ['#E2E8EE', '#163F5F'], ENTITY: ['#EFEBE1', '#5C5236'], SECTOR: ['#E3F0F1', '#06626A'], STOPPED: ['#EEEAF4', '#5B4B78'], CLOSED: ['#E6EFE9', '#3C7855'] };
const chip = (h, short) => { const [bg, fg] = HOLDER_CHIP[h] || ['#EEE', '#333']; return `<span class="chip" style="background:${bg};color:${fg}">${esc((short ? HOLDER_SHORT : HOLDER_NAME)[h] || h)}</span>`; };

const open = projects.filter((p) => p.holder !== 'CLOSED');
const lastRound = (p) => (p.rounds && p.rounds.length ? p.rounds[p.rounds.length - 1] : null);
const overTarget = (r) => r && r.target != null && !r.replied && r.workingDays > r.target;
// Request kind (تشريعي / غير تشريعي, 26 Nov 2026) and the response-time targets, set per department and kind.
const KIND = { LEGISLATIVE: 'تشريعي', NON_LEGISLATIVE: 'غير تشريعي' };
const KIND_WHAT = { LEGISLATIVE: 'دراسة التشريعات', NON_LEGISLATIVE: 'طلب آراء تشريعية أو موافاة بقوانين أو مستندات' };
const KIND_SHORT = { LEGISLATIVE: 'دراسة التشريعات', NON_LEGISLATIVE: 'طلب رأي أو قوانين أو مستندات' };
const TARGET_NOTE = { NO_DEPARTMENT: 'لا يوجد مؤشر: لم تُحدَّد الإدارة المختصة', NO_KPI: 'لا يوجد مؤشر بعد لهذه الإدارة', NATURE_ASSUMED: 'نوع الطلب غير محدد، فاحتُسب مؤشر دراسة التشريعات' };
const daysWord = (n) => `${n} ${n >= 3 && n <= 10 ? 'أيام' : 'يوم'} عمل`;
const targetsText = () => {
  const byUnit = new Map();
  for (const r of LISTS.slaRules || []) { if (!byUnit.has(r.unitName)) byUnit.set(r.unitName, []); byUnit.get(r.unitName).push(r); }
  const parts = [...byUnit.entries()].map(([u, rs]) => `${u}: ${rs.map((r) => `${r.nature ? KIND_WHAT[r.nature] : 'كل الطلبات'} ${daysWord(r.days)}`).join('، و')}`);
  return (parts.length ? parts.join(' · ') + '. ' : '') + 'الإدارات الأخرى: لا يوجد مؤشر بعد.';
};
const kindHelp = (open) => `<details class="khelp"${open ? ' open' : ''}><summary>ما الفرق بين الطلب التشريعي وغير التشريعي؟</summary>
  <dl><dt>تشريعي · دراسة التشريعات</dt><dd>طُلب من المكتب دراسة مشروع أو مسودة (قانون، مرسوم، قرار، لائحة، سياسة، دليل، تعميم) أو مراجعتها أو صياغتها أو إبداء الملاحظات عليها، ولو طُلبت «المرئيات» أو «الرأي» على المشروع المرفق.</dd>
  <dt>غير تشريعي · طلب آراء تشريعية أو موافاتهم بقوانين أو مستندات</dt><dd>طُلب رأي قانوني أو تشريعي في مسألة دون مشروع للدراسة («طلب رأي»، «مدى جواز»، «الاستفسار عن»)، أو طُلب تزويدهم بنسخ من قوانين أو قرارات أو مستندات.</dd></dl>
  <p>العبرة بما طُلب من المكتب، لا بموضوع التشريع. مؤشر مدة الرد حسب الإدارة ونوع الطلب: ${esc(targetsText())}</p></details>`;
// The same explanation as a small ⓘ next to the «طابع المشروع» label: opens a short note in place.
const PEN_ICON = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M14 6l4 4"/></svg>';
const FLAG_ICON = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M5 21V4M5 4h11l-2 4 2 4H5"/></svg>';
const CARET_ICON = '<svg class="caret" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';
const kindInfo = () => `<details class="kinfo"><summary title="ما الفرق بين التشريعي وغير التشريعي؟"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/></svg><span class="sr">ما الفرق بين التشريعي وغير التشريعي؟</span></summary>
  <div class="kpop" role="note"><b>تشريعي</b>: دراسة مشروع أو مسودة تشريع أو مراجعتها أو صياغتها أو إبداء الملاحظات عليها.<br><b>غير تشريعي</b>: طلب رأي في مسألة دون مشروع، أو طلب نسخ من قوانين أو قرارات أو مستندات.<br><span>العبرة بما طُلب من المكتب، لا بموضوع التشريع.</span></div></details>`;
const unitOf = (p) => [p.officeDept || p.officeSector, p.holder === 'SECTOR' ? [p.extSector, p.extDept].filter(Boolean).join(' ← ') : null].filter(Boolean).join(' · ');

// Attachments stay in Outlook: the page lists them and links to the email there (https links only).
const safeLink = (u) => (/^https:\/\//.test(String(u || '')) ? String(u) : '');
const kb = (n) => (n == null ? '' : n >= 1048576 ? (n / 1048576).toFixed(1) + ' م.ب' : Math.max(1, Math.round(n / 1024)) + ' ك.ب');
const CLIP = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M21 12.5l-8.5 8.5a5 5 0 01-7-7L14 5.5a3.5 3.5 0 015 5L10.5 19a2 2 0 01-3-3L15 8.5"/></svg>';
const outlookBtn = (u) => (safeLink(u) ? `<a class="btn" href="${esc(safeLink(u))}" target="_blank" rel="noopener">فتح في Outlook ↗</a>` : '');
const OUTLOOK_HINT = '<p class="small" style="margin:6px 0 0">الملفات محفوظة في Outlook فقط، ويفتح الرابط لمن لديه صلاحية على صندوق البريد.</p>';
// A name that arrived as «????» is replaced by the file's own title (read from it), else by its type.
const fileName = (a) => {
  if (!UNREADABLE(a.name)) return a.name || 'ملف';
  const ext = (String(a.name || '').match(/\.([A-Za-z0-9]{2,5})$/) || [])[1];
  return a.title ? `${a.title}${ext ? ` (${ext.toUpperCase()})` : ''}` : `ملف ${ext ? ext.toUpperCase() + ' ' : ''}(لم يصل اسمه مقروءاً في البريد)`;
};
const fileList = (atts) => (Array.isArray(atts) && atts.length ? `<ul class="files">${atts.map((a) => `<li>${CLIP}<span${UNREADABLE(a.name) ? ` title="${esc(a.name)}"` : ''}>${esc(fileName(a))}</span><span class="small">${esc(kb(a.size))}</span>${readChip(a)}</li>`).join('')}</ul>` : '');

// ---------- Reading emails fully (24 Nov 2026) ----------
// Two separate signals: an email (body and chain) not read to its end is an ERROR (red, the email is held);
// a long PDF read only in part is a NOTICE about the attachment (amber), with the user's choice to read it in full.
const READ = {
  FULL: ['قُرئ كاملاً', '#E6EFE9', '#3C7855'], PARTIAL: ['الصفحات الأولى فقط', '#FFF4DB', '#6B4E00'], TRIMMED: ['قُرئ جزء منه', '#FFF4DB', '#6B4E00'],
  SCANNED: ['ممسوح ضوئياً، لم يُقرأ', '#F1EFEA', '#5A5A5A'], IMAGE: ['صورة، لم تُقرأ', '#F1EFEA', '#5A5A5A'], UNSUPPORTED: ['نوع غير مدعوم', '#F1EFEA', '#5A5A5A'],
  TOO_LARGE: ['أكبر من الحد', '#F1EFEA', '#5A5A5A'], FAILED: ['تعذّرت قراءته', '#F8E3DC', '#B4441B'], EMPTY: ['فارغ', '#F1EFEA', '#5A5A5A'],
};
// The same file sent again in a reply or a forward is listed once: same size and type. The listing keeps the most readable
// name (some mail clients send Arabic file names as «????»), the best read status, and links to the latest email.
const UNREADABLE = (n) => { const t = String(n || '').replace(/\.[A-Za-z0-9]{2,5}$/, ''); const q = (t.match(/\?/g) || []).length; return q > 0 && q >= t.replace(/\s/g, '').length / 3; };
const READ_RANK = { FULL: 9, TRIMMED: 8, PARTIAL: 7, SCANNED: 5, IMAGE: 4, UNSUPPORTED: 3, TOO_LARGE: 3, EMPTY: 2, FAILED: 1 };
function uniqueFiles(list) {
  const groups = new Map();
  for (const a of list) {
    const ext = (String(a.name || '').match(/\.([A-Za-z0-9]{2,5})$/) || [])[1];
    const key = Number(a.size) > 0 ? `${a.size}|${String(ext || a.contentType || '').toLowerCase()}` : `name|${a.name}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(a);
  }
  return [...groups.values()].map((g) => {
    const latest = g[0]; // newest email first
    const named = [...g].sort((x, y) => (String(x.name).match(/\?/g) || []).length - (String(y.name).match(/\?/g) || []).length)[0];
    const titled = g.find((x) => x.title);
    const best = [...g].sort((x, y) => (READ_RANK[y.read] || 0) - (READ_RANK[x.read] || 0))[0];
    const unreadableName = UNREADABLE(named.name);
    return { ...best, name: fileName({ ...named, title: (titled || {}).title }), unreadableName,
             webLink: latest.webLink, receivedAt: latest.receivedAt, count: g.length };
  });
}
function readChip(a) {
  const r = a && READ[a.read];
  if (!r) return '';
  return `<span class="chip" style="background:${r[1]};color:${r[2]}" title="${esc(a.note || '')}">${r[0]}${a.pages ? ` · ${a.pagesRead ?? '?'} من ${a.pages} ${a.pages > 10 ? 'صفحة' : 'صفحات'}` : ''}</span>`;
}
const pagesWord = (n) => (n === 1 ? 'صفحة واحدة' : n === 2 ? 'صفحتان' : n >= 3 && n <= 10 ? `${n} صفحات` : `${n} صفحة`);
const ICON_ERR = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v6M12 16.5v.5"/></svg>';
const ICON_DOC = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h4"/></svg>';
/** Red: the email itself was not read to its end, so it was not applied automatically. */
function readError(issues, subject) {
  const list = (Array.isArray(issues) ? issues : []).filter(Boolean);
  return `<div class="banner err" role="alert">${ICON_ERR}<div><b>لم تُقرأ الرسالة كاملة${subject ? `: ${esc(subject)}` : ''}</b>
    <p>لذلك لم تُطبَّق تلقائياً. تحقّق من الحقول مقابل الرسالة في Outlook قبل القبول.</p>${list.length ? `<ul>${list.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>` : ''}</div></div>`;
}
/** Amber: a long PDF read in part. Non-blocking; explains why and offers the two choices. */
function pdfNotice(n, action) {
  const files = (n.files || []).filter(Boolean);
  const names = files.map((f) => `«${esc(f.name)}»${f.pages ? ` (${pagesWord(f.pages)})` : ''}`).join('، ') || 'ملف PDF';
  const form = (inner) => `<form method="post" action="${esc(action)}" class="bact"><input type="hidden" name="email_id" value="${n.emailId}"><input type="hidden" name="csrf" value="${esc(CSRF)}">${inner}</form>`;
  const meta = [n.by, n.at ? when(n.at) : ''].filter(Boolean).join('، ');
  if (n.state === 'PENDING') {
    const first = files[0] || {};
    return `<div class="banner pdf" role="status">${ICON_DOC}<div><b>مرفق طويل: قُرئت ${first.pagesRead === 1 ? 'الصفحة الأولى' : (first.pagesRead || 2) === 2 ? 'أول صفحتين' : `أول ${pagesWord(first.pagesRead)}`} فقط من ${names}</b>
      <p>لا تُقرأ ملفات PDF الأطول من صفحتين تلقائياً حتى تبقى المعالجة سريعة. الرسالة نفسها قُرئت كاملة. اقرأ الملف كاملاً إن كانت بقيته قد تغيّر بيانات المشروع (النوع، الجهة، التواريخ).</p>
      ${form('<button class="btn primary" name="pdf_action" value="read">اقرأ الملف كاملاً</button><button class="btn" name="pdf_action" value="dismiss">الاكتفاء بالصفحات الأولى</button>')}
      <p class="small">تُقرأ بقية الملف في التشغيل التالي لقراءة البريد (كل 10 دقائق تقريباً)، وتتحدث البيانات هنا تلقائياً.</p></div></div>`;
  }
  if (n.state === 'REQUESTED') {
    return `<div class="banner pdf" role="status" aria-live="polite">${ICON_DOC}<div><b>جارٍ قراءة ${names} كاملاً…</b>
      <div class="prog" aria-hidden="true"><i></i></div>
      <p class="small">طُلبت${meta ? ` (${esc(meta)})` : ''}. تظهر النتيجة خلال دقائق، بعد التشغيل التالي لقراءة البريد. <a href="${esc(action)}">حدّث الصفحة</a></p></div></div>`;
  }
  if (n.state === 'DONE') {
    return `<div class="banner ok" role="status">${ICON_DOC}<div><b>قُرئ ${names} كاملاً وحُدّثت البيانات</b>${meta ? `<p class="small">${esc(meta)} · التغييرات في سجل الإجراءات</p>` : ''}</div></div>`;
  }
  if (n.state === 'DISMISSED') {
    return `<div class="banner muted">${ICON_DOC}<div><b>اكتُفي بالصفحات الأولى من ${names}</b>${meta ? `<span class="small"> · ${esc(meta)}</span>` : ''}
      ${form('<button class="btn" name="pdf_action" value="read">اقرأ الملف كاملاً</button><button class="btn link" name="pdf_action" value="reopen">تراجع</button>')}</div></div>`;
  }
  return '';
}
// Result of a status change or a PDF choice posted from this page.
const actionFlash = () => {
  let r = null;
  try { r = $('Save review').first().json.result; } catch (e) { return ''; }
  if (!r || r.ok === undefined || (r.pdfAction === undefined && r.status === undefined && r.changed === undefined)) return '';
  if (!r.ok) return `<div class="flash err">لم يُحفظ: ${esc(r.error || 'خطأ غير معروف')}</div>`;
  if (r.pdfAction) return `<div class="flash ok">${r.pdfReview === 'REQUESTED' ? 'سيُقرأ الملف كاملاً في التشغيل التالي لقراءة البريد' : r.pdfReview === 'DISMISSED' ? 'تم الاكتفاء بالصفحات الأولى' : 'أُعيد الملف إلى انتظار قرارك'}</div>`;
  return '';
};

// ---------- Chat assistant (المساعد الذكي), on every page ----------
// A floating button that opens the panel (a <details>, so it works without scripts). Each question is a
// form post to the same page; «Ask DeepSeek» answers from the dashboard data only (no confidential projects).
// Saved conversations («المحادثات», tracker_chat): the current one and the list, kept 30 days after the last message.
let CHAT = { conversations: [], current: null, retentionDays: 30 };
try { CHAT = { ...CHAT, ...($('Chat history').first().json.chat || {}) }; } catch (e) { /* older workflow without saved chats */ }
let CHAT_PREP = null;
try { CHAT_PREP = $('Prepare chat').first().json; } catch (e) { CHAT_PREP = null; }
const chatRefs = new Set(projects.map((p) => p.ref));
const chatLink = (text) => esc(text).replace(/[؀-ۿA-Za-z]{1,3}-\d{4}-\d{3,5}/g, (m) => (chatRefs.has(m) ? `<a href="${href({ view: 'project', ref: m })}">${m}</a>` : m));
// The data the assistant answers from, said once in the chat's header (not under every answer).
const chatSrcText = `من بيانات اللوحة حتى ${when(D.generatedAt)} · المشاريع السرية غير مشمولة`;
let ASK_REJECTED = false;
try { ASK_REJECTED = !!$('Check login').first().json.askRejected; } catch (e) { ASK_REJECTED = false; }
// Said in the conversation when a question arrived without the page's current csrf value (an old page or tab).
const askRejectedBubble = () => (ASK_REJECTED ? '<div class="cm bot fail" role="alert"><div>لم يُرسل سؤالك لأن الصفحة قديمة. أعد تحميل الصفحة ثم اطرح السؤال مرة أخرى.</div></div>' : '');
let CHAT_ACTION = '';
try { CHAT_ACTION = String($('Check login').first().json.chatAction || ''); } catch (e) { CHAT_ACTION = ''; }
const THUMB_UP = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M7 10v11H3V10zM7 10l4-8a3 3 0 0 1 3 3v4h6a2 2 0 0 1 2 2.3l-1.4 8A2 2 0 0 1 18.6 21H7"/></svg>';
const THUMB_DOWN = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true" style="transform:rotate(180deg)"><path d="M7 10v11H3V10zM7 10l4-8a3 3 0 0 1 3 3v4h6a2 2 0 0 1 2 2.3l-1.4 8A2 2 0 0 1 18.6 21H7"/></svg>';
// The bubbles of a conversation (newest last). Each answer: its project link when it names exactly one project and
// 👍/👎 (for the agent quality tracker); a failed one: «إعادة المحاولة»; the latest answer: its follow-up questions.
// ctx: { cur, action, extra } — the conversation, where its forms post, and hidden fields to keep (the panel's size).
function chatBubbles(messages, ctx = {}) {
  const bubble = (who, html, extra) => `<div class="cm ${who}"><div>${html}${extra || ''}</div></div>`;
  const out = [bubble('bot', 'مرحباً، أنا المساعد الذكي لمتتبع المشاريع. اسألني عن حالة أي مشروع برقم المرجع أو بالعنوان أو بالجهة.')];
  const cur = ctx.cur;
  const base = (extra) => `<input type="hidden" name="csrf" value="${esc(CSRF)}">${cur ? `<input type="hidden" name="conv" value="${cur.id}">` : ''}${ctx.extra || ''}${extra || ''}`;
  messages.forEach((t, i) => {
    const last = i === messages.length - 1;
    out.push(bubble('me', esc(t.q)));
    if (t.failed) {
      const retry = cur && t.id ? `<form method="post" action="${ctx.action}" class="cretry">${chatHidden(cur, true)}${ctx.extra || ''}<input type="hidden" name="retry" value="${t.id}"><button name="ask" value="${esc(t.q)}">إعادة المحاولة</button></form>` : '';
      out.push(bubble('bot fail', chatLink(t.a), retry));
      return;
    }
    const found = [...new Set((String(t.a).match(/[؀-ۿA-Za-z]{1,3}-\d{4}-\d{3,5}/g) || []).filter((r) => chatRefs.has(r)))];
    const go = found.length === 1 ? `<a class="cgo" href="${href({ view: 'project', ref: found[0] })}">فتح صفحة المشروع ‹</a>` : '';
    const rate = cur && t.id ? `<form method="post" action="${ctx.action}" class="crate" aria-label="هل كانت الإجابة مفيدة؟">${base(`<input type="hidden" name="chat_action" value="rate"><input type="hidden" name="message" value="${t.id}">`)}<button name="rating" value="${t.rating === 1 ? 0 : 1}" aria-pressed="${t.rating === 1}" title="إجابة مفيدة">${THUMB_UP}<span class="sr">إجابة مفيدة</span></button><button name="rating" value="${t.rating === -1 ? 0 : -1}" aria-pressed="${t.rating === -1}" title="إجابة غير مفيدة">${THUMB_DOWN}<span class="sr">إجابة غير مفيدة</span></button>${t.rating ? `<span class="small">${t.rating === 1 ? 'شكراً لتقييمك' : 'شكراً، سنحسّن الإجابات'}</span>` : ''}</form>` : '';
    const follow = last && cur && (t.suggestions || []).length ? `<form method="post" action="${ctx.action}" class="cfollow" aria-label="أسئلة متابعة مقترحة">${chatHidden(cur, true)}${ctx.extra || ''}${t.suggestions.map((q) => `<button name="ask" value="${esc(q)}">${esc(q)}</button>`).join('')}</form>` : '';
    out.push(bubble('bot', chatLink(t.a), (go || rate ? `<div class="cact">${go}${rate}</div>` : '') + follow));
  });
  return out;
}
// Hidden fields of a question: the conversation it continues and its last turns for the model's context.
function chatHidden(cur) {
  const turns = cur ? (cur.messages || []).filter((t) => !t.failed).slice(-3).map(({ q, a }) => ({ q, a })) : [];
  return `<input type="hidden" name="csrf" value="${esc(CSRF)}"><input type="hidden" name="hist" value="${esc(JSON.stringify(turns))}">${cur ? `<input type="hidden" name="conv" value="${cur.id}">` : ''}`;
}
const chatSuggestions = () => {
  const openP = projects.filter((p) => p.holder !== 'CLOSED');
  const topEntity = Object.entries(openP.reduce((m, p) => { if (p.entity) m[p.entity] = (m[p.entity] || 0) + 1; return m; }, {})).sort((a, b) => b[1] - a[1])[0];
  return { first: openP[0], list: [openP[0] ? `ما حالة ${openP[0].ref}؟` : null, 'ما المشاريع المتأخرة؟', 'كم مشروعاً مع الجهات؟', topEntity ? `مشاريع ${topEntity[0]}` : null].filter(Boolean) };
};

// ---------- Chat assistant (المساعد الذكي), on every page ----------
// A floating button that opens the panel (a <details>, so it works without scripts). Each question is a form post to
// the same page; «Ask DeepSeek» answers from the dashboard data only (no confidential projects). The panel continues
// the conversation it started; every conversation is also on the «المحادثات» page.
function chatPanel() {
  const req0 = $('Login settings').first().json;
  const fromPanel = String((typeof req0.body === 'object' && req0.body && req0.body.from) || '') === 'panel';
  const asked = !!(CHAT_PREP && CHAT_PREP.asked) || (CHAT_ACTION === 'rate' && fromPanel) || (ASK_REJECTED && fromPanel);
  // The panel shows the conversation just continued (or rated); a page opened by a link starts a new one.
  const cur = asked ? CHAT.current : null;
  const keep = Object.fromEntries(Object.entries(Q).filter(([k]) => !['logout', 'ask'].includes(k)));
  const action = href(keep);
  const hidden = chatHidden(cur);
  const { first, list: sugg } = chatSuggestions();
  const big = !!(CHAT_PREP && CHAT_PREP.big);
  const extra = `<input type="hidden" name="from" value="panel">${big ? '<input type="hidden" name="big" value="1">' : ''}`;
  const msgs = chatBubbles(cur ? cur.messages || [] : [], { cur, action, extra });
  return `<details class="chat"${asked ? ' open' : ''}><summary aria-label="المساعد الذكي"><span class="cbtn"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M4 5h16v11H9l-5 4z"/></svg>اسأل عن مشروع</span><span class="cx" aria-hidden="true">×</span></summary>
  <section class="cpanel" aria-label="المساعد الذكي"><header><div class="ct">${esc(cur ? cur.title : 'اسأل عن أي مشروع')}</div><div class="cs" title="${esc(chatSrcText)}">من بيانات اللوحة فقط · <a href="${href({ view: 'chat', conv: cur ? cur.id : '' })}" style="color:#fff">كل المحادثات</a></div>
    <label for="cbig" class="cbig" title="تكبير المحادثة أو تصغيرها"><span class="on-small"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7"/></svg><span class="sr">تكبير المحادثة</span></span><span class="on-big"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M20 10h-6V4M4 14h6v6M14 10l7-7M10 14l-7 7"/></svg><span class="sr">تصغير المحادثة</span></span></label></header>
    <div class="cmsgs" aria-live="polite">${askRejectedBubble()}${msgs.reverse().join('')}</div>
    ${cur ? '' : `<form class="csugg" method="post" action="${action}">${hidden}${extra}${sugg.map((q) => `<button name="ask" value="${esc(q)}">${esc(q)}</button>`).join('')}</form>`}
    <form class="cform" method="post" action="${action}">${hidden}<input type="hidden" name="from" value="panel"><input type="checkbox" id="cbig" name="big" value="1" class="cbig-t"${big ? ' checked' : ''}><label><span class="sr">سؤالك</span><input name="ask" required maxlength="500" autocomplete="off" placeholder="مثال: ${esc(first ? `ما حالة ${first.ref}؟` : 'ما المشاريع المتأخرة؟')}"${asked ? ' autofocus' : ''}></label><button type="submit">إرسال</button></form>
    ${cur ? `<form method="get" action="?" class="cnew">${Object.entries(keep).map(([k, v]) => `<input type="hidden" name="${esc(k)}" value="${esc(v)}">`).join('')}<button>محادثة جديدة</button></form>` : ''}
  </section></details>`;
}

// ---------- المحادثات: saved conversations, a page of the side menu ----------
function chatView() {
  const list = CHAT.conversations || [];
  const cur = CHAT.current;
  const DAY = 864e5;
  const now = Date.parse(D.generatedAt || new Date().toISOString());
  const localDay = (v) => Math.floor(((typeof v === 'number' ? v : Date.parse(v)) + 4 * 3600e3) / DAY);
  const groupOf = (c) => { const d = localDay(now) - localDay(c.updatedAt); return d <= 0 ? 'اليوم' : d === 1 ? 'أمس' : d < 7 ? 'آخر 7 أيام' : 'أقدم (تُحذف بعد 30 يوماً)'; };
  const groups = new Map();
  for (const c of list) { const g = groupOf(c); if (!groups.has(g)) groups.set(g, []); groups.get(g).push(c); }
  const left = (c) => Math.max(0, (CHAT.retentionDays || 30) - Math.floor((now - Date.parse(c.updatedAt)) / DAY));
  const TRASH = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/></svg>';
  const items = [...groups.entries()].map(([g, cs]) => `<div class="cvg">${esc(g)}</div>${cs.map((c) => `<div class="cvrow"><a class="cvi${cur && cur.id === c.id ? ' on' : ''}" href="${href({ view: 'chat', conv: c.id })}"${cur && cur.id === c.id ? ' aria-current="page"' : ''}><span class="cvt">${esc(c.title)}</span><span class="small">${c.count} ${c.count === 1 ? 'سؤال' : c.count === 2 ? 'سؤالان' : c.count <= 10 ? 'أسئلة' : 'سؤالاً'} · ${esc(when(c.updatedAt))}${left(c) <= 5 ? ` · تُحذف بعد ${left(c)} ${left(c) === 1 ? 'يوم' : 'أيام'}` : ''}</span></a><a class="cvdel" href="${href({ view: 'chat', conv: c.id, del: 1 })}" title="حذف المحادثة" aria-label="حذف «${esc(c.title)}»">${TRASH}</a></div>`).join('')}`).join('')
    || '<p class="empty" style="padding:12px">لا توجد محادثات محفوظة بعد. اطرح سؤالاً لبدء محادثة.</p>';
  const side = `<aside class="card cvlist" aria-label="المحادثات المحفوظة"><a class="btn primary" style="justify-content:center" href="${href({ view: 'chat' })}">+ محادثة جديدة</a>
    <p class="small" style="margin:10px 0 4px">تُحفظ المحادثات ${CHAT.retentionDays || 30} يوماً من آخر رسالة، وتُسمّى تلقائياً من موضوعها.</p><div class="cvscroll">${items}</div></aside>`;
  const action = href({ view: 'chat', conv: cur ? cur.id : '' });
  const hidden = chatHidden(cur);
  const { first, list: sugg } = chatSuggestions();
  const asking = cur && String(Q.del || '') === '1';
  const msgs = chatBubbles(cur ? cur.messages || [] : [], { cur, action, extra: '' });
  const confirmDel = asking ? `<div class="cvconfirm" role="alert"><strong>حذف «${esc(cur.title)}» نهائياً؟</strong> <span class="small">لا يمكن التراجع عن الحذف.</span>
      <form method="post" action="${href({ view: 'chat' })}"><input type="hidden" name="csrf" value="${esc(CSRF)}"><input type="hidden" name="conv" value="${cur.id}"><input type="hidden" name="chat_action" value="delete"><button class="btn danger" autofocus>نعم، احذف</button></form>
      <a class="btn" href="${href({ view: 'chat', conv: cur.id })}">إلغاء</a></div>` : '';
  // ⋯ menu: rename and delete, out of the way of the conversation.
  const manage = cur ? `<details class="cvmenu"><summary title="خيارات المحادثة"><svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg><span class="sr">خيارات المحادثة</span></summary>
      <div class="cvmenu-box"><form method="post" action="${action}"><input type="hidden" name="csrf" value="${esc(CSRF)}"><input type="hidden" name="conv" value="${cur.id}"><input type="hidden" name="chat_action" value="rename">
        <label>إعادة التسمية<input name="title" maxlength="80" required value="${esc(cur.title)}"></label><button class="btn primary">حفظ الاسم</button></form>
      <p class="small">${cur.titleSource === 'USER' ? 'سمّيتها بنفسك، فلن يتغير الاسم تلقائياً.' : 'سُمّيت تلقائياً من موضوعها.'}</p>
      <a class="btn danger" href="${href({ view: 'chat', conv: cur.id, del: 1 })}">${TRASH}<span>حذف المحادثة</span></a></div></details>` : '';
  const main = `<section class="card cvmain" aria-label="${esc(cur ? cur.title : 'محادثة جديدة')}"><div class="cvhead"><div class="cvhead-t"><h2 class="h2">${esc(cur ? cur.title : 'محادثة جديدة')}</h2>
      <p class="sub">للاطلاع دون تعديل · ${esc(chatSrcText)}</p></div>${manage}</div>${confirmDel}
    <div class="cmsgs cvmsgs" aria-live="polite">${askRejectedBubble()}${msgs.reverse().join('')}</div>
    ${cur ? '' : `<form class="csugg" method="post" action="${action}">${hidden}${sugg.map((q) => `<button name="ask" value="${esc(q)}">${esc(q)}</button>`).join('')}</form>`}
    <form class="cform" method="post" action="${action}">${hidden}<label><span class="sr">سؤالك</span><input name="ask" required maxlength="500" autocomplete="off" placeholder="مثال: ${esc(first ? `ما حالة ${first.ref}؟` : 'ما المشاريع المتأخرة؟')}"${CHAT_PREP && CHAT_PREP.asked ? ' autofocus' : ''}></label><button type="submit">إرسال</button></form></section>`;
  return page('المحادثات', `<div class="head"><div><h1>المحادثات</h1><p class="sub">أسئلتك للمساعد الذكي وإجاباته، محفوظة ${CHAT.retentionDays || 30} يوماً من آخر رسالة</p></div></div><div class="cvwrap">${side}${main}</div>`);
}

// ---------- Testers' feedback (7 Dec 2026): «إرسال ملاحظة» on every page, triaged on «متابعة الملاحظات» ----------
// About the app itself. Not the chat's 👍/👎 (rates the assistant's answers) nor the agent quality tracker (extraction accuracy).
// The page the feedback is sent from, with its filters and project, is recorded by itself. Stored in the Feedback table.
const FEEDBACK = D.feedback || [];
const FB_OPEN = FEEDBACK.filter((f) => f.status !== 'DONE').length;
const FB_KIND = { PROBLEM: 'مشكلة', SUGGESTION: 'اقتراح' };
const FB_PRIORITY = { HIGH: ['عالي', '#F8E3DC', '#B4441B'], MEDIUM: ['متوسط', '#FFF4DB', '#6B4E00'], LOW: ['منخفض', '#F1EFEA', '#5A5A5A'] };
const FB_STATUS = { NEW: ['جديدة', '#E2E8EE', '#163F5F'], IN_PROGRESS: ['قيد المعالجة', '#FFF4DB', '#6B4E00'], DONE: ['عولجت', '#E6EFE9', '#3C7855'] };
const fbChip = (map, k) => { const [l, bg, fg] = map[k] || [k, '#EEE', '#333']; return `<span class="chip" style="background:${bg};color:${fg}">${esc(l)}</span>`; };
// The user-testing checklist (user-testing-feedback.xlsx, «قائمة الاختبار»): [section, [no, what is tested]...].
const TEST_CHECKS = [
  ['لوحة المتابعة ومؤشرات الأداء', [[1, 'تظهر الأرقام الرئيسية في الصفحة الرئيسية بشكل صحيح وواضح'], [2, 'مؤشرات الأداء تظهر لكل إدارة على حدة'], [3, 'مستهدف التشريعات المحلية: تشريعي = 20 يوم عمل، غير تشريعي = 5 أيام عمل'], [4, 'يظهر «متوسط» أيام الإنجاز بشكل صحيح'], [5, 'حالة الانتظار «لدى الشؤون القانونية والتشريعات» تُفصَّل حسب القطاع والإدارة']]],
  ['قائمة المشاريع وصفحة المشروع', [[6, 'البحث والتصفية في قائمة المشاريع يعملان'], [7, 'التواريخ مأخوذة بشكل صحيح من سلسلة البريد'], [8, 'الجولات (المراسلات المتتابعة) تظهر بالترتيب الصحيح'], [9, 'نوع الطلب (تشريعي / غير تشريعي) صحيح ويظهر سبب التصنيف'], [10, 'شرح الفرق بين تشريعي وغير تشريعي واضح في الصفحة'], [11, 'قاعدة «منجز» تُطبَّق بشكل صحيح'], [12, 'تغيير حالة المشروع يعمل ويُسجَّل في سجل التغييرات'], [13, 'تعديل بيانات المشروع يعمل ويُحفظ بشكل صحيح']]],
  ['قائمة المراجعة', [[14, 'المشاريع التي تحتاج مراجعة تظهر في القائمة'], [15, 'درجة الثقة تظهر لكل حقل'], [16, 'اعتماد البيانات أو تصحيحها من صفحة المراجعة يعمل']]],
  ['المرفقات', [[17, 'المرفقات تظهر بعناوين واضحة ودون تكرار'], [18, 'محتوى المرفقات مقروء ومستخدم في بيانات المشروع'], [19, 'خيار التعامل مع ملفات PDF الطويلة يظهر ويعمل'], [20, 'تظهر رسالة تنبيه عندما لا يُقرأ المرفق بالكامل'], [21, 'إعادة المحاولة التلقائية للرسائل التي تعذّرت قراءتها تعمل']]],
  ['فريق العمل', [[22, 'صفحة «من يعمل على ماذا» تُظهر الأشخاص ومشاريعهم بشكل صحيح'], [23, 'ربط أعضاء الفريق بالمشاريع الحالية يعمل'], [24, 'تبويب صناديق البريد المشتركة: الإضافة والتعديل من اللوحة يعملان']]],
  ['المساعد الذكي (المحادثة)', [[25, 'توسيع نافذة المحادثة يعمل'], [26, 'صفحة المحادثة الكاملة تعمل'], [27, 'سجل المحادثات السابقة محفوظ ويظهر بأسماء واضحة'], [28, 'زر إعادة المحاولة يعمل عند فشل الرد'], [29, 'الأسئلة المقترحة مفيدة وتعمل'], [30, 'تقييم الرد (👍 / 👎) يعمل'], [31, 'إجابات المساعد صحيحة ومفيدة']]],
  ['الجوال', [[32, 'اللوحة تظهر بشكل جيد على الجوال'], [33, 'صفحة المشروع والمحادثة سهلة الاستخدام على الجوال']]],
];
const CHECK_TEXT = Object.fromEntries(TEST_CHECKS.flatMap(([, items]) => items.map(([n, t]) => [n, t])));
// What was posted in this request (a feedback form), and the database's answer.
const FB_BODY = typeof req.body === 'object' && req.body ? req.body : {};
// The IT service desk (ITSD) email: which kinds go by themselves («Login settings»: itsdEmail, itsdKinds), and the result of this request's email.
const ITSD_ON = String(req.itsdEmail || '').trim() !== '';
const ITSD_KINDS = String(req.itsdKinds || 'PROBLEM').toUpperCase().split(/[,;\s]+/).filter(Boolean);
const ITSD_RESULT = (() => { try { return $('Record ITSD').first().json.itsd || null; } catch (e) { return null; } })();
const itsdLine = (f) => f.itsdStatus === 'SENT' ? `<span class="itsd ok">أُرسلت إلى ITSD</span>` : f.itsdStatus === 'FAILED' ? `<span class="itsd err">لم تُرسل إلى ITSD</span>` : '';
const FB_RESULT = (() => { try { const r = $('Save review').first().json.result; return r && r.form === 'feedback' ? r : null; } catch (e) { return null; } })();
// The page the tester is on, in words, with its filters (recorded with the feedback).
function feedbackPageOf() {
  const holderName = { OPEN: 'المفتوحة', CLOSED: 'المنجزة', OVER: 'المتجاوزة للمؤشر', ...HOLDER_NAME };
  const typeName = (c) => ((LISTS.types || []).find((t) => t.code === c) || {}).name || c;
  const deptName = (c) => ((LISTS.departments || []).find((t) => t.code === c) || {}).name || c;
  if (VIEW === 'projects') {
    const f = [Q.q && `بحث: ${Q.q}`, Q.type && `النوع: ${typeName(Q.type)}`, Q.dept && `الإدارة: ${deptName(Q.dept)}`, Q.ent && `الجهة: ${Q.ent}`, Q.h && Q.h !== 'ALL' && `الحالة: ${holderName[Q.h] || Q.h}`].filter(Boolean);
    return { name: 'قائمة المشاريع', detail: f.length ? 'تصفية: ' + f.join('، ') : '' };
  }
  if (VIEW === 'project') return { name: 'صفحة المشروع', detail: String(Q.ref || ''), ref: String(Q.ref || '') };
  if (VIEW === 'review') return { name: 'قائمة المراجعة', detail: Q.id ? `رسالة #${Q.id}` : '' };
  if (VIEW === 'team') return { name: 'فريق العمل', detail: Q.tab === 'mailboxes' ? 'صناديق البريد المشتركة' : 'الأعضاء' };
  if (VIEW === 'chat') return { name: 'المحادثات', detail: '' };
  if (VIEW === 'feedback') return { name: 'متابعة الملاحظات', detail: '' };
  if (VIEW === 'quality') return { name: 'جودة الوكيل', detail: Q_RANGES.some(([k]) => k === Q.qr) ? Q_RANGES.find(([k]) => k === Q.qr)[1] : 'آخر 30 يوماً' };
  return { name: 'لوحة المتابعة', detail: '' };
}
// The current page's address without the feedback panel's own parameters, to return to it and to open it again later.
const FB_HERE = Object.fromEntries(Object.entries(Q).filter(([k]) => !['fbsend', 'logout'].includes(k)));
const FB_SEND_HREF = href({ ...FB_HERE, fbsend: 1 });
function feedbackFlash() {
  const r = FB_RESULT;
  if (!r) return '';
  const it = ITSD_RESULT && ITSD_RESULT.id === r.id ? ITSD_RESULT : null;
  const itsdFail = it && !it.sent ? `<div class="flash err" role="alert">لم تُرسل الملاحظة #${esc(r.id)} إلى ITSD: ${esc(it.error || 'خطأ غير معروف')}. الملاحظة محفوظة، ويمكن إعادة الإرسال من <a href="${href({ view: 'feedback', f: 'all', fb: r.id })}">صفحتها</a>.</div>` : '';
  if (r.action === 'new' && r.ok) return `<div class="flash ok" role="status">أُرسلت ملاحظتك (#${esc(r.id)})${it && it.sent ? '، وأُبلغ بها مكتب خدمة تقنية المعلومات (ITSD)' : ''}، شكراً لك. تتابع حالتها في <a href="${href({ view: 'feedback', f: 'mine' })}">متابعة الملاحظات</a>.</div>${itsdFail}`;
  if (r.action === 'itsd' && r.ok) return it && it.sent ? `<div class="flash ok" role="status">أُرسلت الملاحظة #${esc(r.id)} إلى ITSD (${esc(it.to || '')})</div>` : itsdFail;
  if (r.action === 'update' && r.ok) return `<div class="flash ok" role="status">${r.changed ? `حُفظت الملاحظة #${esc(r.id)}${r.status ? `، وحالتها الآن «${esc((FB_STATUS[r.status] || [r.status])[0])}»` : ''}` : 'لم يتغير شيء'}</div>`;
  return ''; // errors show inside the open panel, with what was typed
}
/** «إرسال ملاحظة»: a side panel over whatever page the tester is on (the same panel as the project page's edits). */
function feedbackSendDrawer() {
  const failed = FB_RESULT && !FB_RESULT.ok && FB_RESULT.action === 'new';
  if (String(Q.fbsend || '') !== '1' && !failed) return '';
  const sent = failed ? FB_BODY : {};
  const pg = failed ? { name: String(sent.page || ''), detail: '', ref: String(sent.projectRef || '') } : feedbackPageOf();
  const pageText = failed ? String(sent.page || '') : pg.name + (pg.detail ? ' · ' + pg.detail : '');
  const back = href(FB_HERE) === '?' ? '?' : href(FB_HERE);
  const kind = String(sent.kind || 'PROBLEM'), prio = String(sent.priority || 'MEDIUM'), check = String(sent.checkNo || '');
  const seg = (name, items, cur) => `<div class="seg">${items.map(([v, l]) => `<label><input type="radio" name="${name}" value="${v}"${v === cur ? ' checked' : ''} required><span>${l}</span></label>`).join('')}</div>`;
  const checks = TEST_CHECKS.map(([sec, items]) => `<optgroup label="${esc(sec)}">${items.map(([n, t]) => `<option value="${n}"${String(n) === check ? ' selected' : ''}>${n} · ${esc(t)}</option>`).join('')}</optgroup>`).join('');
  const DOC = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/></svg>';
  return `<div class="dov"><a class="dov-bg" href="${esc(back)}" aria-label="إغلاق" tabindex="-1"></a>
    <aside class="drawer" role="dialog" aria-modal="true" aria-labelledby="fbtitle"><form id="fbform" method="post" enctype="multipart/form-data" action="${esc(back)}">
      <input type="hidden" name="csrf" value="${esc(CSRF)}"><input type="hidden" name="feedback_action" value="new">
      <input type="hidden" name="page" value="${esc(pageText)}"><input type="hidden" name="url" value="${esc(failed ? sent.url || '' : back)}"><input type="hidden" name="projectRef" value="${esc(pg.ref || '')}"><input type="hidden" name="shot" value="">
      <header><div><div class="dt" id="fbtitle">إرسال ملاحظة</div><div class="small">تُحفظ في صفحة «متابعة الملاحظات»، وفيها تتابع حالتها والرد عليها</div></div><a class="dx" href="${esc(back)}" aria-label="إغلاق">×</a></header>
      <div class="dbody fbform">${failed ? `<div class="flash err" role="alert">لم تُرسل: ${esc(FB_RESULT.error || 'خطأ غير معروف')}${sent.shot || sent.shot_file ? '. أرفق لقطة الشاشة مرة أخرى' : ''}</div>` : ''}
        <div><div class="flabel">الصفحة <span class="small">(تُسجَّل تلقائياً)</span></div><div class="fbpage">${DOC}<span>${esc(pageText)}</span></div></div>
        <fieldset><legend class="flabel">النوع</legend>${seg('kind', [['PROBLEM', 'مشكلة'], ['SUGGESTION', 'اقتراح']], kind)}</fieldset>
        <fieldset><legend class="flabel">الأولوية</legend>${seg('priority', [['HIGH', 'عالي'], ['MEDIUM', 'متوسط'], ['LOW', 'منخفض']], prio)}</fieldset>
        <label class="field">ما الذي حدث أو ما اقتراحك؟<textarea class="ta" name="comment" required minlength="3" maxlength="4000" autofocus placeholder="مثال: ضغطت «تطبيق» ولم تتغير القائمة">${esc(sent.comment || '')}</textarea></label>
        ${ITSD_ON ? `<p class="fbhint">${ITSD_KINDS.includes('PROBLEM') && ITSD_KINDS.includes('SUGGESTION') ? 'تُرسل الملاحظة أيضاً' : ITSD_KINDS.includes('SUGGESTION') ? 'يُرسل «اقتراح» أيضاً' : 'تُرسل «مشكلة» أيضاً'} إلى مكتب خدمة تقنية المعلومات (ITSD) بالبريد، مع لقطة الشاشة.</p>` : ''}
        <label class="field">بند من قائمة الاختبار (اختياري)<select name="checkNo"><option value="">— بلا بند —</option>${checks}</select></label>
        <div><div class="flabel">لقطة شاشة (اختيارية)</div>
          <label class="drop"><input type="file" name="shot_file" accept="image/png,image/jpeg,image/webp"><span class="dropt">اسحب الصورة هنا أو الصقها (Ctrl+V)، أو <u>اختر ملفاً</u></span><span class="fbmeta">PNG أو JPG حتى 5 ميغابايت</span></label>
          <div class="thumb" hidden><img alt="معاينة لقطة الشاشة"><span class="tn"></span><button type="button" class="btn link fbrm">إزالة</button></div>
          <div class="fberr flash err" role="alert" hidden></div></div>
      </div>
      <footer><button class="btn primary">إرسال الملاحظة</button><a class="btn" href="${esc(back)}">إلغاء</a></footer></form></aside></div>`;
}
// Progressive enhancement for the send panel: a chosen, dropped or pasted screenshot is shrunk (at most 1600 px wide)
// and sent as a data URL; without scripts the file itself is sent.
const FB_SCRIPT = `(function(){var f=document.getElementById('fbform');if(!f)return;
f.classList.add('fbjs');var fi=f.querySelector('input[type=file]'),hid=f.elements.shot,th=f.querySelector('.thumb'),drop=f.querySelector('.drop'),er=f.querySelector('.fberr');
function err(t){er.textContent=t;er.hidden=!t;}
function clear(){hid.value='';fi.value='';th.hidden=true;drop.hidden=false;err('');}
function take(file){err('');if(!file)return;if(!/^image\\/(png|jpeg|webp)$/.test(file.type)){err('الملف ليس صورة PNG أو JPG');return;}
if(file.size>5*1024*1024){err('الصورة أكبر من 5 ميغابايت');return;}
var u=URL.createObjectURL(file),img=new Image();img.onload=function(){var s=Math.min(1,1600/img.naturalWidth),c=document.createElement('canvas');
c.width=Math.round(img.naturalWidth*s);c.height=Math.round(img.naturalHeight*s);var x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.drawImage(img,0,0,c.width,c.height);
var d=c.toDataURL('image/jpeg',0.85);hid.value=d;th.querySelector('img').src=d;th.querySelector('.tn').textContent=(file.name||'لقطة شاشة')+' · '+Math.max(1,Math.round(d.length*0.75/1024))+' ك.ب';
th.hidden=false;drop.hidden=true;URL.revokeObjectURL(u);};img.onerror=function(){err('تعذّرت قراءة الصورة');};img.src=u;}
fi.addEventListener('change',function(){take(fi.files[0]);});
f.querySelector('.fbrm').addEventListener('click',clear);
drop.addEventListener('dragover',function(e){e.preventDefault();drop.classList.add('over');});
drop.addEventListener('dragleave',function(){drop.classList.remove('over');});
drop.addEventListener('drop',function(e){e.preventDefault();drop.classList.remove('over');take(e.dataTransfer.files[0]);});
document.addEventListener('paste',function(e){var it=[].slice.call((e.clipboardData||{}).items||[]).find(function(i){return i.kind==='file'&&/^image\\//.test(i.type);});if(it){e.preventDefault();take(it.getAsFile());}});
f.addEventListener('submit',function(){if(hid.value)fi.disabled=true;var b=f.querySelector('button.primary');setTimeout(function(){b.disabled=true;b.textContent='جارٍ الإرسال…';},0);});})();`;
const FB_CSS = `
.nav .links a.fbbtn{margin-top:12px;border:1px solid #4A7393;color:#fff}.nav .links a.fbbtn:hover{background:var(--navy2)}
.fbform{display:flex;flex-direction:column;gap:16px}.fbform fieldset{border:0;margin:0;padding:0;min-width:0}
.flabel{font-size:13px;color:var(--muted);margin-bottom:6px;padding:0}
.fbpage{display:flex;align-items:center;gap:8px;background:#F1EFEA;border-radius:8px;padding:10px 12px;font-size:14px}
.seg{display:flex;gap:8px;flex-wrap:wrap}.seg label{flex:1 1 0;position:relative;display:flex;align-items:center;justify-content:center;border:1px solid #CFC9BA;border-radius:8px;min-height:44px;font-size:14px;color:var(--ink);cursor:pointer;padding:0 10px;background:#fff}
.seg input{position:absolute;opacity:0;inset:0;margin:0;cursor:pointer}
.seg label:has(input:checked){border-color:var(--navy);background:#EAF0F5;color:var(--navy);font-weight:600;box-shadow:inset 0 0 0 1px var(--navy)}
.seg label:has(input:focus-visible){outline:2px solid var(--navy);outline-offset:2px}
textarea.ta{font:inherit;font-size:14px;color:var(--ink);border:1px solid #CFC9BA;border-radius:8px;padding:10px;min-height:110px;width:100%;resize:vertical;background:#fff}
.fbform .field select{min-width:0;width:100%}
.drop{display:flex;flex-direction:column;align-items:center;gap:4px;border:1.5px dashed #CFC9BA;border-radius:10px;padding:16px;text-align:center;font-size:14px;color:var(--muted);background:#FAF9F6;cursor:pointer}
.drop.over{border-color:var(--navy);background:#EAF0F5}.drop{position:relative}.fbjs .drop input{position:absolute;width:1px;height:1px;opacity:0;overflow:hidden}.drop input{max-width:100%;font-size:13px}.drop:has(input:focus-visible){outline:2px solid var(--navy);outline-offset:2px}
.fbmeta{font-size:12.5px;color:var(--muted)}
.thumb{display:flex;align-items:center;gap:10px;border:1px solid var(--line);border-radius:8px;padding:8px;font-size:13px}.thumb img{width:72px;height:48px;object-fit:cover;border-radius:4px;border:1px solid var(--line2)}.thumb .btn{margin-inline-start:auto;min-height:36px}
.thumb[hidden],.drop[hidden],.fberr[hidden]{display:none}
.fbsteps{display:flex;flex-direction:column;gap:10px;padding:16px 20px}.fbsteps ol{list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:8px 28px}.fbsteps li{display:flex;align-items:center;gap:8px;font-size:14px}
.fbsteps li+li::before{content:'←';color:var(--muted);margin-inline-end:6px}
.fbact{white-space:nowrap}.fbact .fbnext{display:inline}.fbact .btn{min-height:38px;padding:6px 14px}.fbact .clink{margin-inline-start:4px}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
.fbd fieldset{border:0;margin:0;padding:0;min-width:0}.fbd input[type=radio]{accent-color:var(--navy)}.fbshot{max-height:320px;object-fit:contain;background:#FAF9F6}
@media (max-width:640px){.fbkp{grid-template-columns:1fr 1fr;gap:10px}.fbkp .card{padding:14px}.fbkp .kv{font-size:26px}.fbkp .kn{display:none}.fbact{white-space:normal}}
.itsd{display:inline-block;border-radius:999px;padding:1px 8px;font-size:12px;margin-inline-start:4px}.itsd.ok{background:#E6EFE9;color:#3C7855}.itsd.err{background:#F8E3DC;color:var(--warn)}
.fbitsd{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;border:1px solid var(--line);border-radius:10px;padding:10px 12px;background:#FAF9F6}.fbitsd .btn{min-height:38px}
.fbhint{margin:0;font-size:13px;color:var(--muted);background:#F1EFEA;border-radius:8px;padding:8px 12px}
.stlist{display:flex;flex-direction:column;gap:2px;border:1px solid var(--line);border-radius:10px;padding:4px}
.fbt td{vertical-align:top}.fbt .fbc{font-weight:600;color:var(--navy);text-decoration:none}.fbt .fbc:hover{text-decoration:underline}
.fbd{display:flex;flex-direction:column;gap:14px}.fbd p{margin:4px 0 0;font-size:15px;line-height:1.7;white-space:pre-wrap}
.fbshot{display:block;max-width:100%;border:1px solid var(--line);border-radius:8px}
.fbreply{background:#F1EFEA;border-radius:8px;padding:8px 12px;margin-top:6px;font-size:13.5px}
`;
// What each status means and the one next step offered on the list (one click, no menu to open).
const FB_STATUS_WHAT = { NEW: 'وصلت ولم يبدأ أحد العمل عليها', IN_PROGRESS: 'يعمل الفريق عليها الآن', DONE: 'انتهى العمل عليها، ويرى المرسل الحالة والرد' };
const FB_NEXT = { NEW: ['IN_PROGRESS', 'بدء المعالجة'], IN_PROGRESS: ['DONE', 'تمّت المعالجة'], DONE: ['IN_PROGRESS', 'إعادة فتح'] };
/** «متابعة الملاحظات»: everything sent with «إرسال ملاحظة», with its status. Each row offers its next step; an item opens in the side panel for the status and a reply. */
function feedbackView() {
  const F = String(Q.f || 'open');
  const filters = [['open', 'المفتوحة', (f) => f.status !== 'DONE'], ['NEW', 'جديدة', (f) => f.status === 'NEW'], ['IN_PROGRESS', 'قيد المعالجة', (f) => f.status === 'IN_PROGRESS'],
    ['DONE', 'عولجت', (f) => f.status === 'DONE'], ['mine', 'ملاحظاتي', (f) => f.author === USER], ['all', 'الكل', () => true]];
  const [, , keep] = filters.find(([k]) => k === F) || filters[0];
  const list = FEEDBACK.filter(keep);
  const count = (fn) => FEEDBACK.filter(fn).length;
  const highOpen = count((f) => f.status !== 'DONE' && f.priority === 'HIGH');
  const kpi = (n, label, note, f, cls = 'gold') => `<a class="card ${cls} kpi" href="${href({ view: 'feedback', f })}"><div class="kl">${label}</div><div class="kv">${n}</div><div class="kn">${note}</div></a>`;
  const kpis = `<div class="kpis fbkp">${kpi(count((f) => f.status === 'NEW'), 'جديدة', FB_STATUS_WHAT.NEW, 'NEW')}${kpi(count((f) => f.status === 'IN_PROGRESS'), 'قيد المعالجة', FB_STATUS_WHAT.IN_PROGRESS, 'IN_PROGRESS')}
    ${kpi(count((f) => f.status === 'DONE'), 'عولجت', 'تبقى في القائمة تحت «عولجت»', 'DONE')}${kpi(highOpen, 'عالية الأولوية ولم تُعالج', highOpen ? 'تُعالج أولاً' : 'لا شيء عاجل', '', highOpen ? 'alert' : 'gold')}</div>`;
  // How a status changes, in one line of steps, where the user asked.
  const steps = `<section class="card fbsteps" aria-label="كيف تتغير الحالة"><div class="h2" style="font-size:16px">كيف تتغير حالة الملاحظة؟</div><ol>
    ${['NEW', 'IN_PROGRESS', 'DONE'].map((k) => `<li>${fbChip(FB_STATUS, k)}<span>${FB_STATUS_WHAT[k]}</span></li>`).join('')}</ol>
    <p class="small" style="margin:0">اضغط زر الخطوة التالية في السطر («بدء المعالجة» ثم «تمّت المعالجة»)، أو افتح الملاحظة لاختيار الحالة وكتابة رد للمرسل. يمكن إعادة فتح ما عولج.</p></section>`;
  const pills = `<div class="pills" role="group" aria-label="تصفية حسب الحالة">${filters.map(([k, l, fn]) => `<a class="pill${k === F ? ' on' : ''}" href="${href({ view: 'feedback', f: k === 'open' ? '' : k })}"${k === F ? ' aria-current="true"' : ''}>${l}<span style="opacity:.75;margin-inline-start:6px">${count(fn)}</span></a>`).join('')}</div>`;
  // Excel: the columns of the workbook's «ملاحظات عامة» sheet, then status, test item, date and reply (CSV with a BOM so Excel reads Arabic).
  const cell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows = [['#', 'الصفحة', 'المشكلة أو الاقتراح', 'النوع', 'الأولوية', 'مرجع لقطة الشاشة', 'اسم المختبِر', 'الحالة', 'بند الاختبار', 'التاريخ', 'الرد']]
    .concat(FEEDBACK.map((f) => [f.id, f.page, f.comment, FB_KIND[f.kind] || f.kind, (FB_PRIORITY[f.priority] || [f.priority])[0], f.hasShot ? `في المتتبع، ملاحظة #${f.id}` : '',
      f.author, (FB_STATUS[f.status] || [f.status])[0], f.checkNo ? `${f.checkNo} · ${CHECK_TEXT[f.checkNo] || ''}` : '', when(f.createdAt), f.reply || '']));
  // In English the headings and fixed values are translated; what people wrote (comment, tester, reply) stays as written.
  const enCell = (v, i) => (LANG === 'en' && ![2, 6, 10].includes(i) && typeof v === 'string' ? tr(v) : v);
  const csv = '﻿' + rows.map((r) => r.map((v, i) => cell(enCell(v, i))).join(',')).join('\r\n');
  const DL = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg>';
  const PLUS = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
  const actions = `<div class="pact">${FEEDBACK.length ? `<a class="btn" download="${LANG === 'en' ? 'feedback' : 'الملاحظات'}-${TODAY}.csv" href="data:text/csv;charset=utf-8,${encodeURIComponent(csv)}">${DL}<span>تنزيل Excel</span></a>` : ''}<a class="btn primary" href="${esc(FB_SEND_HREF)}">${PLUS}<span>إرسال ملاحظة</span></a></div>`;
  const action = href({ view: 'feedback', f: Q.f });
  const next = (f) => { const [to, label] = FB_NEXT[f.status] || FB_NEXT.NEW; return `<form method="post" action="${esc(action)}" class="fbnext"><input type="hidden" name="csrf" value="${esc(CSRF)}"><input type="hidden" name="feedback_action" value="update"><input type="hidden" name="feedback_id" value="${f.id}"><button class="btn${to === 'DONE' ? ' primary' : ''}" name="status" value="${to}" aria-label="${label}: الملاحظة #${f.id}">${label}</button></form>`; };
  const table = list.length ? `<section class="card" style="padding:0"><div class="scroll"><table class="cards fbt"><thead><tr><th>الملاحظة</th><th>الصفحة</th><th>الأولوية</th><th>المرسل</th><th>الحالة</th><th><span class="sr">الإجراء</span></th></tr></thead><tbody>
    ${list.map((f) => `<tr><td><a class="fbc" href="${href({ view: 'feedback', f: Q.f, fb: f.id })}">${esc(f.comment.length > 90 ? f.comment.slice(0, 90) + '…' : f.comment)}</a>
        <div class="small">${esc(FB_KIND[f.kind] || f.kind)} · #${f.id}${f.hasShot ? ' · 📎 لقطة شاشة' : ''}${f.checkNo ? ` · البند ${f.checkNo}` : ''} ${itsdLine(f)}</div>
        ${f.reply ? `<div class="fbreply"><b>رد الفريق:</b> ${esc(f.reply.length > 120 ? f.reply.slice(0, 120) + '…' : f.reply)}</div>` : ''}</td>
      <td data-l="الصفحة">${/^\?/.test(String(f.url || '')) ? `<a href="${esc(f.url)}">${esc(f.page)}</a>` : esc(f.page)}</td><td data-l="الأولوية">${fbChip(FB_PRIORITY, f.priority)}</td>
      <td data-l="المرسل" class="small">${esc(f.author)}<br>${esc(when(f.createdAt))}</td><td data-l="الحالة">${fbChip(FB_STATUS, f.status)}</td>
      <td class="fbact">${next(f)}<a class="clink" href="${href({ view: 'feedback', f: Q.f, fb: f.id })}">فتح والرد</a></td></tr>`).join('')}</tbody></table></div></section>`
    : `<section class="card"><p class="empty">${FEEDBACK.length ? 'لا توجد ملاحظات بهذه الحالة' : 'لا توجد ملاحظات بعد. أرسل أول ملاحظة من زر «إرسال ملاحظة»، من أي صفحة.'}</p></section>`;
  return page('متابعة الملاحظات', `<div class="head"><div><h1>متابعة الملاحظات</h1><p class="sub">كل ما أُرسل من زر «إرسال ملاحظة» في أي صفحة، وحالته والرد عليه · ${FEEDBACK.length} ${FEEDBACK.length === 1 ? 'ملاحظة' : FEEDBACK.length === 2 ? 'ملاحظتان' : FEEDBACK.length <= 10 ? 'ملاحظات' : 'ملاحظة'}</p></div>${actions}</div>
    ${kpis}${steps}${pills}${table}
    <p class="note">تُحفظ الملاحظات في قاعدة بيانات المتتبع مع اسم المرسل والصفحة ووقت الإرسال. «تنزيل Excel» يعطي أعمدة ورقة «ملاحظات عامة» نفسها، ومعها الحالة والرد. تقييم إجابات المساعد (👍/👎) يبقى في المحادثات.</p>
    ${feedbackDetail()}`);
}
/** One feedback item in the side panel: what was sent, the screenshot, and its status (with what each means) and reply. */
function feedbackDetail() {
  const failed = FB_RESULT && !FB_RESULT.ok && FB_RESULT.action === 'update';
  const id = Number(failed ? FB_BODY.feedback_id : Q.fb) || 0;
  const f = FEEDBACK.find((x) => x.id === id);
  if (!id || (FB_RESULT && FB_RESULT.ok && FB_RESULT.action === 'update')) return '';
  const back = href({ view: 'feedback', f: Q.f });
  if (!f) return `<div class="flash err" role="alert">الملاحظة #${id} غير موجودة</div>`;
  const status = failed ? String(FB_BODY.status || f.status) : f.status;
  const reply = failed ? String(FB_BODY.reply || '') : f.reply || '';
  const pageLink = /^\?/.test(String(f.url || '')) ? `<a href="${esc(f.url)}" style="font-weight:600">${esc(f.page)} ↗</a>` : `<span style="font-weight:600">${esc(f.page)}</span>`;
  return `<div class="dov"><a class="dov-bg" href="${esc(back)}" aria-label="إغلاق" tabindex="-1"></a>
    <aside class="drawer" role="dialog" aria-modal="true" aria-labelledby="dtitle"><form method="post" action="${esc(href({ view: 'feedback', f: Q.f, fb: f.id }))}">
      <input type="hidden" name="csrf" value="${esc(CSRF)}"><input type="hidden" name="feedback_action" value="update"><input type="hidden" name="feedback_id" value="${f.id}">
      <header><div><div class="dt" id="dtitle">ملاحظة #${f.id}</div><div class="small">${esc(f.author)} · ${esc(when(f.createdAt))}</div></div><a class="dx" href="${esc(back)}" aria-label="إغلاق">×</a></header>
      <div class="dbody fbd">${failed ? `<div class="flash err" role="alert">لم يُحفظ: ${esc(FB_RESULT.error || 'خطأ غير معروف')}</div>` : ''}
        <div style="display:flex;gap:8px;flex-wrap:wrap">${fbChip(FB_PRIORITY, f.priority)}<span class="chip" style="background:#F1EFEA;color:#5A5A5A">${esc(FB_KIND[f.kind] || f.kind)}</span></div>
        <div><div class="flabel">الصفحة</div>${pageLink}</div>
        <div><div class="flabel">الملاحظة</div><p>${esc(f.comment)}</p></div>
        <fieldset><legend class="flabel">الحالة</legend><div class="stlist" role="radiogroup">${Object.entries(FB_STATUS).map(([k, [l]]) => `<label class="stopt"><input type="radio" name="status" value="${k}"${k === status ? ' checked' : ''}><span><b>${l}</b><span class="small" style="display:block">${FB_STATUS_WHAT[k]}</span></span></label>`).join('')}</div></fieldset>
        <label class="field">رد على المرسل (اختياري، يظهر له مع الملاحظة)<textarea class="ta" name="reply" maxlength="2000" style="min-height:80px" placeholder="مثال: أُصلح في تحديث اليوم، جرّبه مرة أخرى">${esc(reply)}</textarea></label>
        ${f.updatedBy ? `<div class="small">آخر تحديث: ${esc(f.updatedBy)} · ${esc(when(f.updatedAt))}</div>` : ''}
        <div class="fbitsd"><div><div class="flabel" style="margin:0">مكتب خدمة تقنية المعلومات (ITSD)</div>
          <div style="font-size:14px">${f.itsdStatus === 'SENT' ? `${itsdLine(f)} إلى ${esc(f.itsdTo || '')} · ${esc(when(f.itsdAt))}` : f.itsdStatus === 'FAILED' ? `${itsdLine(f)} · ${esc(when(f.itsdAt))}<div class="small" style="color:var(--warn)">${esc(f.itsdError || '')}</div>` : ITSD_ON ? 'لم تُرسل إليه' : 'الإرسال إلى ITSD غير مفعّل: أضف عنوانه في «Login settings» (itsdEmail)'}</div></div>
          ${ITSD_ON || f.itsdStatus ? `<button class="btn" name="itsd" value="1" formnovalidate>${f.itsdStatus ? 'إعادة الإرسال' : 'إرسال إلى ITSD'}</button>` : ''}</div>
        <hr style="border:none;border-top:1px solid var(--line2);margin:4px 0">
        ${f.checkNo ? `<div><div class="flabel">بند الاختبار</div><p style="font-size:14px">${f.checkNo} · ${esc(CHECK_TEXT[f.checkNo] || '')}</p></div>` : ''}
        ${f.shot ? `<div><div class="flabel">لقطة الشاشة</div><img class="fbshot" src="${esc(f.shot)}" alt="لقطة الشاشة المرفقة بالملاحظة #${f.id}"><a class="small" download="ملاحظة-${f.id}.${/png/.test(f.shot.slice(0, 20)) ? 'png' : 'jpg'}" href="${esc(f.shot)}">تنزيل الصورة</a></div>` : ''}
      </div>
      <footer><button class="btn primary">حفظ</button><a class="btn" href="${esc(back)}">إلغاء</a></footer></form></aside></div>`;
}

// ---------- Agent quality («جودة الوكيل», 7 Dec 2026): how well the agent reads, classifies and links emails, what people corrected ----------
// Matches the approved canvas page (Quality.dc.html) with real figures only: accuracy is measured on the emails a person reviewed.
// Averages only («متوسط»), never medians. Targets are the canvas's starting values until the team sets its own.
const Q_RANGES = [['7', 'آخر 7 أيام'], ['30', 'آخر 30 يوماً'], ['90', 'آخر 90 يوماً']];
const Q_TARGETS = { auto: 80, fields: 90, cls: 95, links: 97 };
const Q_FIELD = { intent: 'نوع الرسالة (جديد أو تحديث)', matchRef: 'المشروع المرتبط', typeCode: 'نوع المشروع', entityName: 'الجهة المعنية', nature: 'طابع المشروع',
  departmentCode: 'الإدارة المسؤولة', statusCode: 'الحالة', receivedAt: 'تاريخ الورود', repliedAt: 'تاريخ الرد' };
const Q_EDIT_FIELD = { title: 'عنوان المشروع', typeId: 'نوع المشروع', nature: 'طابع المشروع', entityId: 'الجهة المعنية', sectorId: 'القطاع المعني', firstReceivedAt: 'تاريخ الورود أول مرة', orgUnitId: 'الإدارة المسؤولة' };
const Q_MATCH = [['OK', 'ربط صحيح', '#163F5F'], ['WRONG', 'رُبطت بمشروع خاطئ', '#86784E'], ['MISSED', 'ربط فائت (كانت ستُنشئ مشروعاً مكرراً)', '#9BC7CA'], ['WRONG_NEW', 'رُبطت بمشروع والصحيح مشروع جديد', '#A08EB9']];
const Q_STATUS = { APPLIED: ['طُبّقت', '#E3F0F1', '#06626A'], PENDING_REVIEW: ['للمراجعة', '#EFEBE1', '#5C5236'], FAILED: ['تعذّرت', '#FDECEC', '#A3261F'], DISMISSED: ['استُبعدت', '#EEEAF4', '#5B4B78'], IGNORED: ['ليست عن مشروع', '#EFECE5', '#5A5A5A'] };

// «من 6 رسائل», «من رسالتين», «من 12 رسالة»: Arabic counted noun after «من».
const qMsgs = (n) => (n === 1 ? 'رسالة واحدة' : n === 2 ? 'رسالتين' : n >= 3 && n <= 10 ? `${n} رسائل` : `${n ?? 0} رسالة`);
function qualityView() {
  const QD = D.quality || {};
  const qr = Q_RANGES.some(([k]) => k === Q.qr) ? Q.qr : '30';
  const cur = (QD.periods || {}).cur || {}, prev = (QD.periods || {}).prev || {};
  const pct = (n, d) => (d ? Math.round((n / d) * 100) : null);
  const num = (n) => (n === null || n === undefined ? '—' : String(n));
  const days = Number(qr);
  const rangeWord = Q_RANGES.find(([k]) => k === qr)[1];
  // Change from the period before, in points; «أفضل» / «أسوأ» says which way is good.
  const trend = (a, b, unit = 'نقطة', lowerIsBetter = false) => {
    if (a === null || b === null) return ['لا توجد بيانات للمقارنة بالفترة السابقة', 'var(--muted)'];
    const d = Math.round((a - b) * 10) / 10;
    if (!d) return ['دون تغيير عن الفترة السابقة', 'var(--muted)'];
    const good = lowerIsBetter ? d < 0 : d > 0;
    return [`${d > 0 ? '↑' : '↓'} ${Math.abs(d)} ${unit} عن الفترة السابقة`, good ? '#3C7855' : '#B4441B'];
  };
  const tiles = [
    { l: 'رسائل عولجت', v: num(cur.total), s: `${rangeWord} · ${num(cur.pending)} بانتظار المراجعة`, t: trend(cur.total, prev.total || null, 'رسالة') },
    { l: 'طُبّقت تلقائياً', p: pct(cur.auto, cur.relevant), pp: pct(prev.auto, prev.relevant), s: `${num(cur.auto)} من ${qMsgs(cur.relevant)} عن مشاريع طُبّقت دون مراجعة`, target: Q_TARGETS.auto },
    { l: 'دقة الحقول', p: pct(cur.fields_ok, cur.fields), pp: pct(prev.fields_ok, prev.fields), s: `قيم لم يغيّرها المراجع، من ${qMsgs(cur.reviewed)} رُوجعت`, target: Q_TARGETS.fields },
    { l: 'دقة التصنيف', p: pct(cur.cls_ok, cur.cls), pp: pct(prev.cls_ok, prev.cls), s: `نوع المشروع الصحيح، من ${qMsgs(cur.cls)}`, target: Q_TARGETS.cls },
    { l: 'دقة الربط', p: pct(cur.links_ok, cur.links), pp: pct(prev.links_ok, prev.links), s: `ربط الرسالة بالمشروع الصحيح، من ${qMsgs(cur.links)}`, target: Q_TARGETS.links },
    { l: 'متوسط زمن المراجعة', v: cur.review_hours === null || cur.review_hours === undefined ? '—' : `${cur.review_hours} س`, s: 'من ورود الرسالة حتى قرار المراجع', t: trend(cur.review_hours ?? null, prev.review_hours ?? null, 'س', true) },
  ].map((x) => {
    const v = x.v !== undefined ? x.v : x.p === null ? '—' : `${x.p}%`;
    const [tt, tc] = x.t || trend(x.p, x.pp);
    const meter = x.target ? `<div class="qmeter" role="img" aria-label="${esc(`${x.l}: ${v} والمستهدف ${x.target}%`)}"><i style="width:${x.p || 0}%"></i><b style="inset-inline-start:${x.target}%"></b></div><div class="kn">المستهدف ${x.target}%</div>` : '';
    return `<div class="card gold kpi"><div class="kl">${x.l}</div><div class="kv">${v}</div><div class="kn">${x.s}</div><div class="qtrend" style="color:${tc}">${tt}</div>${meter}</div>`;
  }).join('');

  // Field accuracy, lowest first; under 90% in gold because the instructions need work there.
  const byField = Object.entries(QD.byField || {}).map(([k, o]) => ({ k, n: o.n, p: pct(o.ok, o.n) })).sort((a, b) => a.p - b.p);
  const fieldsCard = `<section class="card"><h2 class="h2">الفهم: دقة كل حقل</h2><p class="sub">نسبة القيم التي اعتمدها المراجع كما اقترحها الوكيل · ${rangeWord}</p>
    ${byField.length ? `<div class="qbars">${byField.map((f) => `<div class="qbar" title="${esc(`${Q_FIELD[f.k] || f.k}: ${f.p}% من ${f.n}`)}"><span>${esc(Q_FIELD[f.k] || f.k)}</span><div class="qtrack"><i style="width:${f.p}%;background:${f.p < 90 ? 'var(--gold)' : 'var(--navy)'}"></i></div><b>${f.p}%</b></div>`).join('')}</div>
      <p class="small" style="margin-top:14px">الأعمدة الأقل من 90% بلون مختلف لأنها تحتاج تحسين التعليمات.</p>`
    : '<p class="empty">لا توجد رسائل رُوجعت واعتُمدت في هذه الفترة بعد. تظهر الدقة بعد أول مراجعة.</p>'}</section>`;

  const match = QD.matching || {};
  const mTotal = Q_MATCH.reduce((s, [k]) => s + (match[k] || 0), 0);
  const typeErrors = QD.typeErrors || [];
  const matchCard = `<section class="card"><h2 class="h2">الربط بالمشاريع</h2><p class="sub">نتيجة كل رسالة بعد المراجعة البشرية · ${qMsgs(mTotal)}</p>
    ${mTotal ? `<div class="qstack" role="img" aria-label="${esc(Q_MATCH.map(([k, l]) => `${l}: ${match[k] || 0}`).join('، '))}">${Q_MATCH.filter(([k]) => match[k]).map(([k, l, c]) => `<i title="${esc(`${l}: ${match[k]}`)}" style="width:${(match[k] / mTotal) * 100}%;background:${c}"></i>`).join('')}</div>
      <div class="qlegend">${Q_MATCH.map(([k, l, c]) => `<div><span><span class="sw" style="background:${c}"></span>${l}</span><span><b>${match[k] || 0}</b> <span class="small">(${pct(match[k] || 0, mTotal)}%)</span></span></div>`).join('')}</div>`
    : '<p class="empty">لا توجد رسائل رُوجعت في هذه الفترة بعد.</p>'}
    <h3 class="h3">أخطاء التصنيف الأكثر تكراراً</h3>
    ${typeErrors.length ? `<div class="scroll"><table><thead><tr><th>اقترح الوكيل</th><th>النوع الصحيح</th><th class="num">مرات</th></tr></thead><tbody>${typeErrors.map((t) => `<tr><td>${esc(t.from || '—')}</td><td>${esc(t.to || '—')}</td><td class="num">${t.n}</td></tr>`).join('')}</tbody></table></div>`
      : '<p class="small">لم يصحّح المراجعون نوع أي مشروع في هذه الفترة.</p>'}</section>`;

  // Weekly field accuracy, last 8 weeks, with the 90% target. Axis from 50% so small changes show; said under the chart.
  const weeks = []; { const t = new Date(TODAY + 'T00:00:00Z'); const dow = (t.getUTCDay() + 6) % 7; t.setUTCDate(t.getUTCDate() - dow); for (let i = 7; i >= 0; i--) { const d = new Date(t); d.setUTCDate(d.getUTCDate() - i * 7); weeks.push(d.toISOString().slice(0, 10)); } }
  const wk = Object.fromEntries((QD.weekly || []).map((w) => [String(w.week).slice(0, 10), pct(w.ok, w.n)]));
  const Y = (v) => 20 + ((100 - v) / 50) * 180, X = (i) => 90 + i * 95;
  const pts = weeks.map((w, i) => ({ i, w, v: wk[w] ?? null })).filter((p) => p.v !== null);
  const wkLabel = (w) => { const d = new Date(w + 'T00:00:00Z'); return `${d.getUTCDate()} ${AR_MONTHS[d.getUTCMonth()]}`; };
  const chartSummary = pts.length ? `دقة الحقول أسبوعياً: ${pts.map((p) => `أسبوع ${wkLabel(p.w)} ${p.v}%`).join('، ')}؛ المستهدف 90%` : 'لا توجد مراجعات في آخر 8 أسابيع';
  const chart = `<section class="card"><div class="chead"><div><h2 class="h2">دقة الحقول أسبوعياً</h2><p class="sub">النسبة المئوية، آخر 8 أسابيع، مع خط المستهدف 90%</p></div>
      <div class="qkey"><span><span class="sw" style="background:var(--navy)"></span>دقة الحقول</span><span><span class="dash"></span>المستهدف</span></div></div>
    ${pts.length ? `<svg viewBox="0 0 800 250" role="img" aria-label="${esc(chartSummary)}" class="qchart">
      ${[100, 90, 75, 50].map((v) => `<line x1="50" x2="790" y1="${Y(v)}" y2="${Y(v)}" stroke="#EFECE5"/><text x="40" y="${Y(v) + 4}" font-size="12" fill="#5A5A5A" text-anchor="end">${v}%</text>`).join('')}
      <line x1="50" x2="790" y1="${Y(90)}" y2="${Y(90)}" stroke="#B4441B" stroke-width="2" stroke-dasharray="6 5"/>
      ${pts.length > 1 ? `<polyline points="${pts.map((p) => `${X(p.i)},${Y(Math.max(50, p.v))}`).join(' ')}" fill="none" stroke="#163F5F" stroke-width="3"/>` : ''}
      ${pts.map((p) => `<circle cx="${X(p.i)}" cy="${Y(Math.max(50, p.v))}" r="5" fill="#163F5F"/><text x="${X(p.i)}" y="${Y(Math.max(50, p.v)) - 12}" font-size="12" font-weight="600" fill="#171717" text-anchor="middle">${p.v}%</text>`).join('')}
      ${weeks.map((w, i) => `<text x="${X(i)}" y="242" font-size="12" fill="#5A5A5A" text-anchor="middle">${wkLabel(w)}</text>`).join('')}
    </svg><p class="small">المحور يبدأ من 50%. كل نقطة أسبوع يبدأ يوم الاثنين؛ الأسابيع بلا مراجعات لا نقطة لها.</p>`
      : '<p class="empty">لا توجد مراجعات في آخر 8 أسابيع بعد.</p>'}</section>`;

  // People's corrections and rejections.
  const people = QD.people || [];
  const pe = QD.projectEdits || {};
  const corrections = QD.corrections || [];
  const rejects = QD.rejectReasons || [];
  const fmtVal = (k, v) => { if (v === null || v === undefined || v === '') return '—'; if (k === 'typeCode') return ((LISTS.types || []).find((t) => t.code === v) || {}).name || v; if (k === 'departmentCode') return ((LISTS.departments || []).find((t) => t.code === v) || {}).name || v; if (k === 'intent') return { new_project: 'مشروع جديد', update_project: 'تحديث مشروع', not_relevant: 'ليست عن مشروع' }[v] || v; if (k === 'nature') return { LEGISLATIVE: 'تشريعي', NON_LEGISLATIVE: 'غير تشريعي' }[v] || v; return v; };
  const editsCard = `<section class="card"><h2 class="h2">تعديلات المستخدمين ورفضهم</h2><p class="sub">${rangeWord} · من قائمة المراجعة ومن «تعديل المشروع»</p>
    <div class="qmini">
      <div><div class="small">عُدّلت قبل اعتمادها</div><b>${pct(cur.edited, cur.reviewed) ?? '—'}${cur.reviewed ? '%' : ''}</b><span class="small"> ${num(cur.edited)} من ${num(cur.reviewed)}</span></div>
      <div><div class="small">رُفضت (استُبعدت)</div><b>${pct(cur.rejected, (cur.reviewed || 0) + (cur.rejected || 0)) ?? '—'}${(cur.reviewed || cur.rejected) ? '%' : ''}</b><span class="small"> ${num(cur.rejected)} من ${(cur.reviewed || 0) + (cur.rejected || 0)}</span></div>
      <div><div class="small">تعديلات بعد الحفظ</div><b>${num(pe.edits || 0)}</b><span class="small"> على ${num(pe.projects || 0)} ${pe.projects === 1 ? 'مشروع' : 'مشاريع'}</span></div>
    </div>
    ${people.length ? `<div class="scroll"><table><thead><tr><th>المستخدم</th><th class="num">راجع</th><th class="num">عدّل</th><th class="num">استبعد</th><th class="num">تعديلات المشاريع</th><th>أكثر حقل عُدّل</th></tr></thead><tbody>
      ${people.map((u) => `<tr><td>${esc(u.who)}</td><td class="num">${u.reviewed}</td><td class="num">${u.edited}</td><td class="num">${u.rejected}</td><td class="num">${u.projectEdits}</td><td>${esc(Q_FIELD[u.topField] || '—')}</td></tr>`).join('')}</tbody></table></div>` : '<p class="empty">لم يراجع أحد رسائل أو يعدّل مشاريع في هذه الفترة.</p>'}
    ${Object.keys(pe.byField || {}).length ? `<p class="small">الحقول المعدّلة بعد الحفظ: ${Object.entries(pe.byField).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${esc(Q_EDIT_FIELD[k] || k)} (${n})`).join('، ')}</p>` : ''}
    <h3 class="h3">آخر التصحيحات في المراجعة</h3>
    ${corrections.length ? `<div class="scroll"><table class="qcorr"><thead><tr><th>المشروع</th><th>الحقل</th><th>قبل</th><th>بعد</th><th>بواسطة</th></tr></thead><tbody>
      ${corrections.map((c) => `<tr><td>${c.ref ? `<a href="${href({ view: 'project', ref: c.ref })}">${esc(c.ref)}</a>` : '—'}</td><td>${esc(Q_FIELD[c.field] || c.field)}</td><td style="color:#A3261F">${esc(fmtVal(c.field, c.from))}</td><td style="color:#06626A">${esc(fmtVal(c.field, c.to))}</td><td class="small">${esc(c.by || '—')}<br>${esc(when(c.at).split(/[،,]/)[0])}</td></tr>`).join('')}</tbody></table></div>`
      : '<p class="small">لا توجد تصحيحات في هذه الفترة.</p>'}
    ${rejects.length ? `<h3 class="h3">أسباب الرفض</h3><ul class="qlist">${rejects.map((r) => `<li><span>${esc(r.reason)}</span><b>${r.n}</b></li>`).join('')}</ul>` : ''}</section>`;

  // Reading, chat and the feedback about what the agent read.
  const rd = QD.reading || {};
  const ch = QD.chat || {};
  const fbx = QD.feedback || [];
  const recent = QD.recent || [];
  const perDay = cur.total ? Math.round((cur.total / days) * 10) / 10 : 0;
  const box = (l, v, s = '') => `<div class="qbox"><div class="small">${l}</div><b>${v}</b>${s ? `<span class="small"> ${s}</span>` : ''}</div>`;
  const healthCard = `<section class="card"><h2 class="h2">القراءة والاستخدام وصحة التشغيل</h2><p class="sub">سير عمل n8n ونموذج ${esc((QD.models || []).join('، ') || 'DeepSeek')}</p>
    <div class="qboxes">
      ${box('رسائل يومياً (متوسط)', perDay)}
      ${box('قُرئت كاملة', rd.total ? `${pct(rd.complete, rd.total)}%` : '—', rd.total ? `${rd.complete} من ${rd.total}` : '')}
      ${box('لم تُقرأ كاملة', num(rd.incomplete ?? 0), rd.reread ? `أُعيدت قراءة ${rd.reread}` : '')}
      ${box('ملفات PDF قُرئ أولها فقط', num(rd.pdfPartial ?? 0), rd.pdfWaiting ? `${rd.pdfWaiting} بانتظار قرارك` : '')}
      ${box('تعذّرت قراءتها أو تطبيقها', num(cur.failed ?? 0), `من ${num(cur.total)}`)}
    </div>
    <p class="small">زمن استجابة النموذج والرموز المستهلكة لا يسجلهما سير العمل بعد، فلا تظهر هنا.</p>
    <h3 class="h3">آخر الرسائل</h3>
    ${recent.length ? `<div class="scroll"><table><thead><tr><th>الوقت</th><th>الرسالة</th><th>النتيجة</th></tr></thead><tbody>
      ${recent.map((r) => { const [l, bg, fg] = Q_STATUS[r.status] || [r.status, '#EFECE5', '#5A5A5A']; const label = r.status === 'APPLIED' && r.reviewed ? 'طُبّقت بعد المراجعة' : r.status === 'APPLIED' ? 'طُبّقت تلقائياً' : l;
        return `<tr><td class="small nowrap">${esc(when(r.at))}</td><td>${r.secret ? '<span class="small">رسالة قد تخص مشروعاً سرياً</span>' : `${r.status === 'PENDING_REVIEW' || r.status === 'FAILED' ? `<a href="${href({ view: 'review', id: r.id })}">${esc(r.subject || '—')}</a>` : esc(r.subject || '—')}${r.ref ? ` <a class="small" href="${href({ view: 'project', ref: r.ref })}">${esc(r.ref)}</a>` : ''}`}${r.complete === false ? '<div class="small" style="color:#A3261F">لم تُقرأ كاملة</div>' : ''}</td><td><span class="chip" style="background:${bg};color:${fg}">${label}</span></td></tr>`; }).join('')}</tbody></table></div>`
      : '<p class="small">لم تصل رسائل في هذه الفترة.</p>'}</section>`;

  const chatCard = `<section class="card"><h2 class="h2">المساعد في المحادثات</h2><p class="sub">${rangeWord} · تقييم الإجابات بـ 👍 و 👎</p>
    <div class="qboxes">
      ${box('إجابات', num(ch.answers ?? 0))}
      ${box('مفيدة', ch.helpful + ch.notHelpful ? `${pct(ch.helpful, ch.helpful + ch.notHelpful)}%` : '—', `👍 ${ch.helpful || 0} · 👎 ${ch.notHelpful || 0}`)}
      ${box('تعذّرت الإجابة', ch.answers ? `${pct(ch.failed, ch.answers)}%` : '—', `${ch.failed || 0} من ${ch.answers || 0}`)}
    </div>
    <h3 class="h3">ملاحظات المختبرين عن الرسائل والمشاريع</h3>
    ${fbx.length ? `<ul class="qlist">${fbx.slice(0, 6).map((f) => `<li><a href="${href({ view: 'feedback', fb: f.id })}">${esc(f.comment.length > 110 ? f.comment.slice(0, 110) + '…' : f.comment)}</a><span class="nowrap">${fbChip(FB_PRIORITY, f.priority)} ${fbChip(FB_STATUS, f.status)}</span></li>`).join('')}</ul>
      <a class="small" href="${href({ view: 'feedback' })}">كل الملاحظات في «متابعة الملاحظات»</a>` : '<p class="small">لا توجد ملاحظات مفتوحة عن قائمة المراجعة أو صفحات المشاريع.</p>'}</section>`;

  const pills = `<div class="pills" role="group" aria-label="الفترة">${Q_RANGES.map(([k, l]) => `<a class="pill${k === qr ? ' on' : ''}" href="${href({ view: 'quality', qr: k === '30' ? '' : k })}"${k === qr ? ' aria-current="true"' : ''}>${l}</a>`).join('')}</div>`;
  return page('جودة الوكيل', `<div class="head"><div><h1>جودة الوكيل والاستخدام</h1><p class="sub">مدى فهم الوكيل للرسائل وتصنيفها وربطها بالمشاريع، وما صححه المستخدمون أو رفضوه</p></div>${pills}</div>
    <div class="kpis qtiles">${tiles}</div>
    <div class="grid2">${fieldsCard}${matchCard}</div>
    ${chart}
    ${editsCard}
    <div class="grid2">${healthCard}${chatCard}</div>
    <p class="note">الدقة تُحسب من الرسائل التي راجعها شخص: يُقارن ما اقترحه الوكيل بما اعتُمد. الرسائل التي طُبّقت تلقائياً لا تدخل في الدقة إلا إذا عُدّل المشروع بعدها («تعديلات بعد الحفظ»). المقارنة بالفترة السابقة للمدة نفسها. الرسائل التي قد تخص مشاريع سرية تُحسب في الأرقام ولا تظهر عناوينها.</p>`);
}

// ---------- Side menu and page frame ----------
const ICON = {
  main: '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
  projects: '<path d="M4 6h16M4 12h16M4 18h10"/>',
  review: '<path d="M4 6l8 6 8-6"/><rect x="3" y="5" width="18" height="14" rx="2"/>',
  quality: '<path d="M4 19V9M10 19V5M16 19v-7M22 19H2"/>',
  chat: '<path d="M4 5h16v11H9l-5 4z"/><path d="M8 9.5h8M8 12.5h5"/>',
  feedback: '<path d="M9 11l3 3 8-8"/><path d="M20 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>',
  team: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6.5 6.5 0 0 1 3.5 6"/>',
};
const navLink = (id, label, badge) => `<a class="${NAV_ON === id ? 'on' : ''}" href="${href({ view: id === 'main' ? '' : id })}"${VIEW === id ? ' aria-current="page"' : ''}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">${ICON[id]}</svg><span>${label}</span>${badge ? `<span class="badge">${badge}</span>` : ''}</a>`;
// Language switch (7 Dec 2026): one button naming the other language in that language, with a globe, in the top corner
// at the end of the line (top left in Arabic, top right in English) on every page; on phones in the top bar next to «القائمة».
const GLOBE = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9s1.3-6.3 3.8-9z"/></svg>';
const langSwitch = (cls) => `<form class="langsw ${cls}" method="post" action="${esc(href(FB_HERE) === '?' ? '?' : href(FB_HERE))}"><input type="hidden" name="csrf" value="${esc(CSRF)}">
  <button name="lang_action" value="${LANG === 'en' ? 'ar' : 'en'}" title="${LANG === 'en' ? 'عرض اللوحة بالعربية' : 'عرض اللوحة بالإنجليزية'}">${GLOBE}<span lang="${LANG === 'en' ? 'ar' : 'en'}" class="lfull">${LANG === 'en' ? 'العربية' : 'English'}</span><span lang="${LANG === 'en' ? 'ar' : 'en'}" class="lshort" aria-hidden="true">${LANG === 'en' ? 'ع' : 'EN'}</span></button></form>`;
const nav = `<nav class="nav" aria-label="القائمة الرئيسية"><div class="stick">
  <div class="brand"><div class="bt">متتبع المشاريع القانونية</div><div class="bs">الشؤون القانونية والتشريعات</div></div>
  ${langSwitch('lang-nav')}
  <input type="checkbox" id="menu" class="menu-t"><label for="menu" class="menu-b"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>القائمة${review.length ? `<span class="badge">${review.length}</span>` : ''}</label>
  <div class="links">
    <div class="ngroup" role="group" aria-labelledby="ng1"><div class="nghead" id="ng1">${LANG === 'en' ? 'Daily work' : 'العمل اليومي'}</div>${navLink('main', 'لوحة المتابعة')}${navLink('projects', 'المشاريع')}${navLink('review', 'قائمة المراجعة', review.length || '')}${navLink('chat', 'المحادثات', (CHAT.conversations || []).length || '')}</div>
    <div class="ngroup" role="group" aria-labelledby="ng2"><div class="nghead" id="ng2">${LANG === 'en' ? 'Administration' : 'الإدارة'}</div>${navLink('team', 'فريق العمل')}${navLink('quality', 'جودة الوكيل')}${navLink('feedback', 'متابعة الملاحظات', FB_OPEN || '')}</div>
    <a class="fbbtn" href="${esc(FB_SEND_HREF)}"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M4 5h16v11H9l-5 4z"/><path d="M12 8v5M9.5 10.5h5"/></svg><span>إرسال ملاحظة</span></a></div>
  <div class="who"><div class="wn">${esc(USER)}</div><a href="?logout=1">تسجيل الخروج</a></div>
</div></nav>`;

// Progressive enhancement (the page works without it): when a question is sent, show it at once with a
// «جارٍ التفكير…» bubble and stop double sends while the model answers. n8n's page sandbox allows scripts.
const CHAT_SCRIPT = `(function(){document.addEventListener('submit',function(e){var f=e.target,b=e.submitter;
var box=f.closest('.cpanel,.cvmain');if(!box)return;if(box.classList.contains('busy')){e.preventDefault();return;}
var q=b&&b.name==='ask'?b.value:(f.elements.ask&&f.elements.ask.value)||'';box.classList.add('busy');
if(!q.trim())return;var m=box.querySelector('.cmsgs');if(!m)return;
var me=document.createElement('div');me.className='cm me';var d=document.createElement('div');d.textContent=q;me.appendChild(d);
var t=document.createElement('div');t.className='cm bot typing';t.setAttribute('role','status');t.innerHTML='<div>جارٍ التفكير<span class="dots" aria-hidden="true"><i></i><i></i><i></i></span></div>';
// Hide (never remove) the suggestions: a form taken out of the page during its submit event is not sent at all.
var s=box.querySelector('.csugg');if(s)s.hidden=true;m.prepend(me);m.prepend(t);m.scrollTop=0;
setTimeout(function(){t.firstChild.firstChild.nodeValue='ما زال المساعد يعمل على الإجابة، قد يستغرق ذلك دقيقة';},30000);
setTimeout(function(){t.className='cm bot fail';t.innerHTML='<div>تأخر الرد أكثر من المعتاد. إن وصلت الإجابة فستُحفظ في «المحادثات». <a class="cstop" href="#">إيقاف الانتظار</a></div>';
var a=t.querySelector('.cstop');a.href=location.href;box.classList.remove('busy');},90000);});
document.addEventListener('keydown',function(e){if(e.key!=='Escape')return;var m=document.querySelector('.stmenu[open]');if(m){m.open=false;return;}var x=document.querySelector('.drawer .dx');if(x)location.href=x.href;});
document.addEventListener('click',function(e){var m=document.querySelector('.stmenu[open]');if(m&&!m.contains(e.target))m.open=false;});
window.addEventListener('pageshow',function(){document.querySelectorAll('.busy').forEach(function(x){x.classList.remove('busy')});});})();`;
const page = (title, body) => `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} · لوحة متابعة المشاريع التشريعية</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&display=swap">
<style>
:root{--navy:#163F5F;--navy2:#205882;--gold:#86784E;--teal:#06626A;--ink:#171717;--muted:#5A5A5A;--line:#E4E0D6;--line2:#EFECE5;--bg:#F4F2EE;--warn:#B4441B}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.6 "Graphik Arabic","IBM Plex Sans Arabic","Segoe UI",Tahoma,sans-serif}
a{color:var(--navy)}a:hover{color:#0F2C43}
.shell{display:flex;min-height:100vh}
.nav{flex:0 0 240px;background:var(--navy);padding:24px 16px;display:flex;flex-direction:column;gap:6px}
.nav .stick{position:sticky;top:24px;display:flex;flex-direction:column;gap:6px;min-height:calc(100vh - 48px)}
.brand{padding:4px 14px 18px}.bt{color:#fff;font-size:18px;font-weight:700}.bs{color:#B9C5CF;font-size:13px}
.links{display:flex;flex-direction:column;gap:6px}.ngroup{display:flex;flex-direction:column;gap:6px}.ngroup+.ngroup{margin-top:14px;padding-top:14px;border-top:1px solid #2E5675}.nghead{color:#9FB3C4;font-size:12px;font-weight:600;letter-spacing:.02em;padding:0 14px 2px}[dir=ltr] .nghead{text-transform:uppercase;letter-spacing:.06em}
.nav .links a{display:flex;align-items:center;gap:10px;padding:10px 14px;border-radius:8px;text-decoration:none;color:#D5DEE5;font-size:15px;min-height:44px}
.nav .links a:hover{background:var(--navy2);color:#fff}
.nav .links a.on{background:#fff;color:var(--navy);font-weight:600}
.menu-t{position:absolute;opacity:0;pointer-events:none}.menu-b{display:none;align-items:center;gap:8px;color:#fff;border:1px solid #5C7A92;border-radius:8px;padding:8px 12px;min-height:44px;cursor:pointer;font-size:14px}
a.kpi{display:block;text-decoration:none;color:var(--ink);position:relative}a.kpi:hover{box-shadow:0 2px 10px rgba(22,63,95,.12);border-color:#B9C5CF;color:var(--ink)}
.go{display:block;margin-top:8px;font-size:12.5px;color:var(--navy)}
.ptag{position:absolute;top:12px;left:12px;background:#E2E8EE;color:var(--navy);border-radius:999px;font-size:11.5px;padding:1px 8px;font-weight:500}
.badge{margin-inline-start:auto;background:var(--gold);color:#fff;border-radius:999px;font-size:12px;padding:1px 8px;font-weight:500}
.who{margin-top:auto;border-top:1px solid #2E5675;padding:16px 14px 0;color:#D5DEE5;font-size:13px}
.topbar{display:flex;justify-content:flex-end;margin-bottom:-8px}.langsw{margin:0}
.langsw button{font:inherit;font-size:14px;display:inline-flex;align-items:center;gap:8px;min-height:40px;padding:6px 14px;border-radius:999px;cursor:pointer}
.lang-top button{border:1px solid #CFC9BA;background:#fff;color:var(--navy)}.lang-top button:hover{background:#F1EFEA;border-color:#B9C5CF}
.lang-nav{display:none}.lang-nav button{border:1px solid #5C7A92;background:transparent;color:#fff;border-radius:8px;min-height:44px}.lang-nav button:hover{background:var(--navy2)}
.langsw button:focus-visible{outline:3px solid var(--gold);outline-offset:2px}.lshort{display:none}@media (max-width:480px){.lang-nav .lfull{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}.lang-nav .lshort{display:inline}.lang-nav button{padding:6px 10px}.bt{font-size:16px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.nav .brand{flex:1 1 0;min-width:0}}
/* English (left to right): side panels and pop-ups open on the other side. */
[dir=ltr] .drawer{left:auto;right:0}[dir=ltr] .stpop{left:auto;right:0}[dir=ltr] .ptag{left:auto;right:12px}[dir=ltr] .fbsteps li+li::before{content:'→'}[dir=ltr] [style*="text-align:right"]{text-align:left!important}[dir=ltr] details.chat{left:auto;right:24px}[dir=ltr] details.chat[open]>summary{left:auto;right:12px}[dir=ltr] .cbig{left:auto;right:60px}[dir=ltr] .kpop{right:auto;left:0}.who .wn{font-weight:600;color:#fff}.who a{color:#D5DEE5}
main{flex:1;min-width:0;padding:clamp(16px,4vw,32px) clamp(16px,4vw,32px) 48px;display:flex;flex-direction:column;gap:20px}
h1{margin:0;font-size:26px;font-weight:700}
.sub{margin:4px 0 0;font-size:13px;color:var(--muted)}
.head{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:16px}
.card{background:#fff;border:1px solid var(--line);border-radius:12px;padding:20px 22px;min-width:0}
.card.gold{border-top:3px solid var(--gold)}
.h2{margin:0;font-size:17px;font-weight:600}
.pills{display:flex;flex-wrap:wrap;gap:8px}
.pill{border:1px solid #CFC9BA;background:#fff;color:var(--ink);border-radius:999px;padding:8px 16px;font-size:14px;min-height:40px;text-decoration:none;display:inline-flex;align-items:center}
.pill.on{background:var(--navy);border-color:var(--navy);color:#fff}
.kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:16px}
.kl{font-size:14px;color:var(--muted);display:flex;align-items:center;gap:6px}.kv{font-size:36px;font-weight:700;margin-top:6px;line-height:1.3}.kn{font-size:13px;color:var(--muted)}
.card.alert{border-color:#F0B9A3;border-top:3px solid var(--warn)}.card.alert .kv{color:var(--warn)}
.qtiles{grid-template-columns:repeat(3,minmax(0,1fr))}@media (max-width:1000px){.qtiles{grid-template-columns:repeat(2,minmax(0,1fr))}}@media (max-width:480px){.qtiles{grid-template-columns:1fr}}.qcorr td:last-child{white-space:nowrap}.qtrend{font-size:12.5px;font-weight:600;margin-top:6px}
.qmeter{position:relative;height:6px;background:#EFECE5;border-radius:3px;margin-top:10px}.qmeter i{position:absolute;inset-inline-start:0;top:0;height:6px;border-radius:3px;background:var(--navy);max-width:100%}.qmeter b{position:absolute;top:-3px;width:2px;height:12px;background:var(--ink)}
.qbars{display:flex;flex-direction:column;gap:12px;margin-top:18px}.qbar{display:grid;grid-template-columns:minmax(110px,150px) minmax(0,1fr) 48px;gap:12px;align-items:center;font-size:14px}.qbar b{text-align:end}
.qtrack{height:12px;background:#EFECE5;border-radius:4px}.qtrack i{display:block;height:12px;border-radius:4px}
.qstack{display:flex;gap:2px;height:28px;margin-top:18px}.qstack i{display:block;height:28px;border-radius:4px}
.qlegend{display:flex;flex-direction:column;gap:10px;margin-top:16px;font-size:14px}.qlegend>div{display:flex;justify-content:space-between;gap:12px}.qlegend .sw{display:inline-block;width:10px;height:10px;border-radius:3px;margin-inline-end:8px}
.h3{margin:22px 0 8px;font-size:15px;font-weight:600}
.qchart{width:100%;height:auto;margin-top:14px;direction:ltr}.qkey{display:flex;gap:14px;font-size:13px;flex-wrap:wrap;align-items:center}.qkey .sw{display:inline-block;width:10px;height:10px;border-radius:3px;margin-inline-end:6px}.qkey .dash{display:inline-block;width:16px;border-top:2px dashed #B4441B;margin-inline-end:6px;vertical-align:middle}
.qmini,.qboxes{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px;margin:16px 0 12px}.qmini>div,.qbox{border:1px solid var(--line);border-radius:10px;padding:12px 14px}.qmini b,.qbox b{font-size:22px;font-weight:700}
.qlist{list-style:none;margin:0 0 8px;padding:0}.qlist li{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:9px 0;border-top:1px solid var(--line2);font-size:14px}
.grid2{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(420px,100%),1fr));gap:16px}
.row{display:flex;flex-wrap:wrap;justify-content:space-between;gap:8px}
.sw{display:inline-block;width:10px;height:10px;border-radius:3px}
.track{background:var(--line2);border-radius:4px;overflow:hidden;display:flex}.track i{display:block;border-radius:4px}
.legend{display:flex;flex-wrap:wrap;gap:14px;font-size:13px;color:var(--muted)}.legend span{display:flex;align-items:center;gap:6px}
.stack{display:flex;flex-direction:column;gap:14px;margin-top:18px}
details.drill>summary{list-style:none;cursor:pointer;margin-top:8px;font-size:13px;color:var(--navy);min-height:32px;display:flex;align-items:center}
details.drill>summary::-webkit-details-marker{display:none}
details.drill>summary .hide{display:none}details.drill[open]>summary .hide{display:inline}details.drill[open]>summary .show{display:none}
.tree{display:flex;flex-direction:column;gap:12px;margin-top:6px;padding-inline-start:14px;border-inline-start:2px solid #D5DEE5}
.tree .depts{display:flex;flex-direction:column;gap:8px;margin-top:8px;padding-inline-start:14px}
.over{color:var(--warn)}
.cols{display:flex;align-items:flex-end;height:200px;margin-top:18px;border-bottom:1px solid #CFC9BA;padding:0 8px}
.cols>div{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;height:100%}
.cols b{font-size:14px;font-weight:600;margin-bottom:6px}
.collabels{display:flex;padding:8px 8px 0}.collabels div{flex:1;text-align:center;font-size:13px;color:var(--muted)}
.typerow{display:grid;grid-template-columns:minmax(110px,220px) minmax(0,1fr) 32px;align-items:center;gap:12px;font-size:14px}
.segs{display:flex;gap:2px;height:18px}.segs i{display:block;height:18px;border-radius:3px}
.months{display:flex;align-items:flex-end;gap:10px;height:180px;margin-top:18px;border-bottom:1px solid #CFC9BA}
.months>div{flex:1;display:flex;align-items:flex-end;justify-content:center;gap:2px;height:100%}.months i{display:block;width:40%;border-radius:4px 4px 0 0}
.mlabels{display:flex;gap:10px;padding-top:8px}.mlabels div{flex:1;text-align:center;font-size:12.5px;color:var(--muted)}
.team{display:grid;grid-template-columns:minmax(100px,150px) minmax(0,1fr) 32px;align-items:center;gap:12px;font-size:14px}
table{border-collapse:collapse;width:100%;font-size:14px}
th{font-weight:500;color:var(--muted);text-align:start;padding:8px 10px;border-bottom:1px solid var(--line);white-space:nowrap}
td{padding:10px;border-bottom:1px solid var(--line2);text-align:start;vertical-align:top}
.scroll{overflow-x:auto}
.chip{display:inline-block;border-radius:999px;padding:3px 10px;font-size:12.5px;font-weight:500;white-space:nowrap}
.empty{text-align:center;color:var(--muted);padding:24px;font-size:14px}
.small{font-size:12.5px;color:var(--muted)}.nowrap{white-space:nowrap}.num{text-align:center}
.ref{white-space:nowrap;font-weight:600}
.note{font-size:12.5px;color:var(--muted);margin:0}
.tools{display:flex;flex-wrap:wrap;gap:8px;margin:14px 0}
.tools input,.tools select{font:inherit;font-size:14px;padding:6px 12px;border:1px solid #CFC9BA;border-radius:8px;min-height:44px;background:#fff;color:var(--ink)}
.tools input{flex:1;min-width:200px}
.btn{border:1px solid #CFC9BA;background:#fff;color:var(--ink);border-radius:8px;padding:9px 16px;font:inherit;font-size:14px;min-height:44px;cursor:pointer;text-decoration:none;display:inline-flex;align-items:center}
.btn.primary{background:var(--navy);border-color:var(--navy);color:#fff}.btn.primary:hover{background:#0F2C43}
.btn.danger{color:#A3261F;border-color:#E7B4AF}
td details summary{cursor:pointer}.detail{margin-top:6px;font-size:13px;color:#424242}.detail ul{margin:4px 0;padding-inline-start:18px}
/* Projects list */
.filters{display:flex;flex-direction:column;gap:12px}
.frow{display:flex;flex-wrap:wrap;gap:14px;align-items:flex-end}.dform{margin-top:8px;display:flex;flex-direction:column;gap:12px}
.field{display:flex;flex-direction:column;gap:4px;font-size:13px;color:var(--muted);min-width:0}
.field select,.field input{font:inherit;font-size:14px;color:var(--ink);border:1px solid #CFC9BA;border-radius:8px;padding:8px 10px;min-height:44px;background:#fff;min-width:180px;max-width:100%}
.more>summary{cursor:pointer;color:var(--navy);font-size:14px;min-height:44px;display:flex;align-items:center;list-style:none}.more>summary::-webkit-details-marker{display:none}
.factive{display:flex;flex-wrap:wrap;gap:8px;align-items:center;font-size:13px;color:var(--muted)}
a.fchip{background:#E2E8EE;color:var(--navy);text-decoration:none}a.fchip:hover{background:#D5DEE5}
.pill .sw{margin-inline-end:6px}
.tbl{max-height:70vh;overflow:auto}.tbl thead th{position:sticky;top:0;background:#F7F5F1;z-index:1}
.tbl tbody tr:hover td{background:#F7F5F1}
tr.r{position:relative}tr.r:hover td{background:#F7F5F1}a.stretch{text-decoration:none;font-weight:600}a.stretch::after{content:'';position:absolute;inset:0}a.stretch:focus-visible{outline:2px solid var(--navy);outline-offset:2px}
a.sort{color:var(--muted);text-decoration:none;display:inline-flex;align-items:center;min-height:32px}a.sort.on{color:var(--navy);font-weight:600}
.chip.wrap{white-space:normal;border-radius:10px}
.chip .sw{width:8px;height:8px;margin-inline-end:5px;vertical-align:middle}
/* Attachments */
.files{list-style:none;margin:8px 0 0;padding:0;display:flex;flex-direction:column;gap:6px}
.files li{display:flex;flex-wrap:wrap;gap:4px 8px;align-items:center;font-size:14px;border:1px solid var(--line2);border-radius:8px;padding:6px 10px;background:#fff;min-width:0}
.files li span:first-of-type{flex:1 1 140px;min-width:0;overflow-wrap:anywhere}.files li a,.files li .small{white-space:nowrap}
.attach{display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between;margin-top:12px}
/* Project page */
.back{font-size:14px;text-decoration:none;min-height:32px;display:inline-flex;align-items:center}
.pmeta{display:flex;flex-wrap:wrap;gap:8px;align-items:center;font-size:14px;color:var(--muted)}
.grp{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:16px;margin-top:14px}
.pkv{display:flex;flex-direction:column;gap:2px;font-size:13px;color:var(--muted);min-width:0}.pkv b{font-size:15px;color:var(--ink);font-weight:600}.pkv b.big{font-size:22px;font-weight:700}
.box{margin-top:16px;border:1px solid var(--line);border-radius:10px;padding:12px 14px}
.evk{display:inline-flex;align-items:center;gap:4px;border-radius:999px;padding:3px 10px;font-size:12px;font-weight:500;white-space:nowrap;flex:none;margin-top:2px}
.events{list-style:none;margin:14px 0 0;padding:0;display:flex;flex-direction:column;gap:14px}.events li{display:flex;gap:10px;align-items:flex-start}
.files.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(380px,100%),1fr))}
/* Chat assistant */
details.chat{position:fixed;left:24px;bottom:24px;z-index:50;display:flex;flex-direction:column;align-items:flex-end}
details.chat>summary{list-style:none;cursor:pointer}details.chat>summary::-webkit-details-marker{display:none}
.cbtn{display:flex;align-items:center;gap:8px;background:var(--navy);color:#fff;border-radius:999px;padding:12px 20px;font-size:15px;font-weight:500;min-height:48px;box-shadow:0 8px 20px rgba(19,34,46,.22)}
.cx{display:none}
details.chat[open]>summary{position:absolute;top:12px;left:12px;z-index:2}
details.chat[open] .cbtn{display:none}
details.chat[open] .cx{display:flex;width:40px;height:40px;align-items:center;justify-content:center;border:1px solid #2E5675;border-radius:8px;color:#fff;font-size:20px}
.cpanel{width:min(400px,calc(100vw - 32px));background:#fff;border:1px solid #D9D2BF;border-radius:16px;box-shadow:0 12px 32px rgba(19,34,46,.18);display:flex;flex-direction:column;overflow:hidden}
.cpanel header{background:var(--navy);color:#fff;padding:14px 16px;padding-inline-end:64px}.ct{font-size:16px;font-weight:600}.cs{font-size:12.5px;color:#D5DEE5}
.cmsgs{display:flex;flex-direction:column-reverse;gap:10px;padding:14px;max-height:min(360px,45vh);overflow-y:auto;background:#F7F5F1}
.cm{display:flex}.cm.me{justify-content:flex-start}.cm.bot{justify-content:flex-end}
.cm>div{max-width:85%;border-radius:12px;padding:10px 12px;font-size:14px;line-height:1.7;white-space:pre-line;overflow-wrap:anywhere}
.cm.me>div{background:var(--navy);color:#fff}.cm.bot>div{background:#fff;border:1px solid var(--line)}
.csrc{margin-top:6px;font-size:12px;color:var(--muted);white-space:normal}.cgo{font-weight:500}
.csugg{display:flex;flex-wrap:wrap;gap:6px;padding:10px 14px 0;margin:0}
.csugg button{border:1px solid #CFC9BA;background:#fff;border-radius:999px;padding:6px 12px;font:inherit;font-size:13px;color:var(--navy);cursor:pointer;min-height:36px}
.cform{display:flex;gap:8px;padding:12px 14px 14px;margin:0}.cform label{flex:1}
.cform input{width:100%;font:inherit;font-size:14px;border:1px solid #CFC9BA;border-radius:10px;padding:10px 12px;min-height:44px;color:var(--ink)}
.cform button{border:none;background:var(--navy);color:#fff;border-radius:10px;padding:0 16px;font:inherit;font-size:14px;min-height:44px;cursor:pointer}
.cnew{margin:0;padding:0 14px 12px}.cnew button{border:none;background:none;color:var(--navy);font:inherit;font-size:13px;text-decoration:underline;cursor:pointer;padding:0;min-height:32px}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
/* Expandable chat: the size toggle is a checkbox in the question form (kept after each question) */
.cbig-t{position:absolute;opacity:0;pointer-events:none;width:1px;height:1px}
.cbig{position:absolute;top:12px;left:60px;width:40px;height:40px;display:flex;align-items:center;justify-content:center;border:1px solid #2E5675;border-radius:8px;color:#fff;cursor:pointer}
.cpanel header{position:relative}.cbig .on-big{display:none}
.cpanel:has(.cbig-t:checked){width:min(960px,calc(100vw - 48px));height:calc(100vh - 48px);max-height:calc(100dvh - 48px)}
.cpanel:has(.cbig-t:checked) .cmsgs{max-height:none;flex:1}
.cpanel:has(.cbig-t:checked) .cm>div{max-width:75%;font-size:15px}
.cpanel:has(.cbig-t:checked) .cbig .on-big{display:inline}.cpanel:has(.cbig-t:checked) .cbig .on-small{display:none}
.cpanel:has(.cbig-t:focus-visible) .cbig{outline:2px solid #fff;outline-offset:2px}
@media (max-width:860px){.cpanel:has(.cbig-t:checked){width:calc(100vw - 32px);height:calc(100vh - 32px);max-height:calc(100dvh - 32px)}}
/* المحادثات page */
.cvwrap{display:grid;grid-template-columns:minmax(220px,300px) minmax(0,1fr);gap:16px;align-items:start}
.cvlist{display:flex;flex-direction:column;gap:4px;max-height:calc(100vh - 140px);position:sticky;top:16px;overflow:hidden}
.cvscroll{flex:1 1 auto;min-height:0;max-height:calc(100vh - 290px);overflow-y:scroll;padding-inline-end:4px;scrollbar-width:thin;scrollbar-color:#9AA8B5 #F1EEE8}
.cvscroll::-webkit-scrollbar{width:8px}.cvscroll::-webkit-scrollbar-track{background:#F1EEE8;border-radius:8px}.cvscroll::-webkit-scrollbar-thumb{background:#9AA8B5;border-radius:8px}
.cvrow{display:flex;align-items:stretch;gap:2px}.cvrow>.cvi{flex:1;min-width:0}
.cvdel{display:flex;align-items:center;justify-content:center;width:36px;border-radius:10px;color:var(--muted);flex:none}
.cvdel:hover,.cvdel:focus-visible{background:#FDF0EE;color:#B3261E}
.cvconfirm{display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin:14px 20px 0;padding:12px 14px;border:1px solid #E8B4B0;background:#FDF5F4;border-radius:10px}
.cvconfirm form{margin:0}
.cvg{font-size:12.5px;color:var(--muted);font-weight:600;margin:12px 4px 2px}
.cvi{display:flex;flex-direction:column;gap:2px;padding:10px 12px;border-radius:10px;text-decoration:none;color:var(--ink);min-height:44px}
.cvi:hover{background:#F7F5F1}.cvi.on{background:#E2E8EE}.cvt{font-size:14.5px;font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cvmain{display:flex;flex-direction:column;height:calc(100vh - 140px);min-height:520px;padding:0;overflow:hidden}.cvhead{display:flex;align-items:flex-start;gap:12px;padding:16px 20px 0}.cvhead-t{flex:1;min-width:0}.cvhead .sub{margin:2px 0 0}
.cvmenu{position:relative;flex:none}.cvmenu>summary{list-style:none;cursor:pointer;width:40px;height:40px;display:flex;align-items:center;justify-content:center;border-radius:10px;color:var(--muted)}
.cvmenu>summary::-webkit-details-marker{display:none}.cvmenu>summary:hover,.cvmenu[open]>summary{background:#F1EEE8;color:var(--ink)}
.cvmenu>summary:focus-visible{outline:2px solid var(--navy);outline-offset:2px}
.cvmenu-box{position:absolute;inset-inline-end:0;top:44px;z-index:5;width:min(300px,calc(100vw - 48px));background:#fff;border:1px solid var(--line);border-radius:12px;box-shadow:0 10px 28px rgba(19,34,46,.16);padding:14px;display:flex;flex-direction:column;gap:10px}
.cvmenu-box form{display:flex;flex-direction:column;gap:8px;margin:0}.cvmenu-box label{display:flex;flex-direction:column;gap:4px;font-size:13px}
.cvmenu-box .btn{justify-content:center;display:inline-flex;align-items:center;gap:6px}.cvmenu-box p{margin:0}
.cvmsgs{flex:1 1 auto;max-height:none;min-height:0;overflow-y:auto;border-top:1px solid var(--line);margin-top:12px}
.cm.bot.fail>div{border-color:#E8B4B0;background:#FDF5F4}
/* Answer actions: project link, 👍/👎, retry, follow-up questions, «جارٍ التفكير…» */
.cact{display:flex;flex-wrap:wrap;align-items:center;gap:6px 12px;margin-top:8px;white-space:normal}
.crate{display:inline-flex;align-items:center;gap:2px;margin:0;margin-inline-start:auto}
.crate button{border:none;background:none;color:var(--muted);width:32px;height:32px;border-radius:8px;display:inline-flex;align-items:center;justify-content:center;cursor:pointer}
.crate button:hover{background:#F1EEE8;color:var(--ink)}.crate button[aria-pressed="true"]{color:var(--navy);background:#E2E8EE}
.crate button:focus-visible,.cretry button:focus-visible,.cfollow button:focus-visible{outline:2px solid var(--navy);outline-offset:2px}
.crate .small{margin-inline-start:4px}
.cretry{margin:8px 0 0}.cretry button{border:1px solid #D9A9A4;background:#fff;color:#A3261F;border-radius:8px;padding:6px 12px;font:inherit;font-size:13px;min-height:36px;cursor:pointer}
.cfollow{display:flex;flex-wrap:wrap;gap:6px;margin:10px 0 0;padding-top:10px;border-top:1px dashed var(--line);white-space:normal}
.cfollow button{border:1px solid #CFC9BA;background:#F7F5F1;border-radius:999px;padding:5px 12px;font:inherit;font-size:13px;color:var(--navy);cursor:pointer;min-height:34px;text-align:start}
.cfollow button:hover,.csugg button:hover{background:#E2E8EE}
.cm.typing>div{color:var(--muted)}.cm.typing .dots{display:inline-flex;gap:4px;margin-inline-start:6px;vertical-align:middle}
.cm.typing .dots i{width:6px;height:6px;border-radius:50%;background:currentColor;animation:cdot 1.2s infinite ease-in-out}
.cm.typing .dots i:nth-child(2){animation-delay:.15s}.cm.typing .dots i:nth-child(3){animation-delay:.3s}
@keyframes cdot{0%,80%,100%{opacity:.25;transform:translateY(0)}40%{opacity:1;transform:translateY(-3px)}}
@media (prefers-reduced-motion:reduce){.cm.typing .dots i{animation:none;opacity:.6}}
.busy button,.busy input{pointer-events:none}.busy .cform button{opacity:.6}
@media (max-width:860px){.cvwrap{grid-template-columns:1fr}.cvlist{position:static;max-height:none}.cvscroll{max-height:45vh}.cvmain{height:auto;min-height:70vh;order:-1}.cvmsgs{max-height:60vh}}
/* Request kind help */
.khelp{margin-top:10px;font-size:13.5px;color:#424242}
.phead{display:flex;flex-wrap:wrap;align-items:flex-end;justify-content:space-between;gap:16px}
.pact{display:flex;flex-wrap:wrap;gap:10px;align-items:center}.pact>.btn{flex:0 0 auto;gap:8px;min-height:42px;padding:8px 18px;font-weight:500}
.stmenu{position:relative}.stmenu>summary{list-style:none}.stmenu>summary::-webkit-details-marker{display:none}
.stchip{display:inline-flex;align-items:center;gap:8px;border:1px solid #CFC9BA;background:#fff;color:var(--navy);border-radius:999px;padding:6px 14px;font-size:14px;min-height:42px;cursor:pointer}.stchip:hover{background:#F1EFEA}.stmenu[open] .caret{transform:rotate(180deg)}
.stpop{position:absolute;top:50px;left:0;z-index:30;width:min(340px,calc(100vw - 32px));background:#fff;border:1px solid var(--line);border-radius:12px;box-shadow:0 10px 30px rgba(22,63,95,.18);padding:8px}
.stopt{display:flex;align-items:center;gap:10px;padding:9px 10px;border-radius:8px;font-size:14px;cursor:pointer;min-height:40px}.stopt:hover{background:#F6F4EF}.stopt:has(input:checked){background:#F1EFEA;font-weight:600}.stopt input{width:18px;height:18px;margin:0}
.stfoot{border-top:1px solid var(--line2);margin-top:6px;padding:10px 10px 4px}.stfoot .field input{min-width:0;width:100%}.stfoot .actions{margin-top:10px}.stfoot .btn{flex:0 0 auto}
.clink{display:inline-flex;align-items:center;gap:6px;color:var(--navy);font-size:14px;font-weight:500;text-decoration:none;padding:6px 8px;border-radius:6px;min-height:40px}.clink:hover{background:#F1EFEA}
.dov{position:fixed;inset:0;z-index:60}.dov-bg{position:absolute;inset:0;background:rgba(15,30,45,.45)}
.drawer{position:absolute;top:0;bottom:0;left:0;width:min(560px,100vw);background:#fff;box-shadow:0 0 40px rgba(0,0,0,.2)}
.drawer>form{display:flex;flex-direction:column;height:100%}
.drawer header{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;padding:18px 24px;border-bottom:1px solid var(--line)}.drawer .dt{font-size:18px;font-weight:600}
.dx{font-size:24px;line-height:1;color:var(--muted);text-decoration:none;width:40px;height:40px;flex:0 0 40px;display:flex;align-items:center;justify-content:center;border-radius:8px;background:var(--bg)}.dx:hover{background:#E9E5DC;color:var(--ink)}
.dbody{padding:20px 24px;overflow:auto;flex:1}.dbody .flash{margin-bottom:14px}
.dgrid{display:grid;grid-template-columns:1fr 1fr;gap:14px}.dgrid .wide{grid-column:1/-1}.dgrid .field select,.dgrid .field input{min-width:0;width:100%}
.drawer footer{padding:14px 24px;border-top:1px solid var(--line);display:flex;gap:10px;background:#FAF9F6}.drawer footer .btn{flex:0 0 auto}
body:has(.dov){overflow:hidden}
.mbkinds{list-style:none;margin:12px 0 0;padding:0}.mbkinds li{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:10px 0;border-top:1px solid var(--line2)}.mbkinds li>div{display:flex;flex-direction:column;gap:2px;min-width:0}.mbkinds .num{font-size:18px;font-weight:700;color:var(--navy);flex:0 0 auto}
@media (max-width:640px){.dgrid{grid-template-columns:1fr}.pact{width:100%}.pact>.btn{flex:1 1 auto}.stpop{left:auto;right:0}[dir=ltr] .stpop{right:auto;left:0}}
.chead{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;margin-bottom:14px}.chead .h2{margin:0}
.hact{display:flex;flex-wrap:wrap;gap:8px}.hact .btn{flex:0 0 auto;gap:6px;min-height:40px;padding:6px 14px;color:var(--navy)}.hact .btn:hover{background:#F1EFEA}
.kinfo{display:inline-block;vertical-align:middle}.pkv:has(.kinfo){position:relative}.kinfo>summary{list-style:none;cursor:pointer;color:var(--navy);display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:50%}.kinfo>summary::-webkit-details-marker{display:none}.kinfo>summary:hover,.kinfo[open]>summary{background:#E2E8EE}
.kpop{position:absolute;top:28px;right:0;z-index:5;width:min(340px,100%);min-width:min(260px,calc(100vw - 48px));background:#fff;border:1px solid var(--line);border-radius:10px;box-shadow:0 6px 20px rgba(22,63,95,.14);padding:10px 12px;font-size:13px;line-height:1.7;color:var(--ink);font-weight:400}.kpop span{color:var(--muted)}.khelp>summary{cursor:pointer;color:var(--navy);font-weight:500;min-height:32px;display:flex;align-items:center}
.khelp dl{margin:6px 0 0;display:grid;gap:4px}.khelp dt{font-weight:600;color:var(--ink)}.khelp dd{margin:0 0 6px}.khelp p{margin:4px 0 0}
.works{list-style:none;margin:8px 0 0;padding:0;display:flex;flex-direction:column;gap:10px}.works li{display:flex;flex-wrap:wrap;gap:4px 10px;align-items:baseline;font-size:14px;color:var(--ink)}
.works .task{color:#424242}.works .ev{font-size:12.5px;color:var(--muted);flex-basis:100%}
main{padding-bottom:96px!important}
@media (max-width:860px){details.chat{left:16px;bottom:16px}[dir=ltr] details.chat{left:auto;right:16px}}
/* Team */
table.tedit{margin-top:8px}table.tedit td{vertical-align:middle;padding:6px 10px}table.tedit input[type=checkbox],table.tedit input[type=radio]{width:20px;height:20px}
tr.off td{color:var(--muted)}
/* Review queue */
.rvwrap{display:flex;flex-wrap:wrap;gap:16px;align-items:flex-start}
.rvlist{flex:1 1 300px;max-width:100%;display:flex;flex-direction:column;gap:10px}
.rvmain{flex:999 1 520px;min-width:0;display:flex;flex-direction:column;gap:16px}
.item{display:block;border:1px solid var(--line);background:#fff;border-radius:10px;padding:12px 14px;color:var(--ink);text-decoration:none}
.item:hover{border-color:#B9C5CF;color:var(--ink)}
.item.on{border-color:var(--navy);box-shadow:0 0 0 1px var(--navy);background:#EEF2F5}
.item .meta{display:flex;justify-content:space-between;gap:8px;font-size:12.5px;color:var(--muted)}
.item .subj{font-size:14.5px;font-weight:500;margin:4px 0 6px}
.mail{unicode-bidi:plaintext;background:#F7F5F1;border:1px solid var(--line2);border-radius:8px;padding:14px 16px;font-size:14.5px;line-height:1.8;white-space:pre-line;max-height:360px;overflow:auto}
.fields td{vertical-align:middle;padding:8px 10px}
.fields td:first-child{width:170px;color:#424242}
.fields input,.fields select{font:inherit;font-size:14px;border:1px solid #CFC9BA;border-radius:8px;padding:6px 10px;min-height:40px;width:100%;background:#fff;color:var(--ink)}
.match{margin-top:16px;border:1px solid var(--line);border-radius:10px;padding:14px 16px;display:flex;flex-wrap:wrap;gap:12px;justify-content:space-between;align-items:center}
.actions{display:flex;flex-wrap:wrap;gap:10px;margin-top:18px;align-items:center}
.actions label{display:flex;gap:8px;align-items:center;font-size:13px;color:var(--muted)}
.actions select{font:inherit;font-size:14px;border:1px solid #CFC9BA;border-radius:8px;padding:8px 10px;min-height:44px;background:#fff;color:var(--ink)}
.check{display:flex;gap:8px;align-items:center;font-size:13.5px;color:#424242;margin-top:12px}
.banner{display:flex;gap:12px;align-items:flex-start;padding:14px 16px;border-radius:12px;border:1px solid;border-inline-start-width:5px;font-size:14.5px;line-height:1.7}
.banner>svg{flex:0 0 auto;margin-top:2px}.banner>div{flex:1;min-width:0}.banner b{display:block;font-weight:600}.banner p{margin:4px 0 0}.banner ul{margin:6px 0 0;padding-inline-start:20px}
.banner.err{background:#FDECEC;border-color:#E7B4AF;border-inline-start-color:#A3261F;color:#7A1C16}
.banner.pdf{background:#FFF8E6;border-color:#EBD9A6;border-inline-start-color:#86784E;color:#4D3B00}
.banner.ok{background:#E6EFE9;border-color:#BFD8C6;border-inline-start-color:#3C7855;color:#2B5A3C}
.banner.muted{background:#F4F2EE;border-color:var(--line);border-inline-start-color:#A9A294;color:var(--muted)}
.banner .small{color:inherit;opacity:.85}.banner a{color:inherit;font-weight:600}
.bact{display:flex;flex-wrap:wrap;gap:8px;margin:10px 0 2px}.btn.link{border-color:transparent;background:none;text-decoration:underline;padding-inline:8px}
.prog{height:6px;border-radius:4px;background:#F1E4BF;overflow:hidden;margin:8px 0 4px;max-width:360px}.prog i{display:block;width:35%;height:100%;border-radius:4px;background:#86784E;animation:prog 1.6s ease-in-out infinite}
@keyframes prog{from{margin-inline-start:-35%}to{margin-inline-start:100%}}@media (prefers-reduced-motion:reduce){.prog i{animation:none;width:100%;opacity:.5}}
@media (max-width:560px){.bact .btn{flex:1 1 100%;justify-content:center}.banner{padding:12px}}
.why{margin:10px 0 0;padding:10px 12px;border-radius:8px;background:#F7F5F1;font-size:13.5px;line-height:1.8}.why b{font-weight:600}
.flag{display:inline-flex;align-items:center;gap:4px;margin-top:4px;margin-inline-end:6px;border-radius:999px;padding:2px 9px;font-size:12px;font-weight:500}
.flash{padding:10px 16px;border-radius:10px;font-size:14px}.flash.undo{display:flex;flex-wrap:wrap;gap:12px;align-items:center;margin:0}.flash.undo .btn{min-height:36px;padding:4px 14px}.flash.ok{background:#E6EFE9;color:#3C7855}.flash.err{background:#F8E3DC;color:var(--warn)}
.why{background:#EFEBE1;border:1px solid #D9D2BF;color:#4E4530;border-radius:10px;padding:10px 16px;font-size:14px}
@media (max-width:860px){
  .shell{flex-direction:column}
  .nav{flex:none;padding:14px 16px}.nav .stick{position:static;min-height:0;gap:10px}
  .nav .stick{flex-direction:row;flex-wrap:wrap;align-items:center;justify-content:space-between}
  .topbar{display:none}.lang-nav{display:block;margin-inline-start:auto}
  .brand{padding:0}.brand .bs{display:none}.menu-b{display:flex}.links,.who{display:none!important;flex-basis:100%}
  .menu-t:checked~.links,.menu-t:checked~.who{display:flex!important}.links{flex-direction:column}
  .who{margin-top:0;border-top:none;padding:0;display:flex;gap:12px;align-items:center}
  table.cards thead{display:none}table.cards tr{display:block;border-top:1px solid var(--line);padding:10px 0}
  .tbl{max-height:none}
  table.cards td{display:block;border:none;padding:2px 4px}table.cards td[data-l]::before{content:attr(data-l) ": ";color:var(--muted);font-size:12.5px}
}
${FB_CSS}</style></head><body><div class="shell">${nav}<main><div class="topbar">${langSwitch('lang-top')}</div>${feedbackFlash()}${body}</main></div>${VIEW === 'chat' ? '' : chatPanel()}${feedbackSendDrawer()}<script>${CHAT_SCRIPT}${FB_SCRIPT}</script></body></html>`;

// ---------- Landing page (لوحة المتابعة) ----------
function mainView() {
  const RANGES = [['year', 'هذا العام'], ['q', 'آخر 90 يوماً'], ['all', 'الكل']];
  const range = RANGES.some(([k]) => k === Q.range) ? Q.range : 'year';
  const since = range === 'year' ? `${YEAR}-01-01` : range === 'q' ? new Date(Date.parse(TODAY) - 90 * 864e5).toISOString().slice(0, 10) : '0000-01-01';
  const inRange = (d) => d && String(d).slice(0, 10) >= since;
  const rangeLabel = { year: `منذ 1 يناير ${YEAR}`, q: 'في آخر 90 يوماً', all: 'منذ البداية' }[range];
  const pills = RANGES.map(([k, l]) => `<a class="pill${k === range ? ' on' : ''}" href="${href({ range: k === 'year' ? '' : k })}"${k === range ? ' aria-current="true"' : ''}>${l}</a>`).join('');

  // KPI cards
  const closedInRange = projects.filter((p) => p.holder === 'CLOSED' && inRange(p.closedAt)).length;
  const typeCount = new Set(open.map((p) => p.type)).size;
  const stopped = open.filter((p) => p.holder === 'STOPPED').length;
  const overNow = open.filter((p) => overTarget(lastRound(p))).length;
  const periodTag = { year: 'هذا العام', q: 'آخر 90 يوماً', all: 'الكل' }[range];
  const kpis = `<div class="kpis">
    <a class="card gold kpi" href="${href({ view: 'projects', h: 'OPEN' })}"><div class="kl">المشاريع المفتوحة</div><div class="kv">${open.length}</div><div class="kn">${typeCount ? `في ${typeCount} ${typeCount > 2 && typeCount < 11 ? 'أنواع' : 'نوعاً'}` : 'لا توجد مشاريع مفتوحة'}</div><span class="go">عرض المشاريع ←</span></a>
    <a class="card gold kpi" href="${href({ view: 'projects', h: 'CLOSED' })}"><span class="ptag">${periodTag}</span><div class="kl">صدر ${range === 'year' ? 'هذا العام' : range === 'q' ? 'في آخر 90 يوماً' : 'إجمالاً'}</div><div class="kv">${closedInRange}</div><div class="kn">${rangeLabel}</div><span class="go">عرض المشاريع ←</span></a>
    <a class="card gold kpi" href="${href({ view: 'projects', h: 'STOPPED' })}"><div class="kl">موقوفة</div><div class="kv">${stopped}</div><div class="kn">بانتظار تعليمات</div><span class="go">عرض المشاريع ←</span></a>
    <a class="card alert kpi" href="${href({ view: 'projects', h: 'OVER' })}"><div class="kl"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#B4441B" stroke-width="2" aria-hidden="true"><path d="M12 8v5M12 16.5v.5"/><circle cx="12" cy="12" r="9"/></svg>متجاوزة لمؤشر مدة الرد</div><div class="kv">${overNow}</div><div class="kn">جولات لم يُرد عليها تخطت المستهدف</div><span class="go">عرض المشاريع ←</span></a>
  </div>`;

  // Response-time KPI by department and request kind: targets are set per department (only إدارة التشريعات المحلية
  // so far: 20 working days for دراسة التشريعات, 5 for طلب آراء تشريعية أو موافاة بقوانين أو مستندات).
  const kindOf = (p) => p.nature || (p.targetNote === 'NATURE_ASSUMED' ? 'LEGISLATIVE' : '');
  const rounds = projects.flatMap((p) => (p.rounds || []).map((r) => ({ ...r, project: p }))).filter((r) => r.target != null);
  const groupsK = new Map();
  for (const r of rounds) {
    const k = [r.project.officeDept || r.project.officeSector || '', kindOf(r.project), r.target].join('|');
    if (!groupsK.has(k)) groupsK.set(k, []);
    groupsK.get(k).push(r);
  }
  const daysTxt = (n) => (n == null ? '—' : daysWord(n));
  let allWithin = 0, allTotal = 0;
  const slaRows = [...groupsK.entries()].sort((x, y) => x[0].localeCompare(y[0], 'ar') || y[1][0].target - x[1][0].target).map(([k, rs]) => {
    const [unit, kind] = k.split('|');
    const t = rs[0].target;
    const replied = rs.filter((r) => r.replied && inRange(r.received));
    const within = replied.filter((r) => r.workingDays <= t).length;
    allWithin += within; allTotal += replied.length;
    const openOver = rs.filter((r) => overTarget(r) && r.project.holder !== 'CLOSED').length;
    const assumed = rs.some((r) => !r.project.nature);
    return `<div><div class="row" style="font-size:14px;margin-bottom:6px"><span title="${esc(kind ? KIND_WHAT[kind] : '')}"><b>${esc(kind ? KIND_SHORT[kind] : 'كل الطلبات')}</b> <span class="small">· ${esc(unit)} · المستهدف ${daysTxt(t)}${assumed ? ' · يشمل مشاريع لم يُحدَّد نوع طلبها' : ''}</span></span>
      <span><b>${replied.length ? Math.round(pct(within, replied.length)) + '%' : '—'}</b> <span class="small">ضمن المؤشر (${within} من ${replied.length}) · المتوسط ${daysTxt(avg(replied.map((r) => r.workingDays)))} · متجاوز حالياً ${openOver}</span></span></div>
      <div class="track" style="height:14px" title="${within} من ${replied.length} ضمن المؤشر"><i style="height:14px;background:#163F5F;width:${pct(within, replied.length)}%"></i><i style="height:14px;background:#B4441B;width:${pct(replied.length - within, replied.length)}%;margin-inline-start:${replied.length - within ? 2 : 0}px"></i></div></div>`;
  }).join('') || '<p class="empty">لا توجد جولات لها مؤشر بعد</p>';
  // Open projects without a target: departments with no target yet, and projects with no department.
  const noKpi = new Map();
  for (const p of open) if (p.targetNote === 'NO_KPI') { const u = p.officeDept || p.officeSector || '—'; noKpi.set(u, (noKpi.get(u) || 0) + 1); }
  const noDept = open.filter((p) => p.targetNote === 'NO_DEPARTMENT').length;
  const noKind = open.filter((p) => p.targetNote === 'NATURE_ASSUMED').length;
  const gaps = [
    noKpi.size ? `لا يوجد مؤشر بعد: ${[...noKpi.entries()].map(([u, n]) => `${esc(u)} (${n})`).join('، ')}` : '',
    noDept ? `${noDept} ${noDept === 1 ? 'مشروع مفتوح' : 'مشاريع مفتوحة'} بلا إدارة مختصة، فلا مؤشر ${noDept === 1 ? 'له' : 'لها'}` : '',
    noKind ? `${noKind} ${noKind === 1 ? 'مشروع' : 'مشاريع'} بلا نوع طلب، احتُسب ${noKind === 1 ? 'له' : 'لها'} مؤشر دراسة التشريعات` : '',
  ].filter(Boolean);
  const gapsHtml = gaps.length ? `<div class="box" style="font-size:13.5px">${gaps.map((g) => `<div>${g}</div>`).join('')}</div>` : '';
  const sla = `<section class="card gold"><div class="row" style="align-items:flex-start;gap:12px"><div><h2 class="h2">مؤشر مدة الرد على الموضوع <span class="ptag" style="position:static;vertical-align:middle">${periodTag}</span></h2>
    <p class="sub">من تاريخ الورود إلى تاريخ الرد في كل جولة، بأيام العمل مع استبعاد العطل الرسمية</p></div>
    <div style="font-size:14px"><span class="small">ضمن المؤشر ${range === 'year' ? 'هذا العام' : range === 'q' ? 'في آخر 90 يوماً' : 'إجمالاً'}: </span><b style="font-size:22px">${allTotal ? Math.round(pct(allWithin, allTotal)) + '%' : '—'}</b> <span class="small">(${allWithin} من ${allTotal} رداً)</span></div></div>
    <div class="stack" style="gap:18px">${slaRows}${gapsHtml}<div class="legend"><span><i class="sw" style="background:#163F5F"></i>رُدّ عليها ضمن المؤشر</span><span><i class="sw" style="background:#B4441B"></i>رُدّ عليها بعد المؤشر</span></div>${kindHelp(false)}</div></section>`;

  // Waiting place, with sector → department drill-down for the office and for external sectors.
  const maxHolder = Math.max(1, ...HOLDERS.map(([k]) => open.filter((p) => p.holder === k).length));
  const tree = (items, sectorKey, deptKey, note) => {
    const total = items.length || 1;
    const groups = new Map();
    for (const p of items) {
      const s = p[sectorKey] || 'غير محدد';
      if (!groups.has(s)) groups.set(s, { items: [], depts: new Map() });
      const g = groups.get(s); g.items.push(p);
      if (p[deptKey]) { if (!g.depts.has(p[deptKey])) g.depts.set(p[deptKey], []); g.depts.get(p[deptKey]).push(p); }
    }
    const stat = (list) => { const d = avg(list.map((p) => p.ageDays).filter((x) => x != null)); const o = list.filter((p) => overTarget(lastRound(p))).length; return { d, o }; };
    return `<div class="tree">${note ? `<p class="small" style="margin:0">${note}</p>` : ''}${[...groups.entries()].sort((a, b) => b[1].items.length - a[1].items.length).map(([name, g]) => {
      const s = stat(g.items);
      return `<div><div class="row" style="font-size:13.5px;margin-bottom:4px"><span style="font-weight:600">${esc(name)}</span><span><b>${g.items.length}</b>${s.d != null ? ` <span class="small">· متوسط ${s.d} يوماً</span>` : ''}${s.o ? ` <span class="over">· ${s.o} متجاوزة</span>` : ''}</span></div>
        <div class="track" style="height:8px"><i style="height:8px;background:#45657F;width:${pct(g.items.length, total)}%"></i></div>
        <div class="depts">${[...g.depts.entries()].map(([dn, dl]) => { const t = stat(dl); return `<div><div class="row" style="font-size:13px;color:#424242;margin-bottom:3px"><span>${esc(dn)}</span><span><b>${dl.length}</b>${t.d != null ? ` · ${t.d} يوماً` : ''}${t.o ? ` <span class="over">· ${t.o} متجاوزة</span>` : ''}</span></div><div class="track" style="height:6px"><i style="height:6px;background:#7E95A7;width:${pct(dl.length, total)}%"></i></div></div>`; }).join('')}</div></div>`;
    }).join('')}</div>`;
  };
  const holders = HOLDERS.map(([k, label, color]) => {
    const list = open.filter((p) => p.holder === k);
    const d = avg(list.map((p) => p.ageDays).filter((x) => x != null));
    const head = `<div class="row" style="font-size:14px;margin-bottom:6px"><span style="display:flex;align-items:center;gap:8px"><i class="sw" style="background:${color}"></i>${label}</span><span><b>${list.length}</b>${d != null ? ` <span class="small">· متوسط ${d} يوماً</span>` : ''}</span></div>
      <div class="track" style="height:12px"><i style="height:12px;background:${color};width:${pct(list.length, maxHolder)}%"></i></div>`;
    const drill = (k === 'OFFICE' || k === 'SECTOR') && list.length
      ? `<details class="drill"${k === 'OFFICE' ? ' open' : ''}><summary><span class="show">عرض</span><span class="hide">إخفاء</span>&nbsp;التفصيل حسب القطاع والإدارة</summary>${k === 'OFFICE' ? tree(list, 'officeSector', 'officeDept') : tree(list, 'extSector', 'extDept')}</details>` : '';
    return `<div>${head}${drill}</div>`;
  }).join('');
  const waiting = `<section class="card"><h2 class="h2">حالة الانتظار حسب الجهة</h2>
    <p class="sub">المشاريع المفتوحة حسب الجهة التي لديها المشروع الآن، مع متوسط أيام الانتظار. ما لدى الشؤون القانونية والتشريعات وما مع القطاع يُفصَّلان حسب القطاع والإدارة.</p>
    <div class="stack">${holders}</div></section>`;

  // Age of open projects
  const BUCKETS = [['أقل من 30 يوماً', 0, 30, '#B9C5CF'], ['30 إلى 90', 30, 90, '#7E95A7'], ['90 إلى 180', 90, 180, '#45657F'], ['أكثر من 180', 180, Infinity, '#163F5F']];
  const ages = BUCKETS.map(([label, lo, hi, color]) => ({ label, color, n: open.filter((p) => p.ageDays != null && p.ageDays >= lo && p.ageDays < hi).length }));
  const maxAge = Math.max(1, ...ages.map((a) => a.n));
  const aging = `<section class="card"><h2 class="h2">أعمار المشاريع المفتوحة</h2><p class="sub">عدد المشاريع حسب المدة منذ أول ورود</p>
    <div class="cols" style="gap:20px">${ages.map((a) => `<div title="${a.label}: ${a.n}"><b>${a.n}</b><i style="display:block;width:100%;max-width:72px;border-radius:4px 4px 0 0;background:${a.color};height:${(a.n / maxAge) * 150}px"></i></div>`).join('')}</div>
    <div class="collabels" style="gap:20px">${ages.map((a) => `<div>${a.label}</div>`).join('')}</div></section>`;

  // Open projects by type, split by waiting place
  const byType = new Map();
  for (const p of open) { const t = byType.get(p.type) || { OFFICE: 0, ENTITY: 0, SECTOR: 0, STOPPED: 0, total: 0 }; t[p.holder] = (t[p.holder] || 0) + 1; t.total++; byType.set(p.type, t); }
  const maxType = Math.max(1, ...[...byType.values()].map((t) => t.total));
  const typeRows = [...byType.entries()].sort((a, b) => b[1].total - a[1].total).map(([name, t]) => `<div class="typerow"><span>${esc(name)}</span>
    <div class="segs">${HOLDERS.filter(([k]) => t[k]).map(([k, l, c]) => `<i title="${esc(name)} · ${l}: ${t[k]}" style="background:${c};width:${pct(t[k], maxType)}%"></i>`).join('')}</div><b style="text-align:left">${t.total}</b></div>`).join('')
    || '<p class="empty">لا توجد مشاريع مفتوحة بعد</p>';
  const types = `<section class="card"><div class="row" style="gap:12px;align-items:flex-start"><div><h2 class="h2">المشاريع المفتوحة حسب النوع</h2><p class="sub">مقسمة حسب مكان الانتظار</p></div>
    <div class="legend" style="color:var(--ink)">${HOLDERS.map(([, l, c]) => `<span><i class="sw" style="background:${c}"></i>${l}</span>`).join('')}</div></div>
    <div style="display:flex;flex-direction:column;gap:8px;margin-top:16px">${typeRows}</div></section>`;

  // Received and completed per month, this year
  const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
  const lastMonth = Number(TODAY.slice(5, 7));
  const mon = (d) => (d && String(d).slice(0, 4) === YEAR ? Number(String(d).slice(5, 7)) : 0);
  const months = MONTHS.slice(0, lastMonth).map((label, i) => ({ label, inn: projects.filter((p) => mon(p.firstReceivedAt) === i + 1).length, out: projects.filter((p) => p.holder === 'CLOSED' && mon(p.closedAt) === i + 1).length }));
  const maxM = Math.max(1, ...months.flatMap((m) => [m.inn, m.out]));
  const monthly = `<section class="card"><div class="row" style="gap:12px"><div><h2 class="h2">الوارد والمنجز شهرياً</h2><p class="sub">${YEAR}، عدد المشاريع</p></div>
    <div class="legend" style="color:var(--ink)"><span><i class="sw" style="background:#163F5F"></i>وارد</span><span><i class="sw" style="background:#86784E"></i>منجز (صدر، انتهى، مغلق)</span></div></div>
    <div class="scroll"><div style="min-width:480px"><div class="months">${months.map((m) => `<div><i title="${m.label} · وارد: ${m.inn}" style="background:#163F5F;height:${(m.inn / maxM) * 150}px"></i><i title="${m.label} · منجز: ${m.out}" style="background:#86784E;height:${(m.out / maxM) * 150}px"></i></div>`).join('')}</div>
    <div class="mlabels">${months.map((m) => `<div>${m.label}</div>`).join('')}</div></div></div></section>`;

  // Workload per consultant (open projects assigned)
  // Workload per consultant (open projects assigned), with what each one works on as read from the emails.
  const load = new Map();
  for (const p of open) for (const m of p.team || []) {
    if (!load.has(m.name)) load.set(m.name, []);
    load.get(m.name).push({ p, task: m.task });
  }
  const team = [...load.entries()].sort((a, b) => b[1].length - a[1].length).slice(0, 8);
  const maxT = Math.max(1, ...team.map(([, l]) => l.length));
  const workload = `<section class="card"><h2 class="h2">عبء العمل لكل مستشار</h2><p class="sub">المشاريع المفتوحة المسندة، وما يعمل عليه كلٌّ منهم من واقع الرسائل</p>
    <div style="display:flex;flex-direction:column;gap:12px;margin-top:18px">${team.map(([name, l]) => `<div><div class="team"><span>${esc(name)}</span><div class="track" style="height:12px"><i style="height:12px;background:#163F5F;width:${pct(l.length, maxT)}%"></i></div><b style="text-align:left">${l.length}</b></div>
      <details class="more" style="margin-top:4px"><summary class="small">على ماذا يعمل</summary><ul class="works">${l.map(({ p, task }) => `<li><a href="${href({ view: 'project', ref: p.ref })}">${esc(p.ref)}</a><span>${esc(p.title)}</span>${task ? `<span class="task">· ${esc(task)}</span>` : ''}</li>`).join('')}</ul></details></div>`).join('')
      || '<p class="empty">لم يُسند أي مشروع مفتوح إلى مستشار بعد</p>'}</div></section>`;

  // Entities with the most open projects, and the average wait while the project is with them
  const ent = new Map();
  for (const p of open) {
    if (!p.entity) continue;
    const e = ent.get(p.entity) || { n: 0, waits: [] }; e.n++;
    const r = lastRound(p);
    if (p.holder === 'ENTITY' && r && r.replied) e.waits.push(Math.round((Date.parse(TODAY) - Date.parse(String(r.replied).slice(0, 10))) / 864e5));
    ent.set(p.entity, e);
  }
  const entRows = [...ent.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 6)
    .map(([name, e]) => `<tr><td>${esc(name)}</td><td>${e.n}</td><td>${avg(e.waits) ?? '—'}</td></tr>`).join('') || '<tr><td colspan="3" class="empty">لا توجد مشاريع مفتوحة لدى جهات</td></tr>';
  const entities = `<section class="card"><h2 class="h2">الجهات الأكثر مشاريع مفتوحة</h2><p class="sub">مع متوسط أيام الانتظار لدى الجهة (أيام تقويمية)</p>
    <div class="scroll" style="margin-top:10px"><table><thead><tr><th>الجهة</th><th>مفتوحة</th><th>متوسط الانتظار (يوم)</th></tr></thead><tbody>${entRows}</tbody></table></div></section>`;

  // Watch list: overdue first, then oldest
  const watchRows = [...open].sort((a, b) => (overTarget(lastRound(b)) - overTarget(lastRound(a))) || ((b.ageDays || 0) - (a.ageDays || 0))).slice(0, 10)
    .map((p) => { const r = lastRound(p); return `<tr><td class="ref"><a href="${href({ view: 'project', ref: p.ref })}">${esc(p.ref)}</a></td><td>${esc(p.title)}</td><td data-l="النوع">${esc(p.type)}</td><td data-l="الجهة">${esc(p.entity || '—')}</td><td data-l="الإدارة المختصة" style="font-size:13px;color:#424242">${esc(p.officeDept || p.officeSector || '—')}</td><td data-l="لدى">${chip(p.holder, true)}</td>`
      + `<td data-l="الجولة الحالية"${overTarget(r) ? ' class="over"' : ''}>${r ? `الجولة ${r.n}: ${r.workingDays}${r.target != null ? ` من ${r.target}` : ''} يوم عمل` : '—'}</td><td data-l="أيام" style="font-weight:600;color:var(--warn)">${p.ageDays ?? '—'}</td></tr>`; }).join('')
    || '<tr><td colspan="8" class="empty">لا توجد مشاريع مفتوحة</td></tr>';
  const watch = `<section class="card"><div class="row" style="align-items:baseline;gap:12px"><div><h2 class="h2">قائمة المتابعة</h2><p class="sub">أقدم المشاريع وأكثرها تجاوزاً للمدة</p></div><a href="${href({ view: 'projects' })}" style="font-size:14px">كل المشاريع</a></div>
    <div class="scroll" style="margin-top:10px"><table class="cards"><thead><tr><th>المرجع</th><th>المشروع</th><th>النوع</th><th>الجهة</th><th>الإدارة المختصة</th><th>لدى</th><th>الجولة الحالية</th><th>العمر (يوم)</th></tr></thead><tbody>${watchRows}</tbody></table></div></section>`;

  const updated = D.generatedAt ? when(D.generatedAt) : '—';
  return page('لوحة المتابعة', `<div class="head"><div><h1>لوحة متابعة المشاريع التشريعية</h1><p class="sub">حالة المشاريع القانونية · آخر تحديث ${esc(updated)} · المشاريع السرية غير معروضة</p></div>
    <div style="display:flex;flex-direction:column;gap:4px;align-items:flex-end"><div class="pills" role="group" aria-label="الفترة">${pills}</div><span class="small">تؤثر الفترة على البطاقات المعلّمة بها فقط</span></div></div>
    ${review.length ? `<div class="why">${review.length} ${review.length === 1 ? 'رسالة' : 'رسائل'} بانتظار المراجعة · <a href="${href({ view: 'review' })}">افتح قائمة المراجعة</a></div>` : ''}
    ${kpis}${watch}${sla}<div class="grid2">${waiting}${aging}</div>${types}${monthly}<div class="grid2">${workload}${entities}</div>
    <p class="note">مدة الجولة بأيام العمل بعد تاريخ الورود حتى الرد أو اليوم، دون السبت والأحد والعطل الرسمية.</p>`);
}

// ---------- Projects list (المشاريع) ----------
function projectsView() {
  const q = String(Q.q || '').trim();
  const h = String(Q.h || '');
  const type = String(Q.type || ''), dept = String(Q.dept || ''), ent = String(Q.ent || ''), who = String(Q.who || '');
  const sort = ['round', 'days', 'age', 'ref'].includes(Q.s) ? Q.s : 'round';
  const keep = { view: 'projects', q, type, dept, ent, who, h, s: Q.s };
  const link = (change) => href({ ...keep, ...change });
  const daysBetween = (a, b) => Math.round((Date.parse(String(b).slice(0, 10)) - Date.parse(String(a).slice(0, 10))) / 864e5);
  const waiting = (p) => { const r = lastRound(p); return p.holder === 'CLOSED' || !r || !r.received ? null : Math.max(0, daysBetween(r.received, TODAY)); };
  const holderOk = (p, k) => !k || (k === 'OPEN' ? p.holder !== 'CLOSED' : k === 'OVER' ? p.holder !== 'CLOSED' && overTarget(lastRound(p)) : p.holder === k);
  // Every filter except the waiting place, so the place pills can show their counts.
  const base = projects.filter((p) => {
    const text = [p.ref, p.title, p.type, p.status, p.entity, unitOf(p), p.lastAction].join(' ');
    return (!q || text.includes(q)) && (!type || p.typeCode === type) && (!dept || p.officeDept === dept || p.officeSector === dept)
      && (!ent || p.entity === ent) && (!who || (p.members || []).includes(who));
  });
  const score = (p) => { const r = lastRound(p); if (!r || r.replied || p.holder === 'CLOSED') return -1; return overTarget(r) ? 1000 + r.workingDays - r.target : r.target ? r.workingDays / r.target : 0; };
  const cmp = { round: (a, b) => score(b) - score(a), days: (a, b) => (waiting(b) ?? -1) - (waiting(a) ?? -1), age: (a, b) => (b.ageDays ?? -1) - (a.ageDays ?? -1), ref: (a, b) => String(a.ref).localeCompare(String(b.ref)) }[sort];
  const list = base.filter((p) => holderOk(p, h)).sort(cmp);

  const PLACES = [['', 'الكل', '#CFC9BA'], ...HOLDERS.map(([k, , c]) => [k, HOLDER_SHORT[k], c]), ['CLOSED', 'منجز', '#3C7855']];
  const pills = PLACES.map(([k, l, c]) => `<a class="pill${h === k ? ' on' : ''}" href="${link({ h: k })}"${h === k ? ' aria-current="true"' : ''}><span class="sw" style="background:${c}"></span>${l}<span style="opacity:.75;margin-inline-start:6px">${base.filter((p) => holderOk(p, k)).length}</span></a>`).join('')
    + (h === 'OVER' || h === 'OPEN' ? `<a class="pill on" href="${link({ h: '' })}">${h === 'OVER' ? 'متجاوزة لمؤشر مدة الرد' : 'المفتوحة'}<span style="opacity:.75;margin-inline-start:6px">${list.length}</span></a>` : '');

  const typeName = (c) => ((LISTS.types || []).find((t) => t.code === c) || {}).name || c;
  const PLACE_NAME = { OPEN: 'المفتوحة', OVER: 'متجاوزة لمؤشر مدة الرد', ...HOLDER_SHORT };
  const active = [[q, 'بحث: ' + q, { q: '' }], [type, 'النوع: ' + typeName(type), { type: '' }], [dept, 'الإدارة: ' + dept, { dept: '' }], [ent, 'الجهة: ' + ent, { ent: '' }], [who, 'المستشار: ' + who, { who: '' }], [h, 'لدى: ' + (PLACE_NAME[h] || h), { h: '' }]]
    .filter(([v]) => v).map(([, l, ch]) => `<a class="chip fchip" href="${link(ch)}" title="إزالة هذا الشرط">${esc(l)} <span aria-hidden="true">×</span></a>`).join('');
  const options = (items, current, all) => `<option value="">${all}</option>` + items.map(([v, l]) => `<option value="${esc(v)}"${v === current ? ' selected' : ''}>${esc(l)}</option>`).join('');
  const uniq = (a) => [...new Set(a.filter(Boolean))].sort((x, y) => x.localeCompare(y, 'ar'));
  const depts = uniq([...(LISTS.departments || []).map((d) => d.name), ...projects.map((p) => p.officeDept)]);
  const members = uniq(projects.flatMap((p) => p.members || []));
  const entities = uniq([...(LISTS.entities || []), ...projects.map((p) => p.entity)]);
  const extraOn = ent || who;
  const filters = `<form class="card filters" method="get" action="?"><input type="hidden" name="view" value="projects"><input type="hidden" name="h" value="${esc(h)}"><input type="hidden" name="s" value="${esc(Q.s || '')}">
    <div class="frow"><label class="field" style="flex:1 1 260px">بحث<input name="q" type="search" value="${esc(q)}" placeholder="العنوان أو المرجع أو الجهة"></label>
      <label class="field">نوع المشروع<select name="type">${options((LISTS.types || []).map((t) => [t.code, t.name]), type, 'كل الأنواع')}</select></label>
      <label class="field">القطاع أو الإدارة<select name="dept">${options(depts.map((d) => [d, d]), dept, 'كل القطاعات والإدارات')}</select></label>
      <button class="btn primary" type="submit">تطبيق</button></div>
    <details class="more"${extraOn ? ' open' : ''}><summary>+ تصفية إضافية (الجهة، المستشار)</summary>
      <div class="frow" style="margin-top:8px"><label class="field">الجهة المعنية<select name="ent">${options(entities.map((e) => [e, e]), ent, 'كل الجهات')}</select></label>
        <label class="field">المستشار<select name="who">${options(members.map((m) => [m, m]), who, 'الكل')}</select></label></div></details>
    ${active ? `<div class="factive">التصفية الحالية: ${active}<a href="${href({ view: 'projects', s: Q.s })}">مسح الكل</a></div>` : ''}</form>`;

  const sortTh = (id, label) => `<th${id === 'days' || id === 'age' ? ' class="num"' : ''}><a class="sort${sort === id ? ' on' : ''}" href="${link({ s: id })}"${sort === id ? ' aria-sort="descending"' : ''}>${label} ↕</a></th>`;
  const backQs = href(keep).slice(1);
  const rows = list.map((p) => {
    const r = lastRound(p);
    const over = overTarget(r);
    const [bg, fg] = HOLDER_CHIP[p.holder] || ['#EEE', '#333'];
    const color = (HOLDERS.find(([k]) => k === p.holder) || [, , '#3C7855'])[2];
    const roundTxt = r ? `الجولة ${r.n}: ${r.workingDays}${r.target != null ? ` من ${r.target}` : ''} يوم عمل${r.replied ? ' (رُدّ عليها)' : over ? ' · متجاوزة' : ''}` : '—';
    const hist = (p.rounds || []).map((x) => `<li>الجولة ${x.n}: ورد ${day(x.received)}${x.replied ? `، رُدّ ${day(x.replied)}` : '، بانتظار الرد'} · ${x.workingDays} يوم عمل${x.target != null ? ` (المؤشر ${x.target})` : ''}</li>`).join('');
    const w = waiting(p);
    return `<tr class="r"><td class="ref"><a class="stretch" href="${href({ view: 'project', ref: p.ref, back: backQs })}">${esc(p.ref)}</a></td>`
      + `<td style="min-width:200px">${esc(p.title)}<div class="small">${esc(p.lastAction || '')}</div>${(p.readIssues || []).length ? '<span class="flag" style="background:#FDECEC;color:#A3261F">لم تُقرأ رسالة كاملة</span>' : ''}${(p.pdf || []).some((x) => x.state === 'PENDING') ? '<span class="flag" style="background:#FFF4DB;color:#6B4E00">مرفق PDF بانتظار قرارك</span>' : (p.pdf || []).some((x) => x.state === 'REQUESTED') ? '<span class="flag" style="background:#FFF4DB;color:#6B4E00">جارٍ قراءة المرفق</span>' : ''}</td>`
      + `<td data-l="النوع" class="nowrap">${esc(p.type)}</td><td data-l="الإدارة المختصة">${esc(p.officeDept || p.officeSector || '—')}</td><td data-l="الجهة">${esc(p.entity || '—')}</td>`
      + `<td data-l="لدى"><span class="chip" style="background:${bg};color:${fg}"><span class="sw" style="background:${color}"></span>${esc(HOLDER_SHORT[p.holder] || p.holder)}</span>${p.holder === 'SECTOR' && (p.extSector || p.extDept) ? `<div class="small">${esc([p.extSector, p.extDept].filter(Boolean).join(' ← '))}</div>` : ''}</td>`
      + `<td data-l="الجولة الحالية"><span class="chip wrap" style="background:${over ? '#FDECEC' : '#F1EFEA'};color:${over ? '#A3261F' : '#424242'}">${esc(roundTxt)}</span></td>`
      + `<td data-l="أيام الانتظار" class="num" style="font-weight:600">${w ?? '—'}</td></tr>`;
  }).join('') || `<tr><td colspan="8" class="empty">${projects.length ? 'لا توجد مشاريع تطابق التصفية' : 'لا توجد مشاريع بعد. أرسل بريداً تجريبياً وشغّل سير العمل.'}</td></tr>`;
  return page('المشاريع', `<div class="head"><div><h1>المشاريع</h1><p class="sub">كل المشاريع غير السرية · ${list.length} مشروعاً معروضاً من ${projects.length} · اضغط على أي مشروع لفتح صفحته</p></div></div>
    ${filters}
    <div class="pills" role="group" aria-label="لدى من المشروع">${pills}</div>
    <div class="card tbl" style="padding:0"><table class="cards"><thead><tr>${sortTh('ref', 'المرجع')}<th>عنوان المشروع</th><th>النوع</th><th>الإدارة المختصة</th><th>الجهة المعنية</th><th>لدى</th>${sortTh('round', 'الجولة الحالية')}${sortTh('days', 'أيام الانتظار')}</tr></thead><tbody>${rows}</tbody></table></div>
    <p class="note">يظهر عدد أيام الجولة الحالية بالأحمر فقط عند تجاوز مؤشر مدة الرد (إدارة التشريعات المحلية: 20 يوم عمل لدراسة التشريعات، و5 أيام لطلب الآراء التشريعية أو الموافاة بقوانين أو مستندات؛ ولا يوجد مؤشر بعد للإدارات الأخرى). أيام الانتظار أيام تقويمية منذ ورود الجولة الحالية، ومدة الجولة بأيام العمل دون السبت والأحد والعطل الرسمية.</p>`);
}

// ---------- Review queue (قائمة المراجعة) ----------
// Why the agent chose the type and nature, the wording signals it was given, and the rounds it found in the chain.
function whyBox(r) {
  const NAT = { LEGISLATIVE: 'تشريعي', NON_LEGISLATIVE: 'غير تشريعي' };
  const typeName = (c) => ((LISTS.types || []).find((t) => t.code === c) || {}).name || NAT[c] || c;
  const sig = r.signals || {};
  const sigTxt = [...(sig.type || []).slice(0, 2), ...(sig.nature || []).slice(0, 1)].map((x) => `${typeName(x.value)}: ${(x.evidence || []).join('، ')}`).join(' · ');
  const dAr = (v) => { const t = String(v || '').slice(0, 10).split('-').map(Number); return t.length === 3 && t[0] ? `${t[2]} ${AR_MONTHS[t[1] - 1]}` : '—'; };
  const rounds = (r.rounds || []).map((x, i) => `الجولة ${i + 1}: ورد ${dAr(x.receivedAt)}${x.repliedAt ? `، رُدّ ${dAr(x.repliedAt)}` : '، بانتظار الرد'}`).join(' · ');
  const comp = r.completion && r.completion.found ? (r.completion.verified ? `منجز: صدر بريد من ${r.completion.from} إلى ${r.completion.to}${r.completion.date ? ` بتاريخ ${r.completion.date}` : ''}`
      : r.completion.reopened ? `صدر بريد من ${r.completion.from} إلى ${r.completion.to}، لكن ورد بعده طلب جديد بتاريخ ${r.completion.reopened.date || '—'}، فلا يُعدّ منجزاً`
      : `رسالة تذكر الإنجاز من ${r.completion.from || '—'}، لكنها لم تصدر من العمليات القانونية أو مكتب المدير العام إلى الجهة الطالبة أو خارج الشؤون القانونية`)
    : r.completion && r.completion.outgoingNotFinal ? `صدر بريد إلى ${r.completion.outgoingNotFinal.to} بتاريخ ${r.completion.outgoingNotFinal.date || '—'} لكنه لا يفيد الإنجاز (استيضاح أو رد مرحلي)، فلا يُعدّ منجزاً` : '';
  const lines = [
    r.typeReason ? ['سبب النوع', r.typeReason] : null, r.natureReason ? [`سبب الطابع${r.nature ? ` (${KIND[r.nature]}: ${KIND_WHAT[r.nature]})` : ''}`, r.natureReason] : null,
    (r.assignees || []).length ? ['من يعمل عليه', r.assignees.map((a) => a.name + (a.task ? ` (${a.task})` : '') + (a.lead ? ' · المسؤول' : '')).join('، ')] : null,
    sigTxt ? ['مؤشرات النص', sigTxt] : null,
    rounds ? ['الجولات من سلسلة الرسائل', rounds] : r.datesFrom === 'model' ? ['التواريخ', 'من نص الرسالة (لم تُقرأ من ترويسات السلسلة)'] : null,
    comp ? ['الإنجاز', comp] : null,
  ].filter(Boolean);
  return lines.length ? `<div class="why">${lines.map(([k, v]) => `<div><b>${k}:</b> ${esc(v)}</div>`).join('')}</div>` : '';
}

function reviewView() {
  const INTENT = { new_project: 'مشروع جديد', update_project: 'تحديث مشروع قائم', not_relevant: 'غير متعلق' };
  const REASON = { conf: ['مشروع سري محتمل', '#EEEAF4', '#5B4B78'], match: ['تطابق غير مؤكد', '#EFEBE1', '#5C5236'], new: ['مشروع جديد محتمل', '#E2E8EE', '#163F5F'], low: ['ثقة منخفضة', '#EFEBE1', '#5C5236'] };
  const reasonOf = (r) => (r.hidden ? 'conf' : r.intent === 'new_project' ? 'new' : r.intent === 'update_project' ? 'match' : 'low');
  const reasonChip = (r) => REASON[reasonOf(r)];
  const confChip = (c) => (c == null || isNaN(Number(c)) ? ['—', '#F1EFEA', '#5A5A5A'] : c >= 0.9 ? [Math.round(c * 100) + '%', '#E3F0F1', '#06626A'] : c >= 0.7 ? [Math.round(c * 100) + '%', '#EFEBE1', '#5C5236'] : [Math.round(c * 100) + '%', '#FDECEC', '#A3261F']);
  // How long an email has waited, from the time of this page.
  const NOW = Date.parse(D.generatedAt || new Date().toISOString());
  const age = (v) => { const m = Math.max(0, Math.round((NOW - Date.parse(v)) / 6e4)); return m < 60 ? [`منذ ${m} دقيقة`, false] : m < 48 * 60 ? [`منذ ${Math.round(m / 60)} ساعة`, m >= 24 * 60] : [`منذ ${Math.round(m / 1440)} يوماً`, true]; };
  const rf = ['conf', 'match', 'new', 'low'].includes(Q.r) ? Q.r : '';
  // Possibly confidential first, then the oldest.
  const queue = [...review].sort((a, b) => (b.hidden === true) - (a.hidden === true) || Date.parse(a.receivedAt) - Date.parse(b.receivedAt));
  const shown = queue.filter((r) => !rf || reasonOf(r) === rf);

  let flash = '';
  try {
    const r0 = $('Save review').first().json.result || {};
    const r = r0.form === 'feedback' ? {} : r0; // feedback sent from this page has its own message
    flash = r.status === 'APPLIED' ? `<div class="flash ok">تم القبول والتطبيق${r.projectRef ? `: ${esc(r.projectRef)}` : ''}</div>`
      : r.status === 'DISMISSED' ? `<form class="flash ok undo" method="post" action="${href({ view: 'review', id: r.id })}"><span>تم رفض الرسالة</span><input type="hidden" name="review" value="${esc(r.id)}"><input type="hidden" name="csrf" value="${esc(CSRF)}"><button class="btn" name="decision" value="restore">تراجع</button><span class="small">التراجع متاح لمدة 15 دقيقة</span></form>`
      : r.status === 'RESTORED' ? '<div class="flash ok">أُعيدت الرسالة إلى قائمة المراجعة</div>'
      : r.status === 'UNHIDDEN' ? '<div class="flash ok">أُظهرت تفاصيل الرسالة</div>'
      : r.status ? `<div class="flash err">لم يُطبّق: ${esc(r.reason || r.status)}</div>` : '';
  } catch (e) { /* no review action in this request */ }

  const formActionOf = (r) => href({ view: 'review', r: rf, id: r.id });
  const selId = Number(Q.id);
  const cur = shown.find((r) => r.id === selId) || shown[0];
  const items = shown.map((r) => {
    const [label, bg, fg] = reasonChip(r);
    const [ago, old] = age(r.receivedAt);
    return `<a class="item${cur && r.id === cur.id ? ' on' : ''}" href="${href({ view: 'review', r: rf, id: r.id })}"${cur && r.id === cur.id ? ' aria-current="true"' : ''}>
      <div class="meta"><span>${esc(r.from)}</span><span class="nowrap" title="${esc(when(r.receivedAt))}" style="${old ? 'color:var(--warn);font-weight:600' : ''}">${esc(ago)}</span></div>
      <div class="subj">${esc(r.subject)}</div><span class="chip" style="background:${bg};color:${fg}">${label}</span></a>`;
  }).join('');

  let detail = '';
  if (!cur) {
    detail = `<section class="card"><p class="empty">${review.length ? 'لا توجد رسائل لهذا السبب' : 'لا توجد رسائل بانتظار المراجعة'}</p></section>`;
  } else {
    const hiddenInputs = `<input type="hidden" name="review" value="${cur.id}"><input type="hidden" name="csrf" value="${esc(CSRF)}">`;
    const formAction = formActionOf(cur);
    const rc = cur.readCheck || {};
    const banners = [rc.emailComplete === false ? readError(rc.issues) : '', !cur.hidden && cur.pdfState ? pdfNotice({ emailId: cur.id, state: cur.pdfState, at: cur.pdfAt, by: cur.pdfBy,
      files: (cur.attachments || []).filter((a) => a.read === 'PARTIAL' || (cur.pdfState === 'DONE' && a.read === 'FULL' && a.pages > 2)) }, formActionOf(cur)) : ''].filter(Boolean).join('');
    const mailCard = `${banners}<section class="card"><div class="row" style="font-size:13px;color:var(--muted)"><span>من: ${esc(cur.from)}</span><span>${esc(when(cur.receivedAt))}</span></div>
      <h2 style="margin:6px 0 12px;font-size:18px;font-weight:600">${esc(cur.subject)}</h2>
      ${cur.hidden ? '' : `${cur.chainCount > 1 ? `<p class="small" style="margin:0 0 8px">سلسلة من ${cur.chainCount} رسائل، الأقدم أولاً${rc.emailComplete === false ? '' : '، وقُرئت كلها'}.</p>` : ''}<div class="mail">${esc(cur.body || 'لا يتوفر نص الرسالة.')}</div>
      ${cur.bodyChars > 12000 ? `<p class="small" style="margin:6px 0 0">يُعرض هنا أول 12,000 حرف من ${Number(cur.bodyChars).toLocaleString('en')}؛ افتح الرسالة في Outlook لقراءة الباقي.</p>` : ''}
      ${(cur.attachments || []).length || safeLink(cur.webLink) ? `<div class="attach"><b style="font-size:14px">${(cur.attachments || []).length ? `المرفقات (${cur.attachments.length})` : 'لا توجد مرفقات'}</b>${outlookBtn(cur.webLink)}</div>${fileList(cur.attachments)}${OUTLOOK_HINT}` : ''}`}
      ${cur.reason ? `<p class="small" style="margin:10px 0 0">سبب الانتظار: ${esc(cur.reason)}</p>` : ''}</section>`;
    if (cur.hidden) {
      detail = mailCard + `<section class="card"><form method="post" action="${formAction}">${hiddenInputs}
        <h2 class="h2">قد تكون الرسالة سرية</h2><p class="sub">لا تُعرض تفاصيلها هنا. افتحها في Outlook: إن لم تكن سرية فأظهر تفاصيلها لمراجعتها، وإلا فارفضها وسجّل المشروع لاحقاً في التطبيق مع قائمة الاطلاع.</p>
        <input type="hidden" name="rejectReason" value="رسالة سرية"><div class="actions"><button class="btn primary" name="decision" value="unhide">ليست سرية، أظهر التفاصيل</button><button class="btn danger" name="decision" value="dismiss">رفض</button></div></form></section>`;
    } else {
      const opt = (value, label, selected) => `<option value="${esc(value)}"${selected ? ' selected' : ''}>${esc(label)}</option>`;
      const select = (name, label, items, current, blank) => {
        const known = items.some(([v]) => v === current);
        return `<select name="${name}" aria-label="${label}">${blank !== undefined ? opt('', blank, !current) : ''}${!known && current ? opt(current, current + ' (غير موجود في القائمة)', true) : ''}${items.map(([v, l]) => opt(v, l, v === current)).join('')}</select>`;
      };
      const input = (name, label, value, type) => `<input name="${name}" aria-label="${label}"${type ? ` type="${type}"` : ''}${name === 'entityName' ? ' list="entities"' : ''} value="${esc(value || '')}">`;
      const fc = cur.fieldConfidence && typeof cur.fieldConfidence === 'object' ? cur.fieldConfidence : {};
      const f = [
        ['الطلب', select('intent', 'الطلب', Object.entries(INTENT), cur.intent), 'intent'],
        ['الموضوع', input('title', 'الموضوع', cur.title), 'title'],
        ['نوع المشروع', select('typeCode', 'نوع المشروع', (LISTS.types || []).map((t) => [t.code, t.name]), cur.typeCode || '', '—'), 'typeCode'],
        ['الطابع (نوع الطلب)', select('nature', 'الطابع (نوع الطلب)', [['LEGISLATIVE', 'تشريعي · دراسة التشريعات'], ['NON_LEGISLATIVE', 'غير تشريعي · طلب رأي أو قوانين أو مستندات']], cur.nature || '', 'غير محدد'), 'nature'],
        ['الجهة المعنية', input('entityName', 'الجهة المعنية', cur.entity), 'entityName'],
        ['الإدارة المختصة', select('departmentCode', 'الإدارة المختصة', (LISTS.departments || []).map((d) => [d.code, d.name]), cur.departmentCode || '', '—'), 'departmentCode'],
        ['الحالة', select('statusCode', 'الحالة', (LISTS.statuses || []).map((s) => [s.code, s.name]), cur.statusCode || '', 'دون تغيير'), 'statusCode'],
        ['الإجراء', input('action', 'الإجراء', cur.action), 'action'],
        ['تاريخ الورود', input('receivedAt', 'تاريخ الورود', cur.receivedOn, 'date'), 'receivedAt'],
        ['تاريخ الرد', input('repliedAt', 'تاريخ الرد', cur.repliedOn, 'date'), 'repliedAt'],
      ].map(([k, el, key]) => { const [c, bg, fg] = confChip(fc[key]); return `<tr><td>${k}</td><td>${el}</td><td data-l="الثقة"><span class="chip" style="background:${bg};color:${fg}">${c}</span></td></tr>`; }).join('');
      const hasFc = Object.keys(fc).length > 0;
      const [cl, cbg, cfg] = confChip(cur.confidence);
      const matched = cur.matchRef ? (LISTS.projects || []).find((p) => p.ref === cur.matchRef) : null;
      const method = cur.intent === 'new_project' ? 'لا يوجد تطابق' : cur.matchRef ? 'اقتراح النموذج' : 'لم يُحدَّد مشروع';
      const matchTxt = cur.intent === 'new_project' ? `إنشاء مشروع جديد${cur.title ? ': ' + esc(cur.title) : ''}` : matched ? `${esc(matched.ref)} · ${esc(matched.title)}` : esc(cur.matchRef || '—');
      const projectSelect = select('matchRef', 'المشروع القائم', (LISTS.projects || []).map((p) => [p.ref, p.ref + ' · ' + p.title]), cur.matchRef || '', '— اختر مشروعاً للتحديث —');
      detail = mailCard + `<section class="card"><form method="post" action="${formAction}">${hiddenInputs}
        <div class="row" style="align-items:baseline"><h2 class="h2" style="margin-bottom:12px">ما فهمه الوكيل</h2><span class="small">${esc(cur.model || 'النموذج')} · ثقة إجمالية <span class="chip" style="background:${cbg};color:${cfg}">${cl}</span></span></div>
        ${cur.why ? `<p class="small" style="margin:0 0 10px">تعليل النموذج: ${esc(cur.why)}</p>` : ''}
        <div class="scroll"><table class="fields"><thead><tr><th>الحقل</th><th>القيمة المقترحة (قابلة للتعديل)</th><th style="width:90px">الثقة</th></tr></thead><tbody>${f}</tbody></table></div>
        ${hasFc ? '' : '<p class="small" style="margin:6px 0 0">لم يُرسل النموذج ثقة لكل حقل في هذه الرسالة، فتظهر الثقة الإجمالية فقط.</p>'}
        ${whyBox(cur)}
        <div class="match"><div style="flex:1 1 260px"><div class="small">المشروع المقترح (${method})</div><div style="font-size:15px;font-weight:600;margin-top:2px">${matchTxt}</div>${fc.matchRef != null && cur.intent === 'update_project' ? (() => { const [c, bg, fg] = confChip(fc.matchRef); return `<span class="chip" style="background:${bg};color:${fg};margin-top:6px">درجة التطابق ${c}</span>`; })() : ''}</div>
          <label style="flex:1 1 260px;min-width:0;display:flex;flex-direction:column;gap:4px;font-size:13px;color:var(--muted)">تغيير المشروع (عند التحديث)${projectSelect.replace('<select', '<select style="font:inherit;font-size:14px;border:1px solid #CFC9BA;border-radius:8px;padding:6px 10px;min-height:44px;background:#fff;color:#171717;width:100%;max-width:100%"')}</label></div>
        <label class="check"><input type="checkbox" name="confidential" value="1"> مشروع سري (يُخفى من هذه اللوحة)</label>
        <div class="actions"><button class="btn primary" name="decision" value="apply">قبول وتطبيق</button>
          <label>سبب الرفض (مطلوب للرفض)<select name="rejectReason"><option value="">اختر السبب…</option><option>مشروع خاطئ</option><option>نوع خاطئ</option><option>ليست رسالة مشروع</option><option>بيانات ناقصة</option></select></label>
          <button class="btn danger" name="decision" value="dismiss">رفض</button></div>
        <p class="small" style="margin:10px 0 0">عدّل أي حقل قبل القبول، وسيُطبَّق ما تراه في النموذج.</p></form></section>`;
    }
  }

  // Recent emails log, under the queue.
  const EMAIL = { APPLIED: ['طُبّق', '#E6EFE9', '#3C7855'], PENDING_REVIEW: ['بانتظار المراجعة', '#EFEBE1', '#5C5236'], IGNORED: ['غير متعلق', '#EEEEEE', '#555'], FAILED: ['تعذّرت القراءة', '#F8E3DC', '#B4441B'], DISMISSED: ['مرفوض', '#EEEEEE', '#555'] };
  const ec = D.emailCounts || {};
  const emailRows = emails.slice(0, 15).map((e) => {
    const [label, bg, fg] = EMAIL[e.status] || [e.status, '#EEE', '#333'];
    return `<tr><td class="nowrap">${esc(when(e.receivedAt))}</td><td>${esc(e.subject)}<div class="small">${esc(e.from)}${(e.attachments || []).length ? ` · ${e.attachments.length} ${e.attachments.length === 1 ? 'مرفق' : 'مرفقات'}` : ''}${safeLink(e.webLink) ? ` · <a href="${esc(safeLink(e.webLink))}" target="_blank" rel="noopener">فتح في Outlook ↗</a>` : ''}</div></td><td data-l="النتيجة"><span class="chip" style="background:${bg};color:${fg}">${label}</span></td><td data-l="المشروع">${esc(e.ref || '—')}</td><td class="small" data-l="السبب">${esc(e.reason || '')}</td></tr>`;
  }).join('') || '<tr><td colspan="5" class="empty">لم تصل رسائل بعد</td></tr>';
  const log = `<section class="card"><h2 class="h2">آخر الرسائل الواردة</h2><p class="sub">طُبّق ${ec.APPLIED || 0} · بانتظار المراجعة ${ec.PENDING_REVIEW || 0} · غير متعلق ${ec.IGNORED || 0} · مرفوض ${ec.DISMISSED || 0} · تعذّرت القراءة ${ec.FAILED || 0}</p>
    <div class="scroll" style="margin-top:10px"><table class="cards"><thead><tr><th>الوقت</th><th>الموضوع</th><th>النتيجة</th><th>المشروع</th><th>السبب</th></tr></thead><tbody>${emailRows}</tbody></table></div></section>`;

  const entityList = `<datalist id="entities">${(LISTS.entities || []).map((e) => `<option value="${esc(e)}">`).join('')}</datalist>`;
  return page('قائمة المراجعة', `<div><h1>قائمة المراجعة</h1><p class="sub">رسائل لم يتأكد منها الوكيل بما يكفي، أو قد تخص مشاريع سرية · ${review.length} بانتظار المراجعة</p></div>
    ${flash}${actionFlash()}${entityList}
    ${review.length ? `<div class="pills" role="group" aria-label="تصفية حسب السبب">${[['', 'الكل'], ...Object.entries(REASON).map(([k, [l]]) => [k, l])].map(([k, l]) => `<a class="pill${rf === k ? ' on' : ''}" href="${href({ view: 'review', r: k })}"${rf === k ? ' aria-current="true"' : ''}>${l} <span style="opacity:.75;margin-inline-start:6px">${review.filter((x) => !k || reasonOf(x) === k).length}</span></a>`).join('')}</div>` : ''}
    <div class="rvwrap">${shown.length ? `<div class="rvlist">${items}</div>` : ''}<div class="rvmain">${detail}</div></div>${log}`);
}

// ---------- Project page (صفحة المشروع) ----------
function projectView() {
  const p = projects.find((x) => x.ref === String(Q.ref || ''));
  const backHref = '?' + (/^view=projects(&|$)/.test(String(Q.back || '')) ? String(Q.back) : 'view=projects');
  const back = `<a class="back" href="${esc(backHref)}">‹ العودة إلى المشاريع</a>`;
  if (!p) return page('المشروع', `${back}<section class="card"><p class="empty">لم يُعثر على المشروع. قد يكون سرياً أو غير موجود.</p></section>`);
  const dAr = (v) => { if (!v) return '—'; const t = String(v).slice(0, 10).split('-').map(Number); return `${t[2]} ${AR_MONTHS[t[1] - 1]} ${t[0]}`; };
  const days = (a, b) => Math.round((Date.parse(String(b).slice(0, 10)) - Date.parse(String(a).slice(0, 10))) / 864e5);
  const dayWord = (n) => (n === 1 ? 'يوم واحد' : n === 2 ? 'يومان' : n >= 3 && n <= 10 ? `${n} أيام` : `${n} يوماً`);
  const r = lastRound(p);
  const closed = p.holder === 'CLOSED';
  const [hbg, hfg] = HOLDER_CHIP[p.holder] || ['#EEE', '#333'];
  const hcolor = (HOLDERS.find(([k]) => k === p.holder) || [, , '#3C7855'])[2];
  const where = p.holder === 'ENTITY' ? p.entity : p.holder === 'SECTOR' ? [p.extSector, p.extDept].filter(Boolean).join(' ← ') : p.holder === 'OFFICE' ? (p.officeDept || p.officeSector) : '';

  // «الوضع الآن»: where it is, how long it has waited there, the current round and the target date.
  const kv = (label, value, note, color) => `<div class="pkv"><span>${label}</span><b class="big"${color ? ` style="color:${color}"` : ''}>${value}</b>${note ? `<span${color === '#B4441B' ? ` style="color:${color}"` : ''}>${note}</span>` : ''}</div>`;
  let wait = '—', waitNote = '';
  if (!closed && r) {
    const since = r.replied && p.holder !== 'OFFICE' ? r.replied : r.received;
    wait = dayWord(Math.max(0, days(since, TODAY)));
    waitNote = since === r.replied ? `منذ الرد في ${dAr(r.replied)}` : `منذ ورود الجولة في ${dAr(r.received)}`;
  }
  const over = overTarget(r);
  const roundNote = !r ? '' : r.replied ? `رُدّ عليها خلال ${r.workingDays}${r.target != null ? ` من ${r.target}` : ''} يوم عمل${r.target != null ? (r.workingDays > r.target ? ' · متجاوزة' : ' · ضمن المؤشر') : ''}`
    : `${r.workingDays}${r.target != null ? ` من ${r.target}` : ''} يوم عمل حتى اليوم${over ? ' · متجاوزة' : ''}`;
  const late = p.targetDate && !closed ? days(p.targetDate, TODAY) : null;
  const now = `<section class="card gold"><h2 class="h2">الوضع الآن</h2><div class="grp">
    ${kv('لدى', esc(HOLDER_SHORT[p.holder] || p.holder), esc(where || ''), hfg)}
    ${closed ? kv('أُنجز في', esc(dAr(p.closedAt)), '') : kv(p.holder === 'ENTITY' ? 'أيام الانتظار لدى الجهة' : p.holder === 'SECTOR' ? 'أيام الانتظار لدى القطاع' : 'أيام الانتظار', esc(wait), esc(waitNote))}
    ${kv('الجولة الحالية', r ? `الجولة ${r.n}` : '—', esc(roundNote), over ? '#B4441B' : '')}
    ${kv('التاريخ المستهدف', esc(dAr(p.targetDate)), late > 0 ? `متأخر ${dayWord(late)}` : p.targetDate && !closed ? `بعد ${dayWord(-late)}` : (p.targetDate ? '' : 'لم يُحدَّد'), late > 0 ? '#B4441B' : '')}
  </div></section>`;

  const selfHref = href({ view: 'project', ref: p.ref, back: Q.back });
  const alerts = [...(p.readIssues || []).map((x) => readError(x.issues, x.subject)), ...(p.pdf || []).map((x) => pdfNotice(x, selfHref))].join('');
  // «بيانات المشروع» has two buttons in its header: «تعديل البيانات» and «تغيير الحالة». Each opens its form in place of the
  // details (?edit=details / ?edit=status); «إلغاء» goes back. After a save the details show again with a message; after an
  // error the form stays open with what was typed. Every change is logged with who made it and why.
  const result = (() => { try { return $('Save review').first().json.result || null; } catch (e) { return null; } })();
  const saved = result && result.form === 'details' ? result : null;
  const savedStatus = result && !saved && String((req.body || {}).status_action || '') === 'status' ? result : null;
  const mode = saved && !saved.ok ? 'details' : savedStatus && !savedStatus.ok ? 'status' : ['details', 'status'].includes(String(Q.edit || '')) ? String(Q.edit) : '';
  const editHref = (m) => href({ view: 'project', ref: p.ref, back: Q.back, edit: m });
  const sent = mode && result && !result.ok && typeof req.body === 'object' && req.body ? req.body : null;
  const cv = (k, v) => (sent ? String(sent[k] ?? '') : String(v ?? ''));
  const opt = (value, label, current) => `<option value="${esc(value)}"${String(value) === String(current) ? ' selected' : ''}>${esc(label)}</option>`;
  const pick = (name, label, items, current, blank) => `<label class="field" style="flex:1 1 220px">${label}<select name="${name}">${blank !== undefined ? opt('', blank, current) : ''}${items.map(([v, l]) => opt(v, l, current)).join('')}</select></label>`;
  const flash = saved ? (saved.ok ? `<div class="flash ok" role="status">${saved.changed ? 'تم حفظ التعديلات، وسُجّلت في سجل الإجراءات' : 'لم يتغير شيء'}</div>` : `<div class="flash err" role="alert">لم يُحفظ: ${esc(saved.error || 'خطأ غير معروف')}</div>`)
    : savedStatus ? (savedStatus.ok ? `<div class="flash ok" role="status">${savedStatus.changed ? `تم تغيير الحالة إلى «${esc(savedStatus.status)}»` : 'لم تتغير الحالة'}</div>` : `<div class="flash err" role="alert">لم يُحفظ: ${esc(savedStatus.error || 'خطأ غير معروف')}</div>`) : '';
  const hidden = (action) => `<input type="hidden" name="${action}_action" value="${action}"><input type="hidden" name="project_id" value="${p.id}"><input type="hidden" name="csrf" value="${esc(CSRF)}">`;
  // A side panel over the page (option A, 27 Nov): the page stays behind it; ×, «إلغاء», the dimmed page or Esc close it.
  const drawer = (title, body, foot, action, hid) => `<div class="dov"><a class="dov-bg" href="${esc(selfHref)}" aria-label="إغلاق" tabindex="-1"></a>
    <aside class="drawer" role="dialog" aria-modal="true" aria-labelledby="dtitle"><form method="post" action="${esc(action)}">${hid}
      <header><div><div class="dt" id="dtitle">${title}</div><div class="small">${esc(p.ref)} · ${esc(p.title)}</div></div><a class="dx" href="${esc(selfHref)}" aria-label="إغلاق">×</a></header>
      <div class="dbody">${flash && result && !result.ok ? flash : ''}${body}</div><footer>${foot}</footer></form></aside></div>`;
  const cancel = `<a class="btn" href="${esc(selfHref)}">إلغاء</a>`;
  const detailsDrawer = mode !== 'details' ? '' : drawer('تعديل بيانات المشروع', `<div class="dgrid">
    <label class="field wide">الموضوع<input name="title" required maxlength="500" value="${esc(cv('title', p.title))}"${sent ? '' : ' autofocus'}></label>
    ${pick('typeCode', 'نوع المشروع', (LISTS.types || []).map((t) => [t.code, t.name]), cv('typeCode', p.typeCode))}
    ${pick('nature', 'طابع المشروع', [['LEGISLATIVE', 'تشريعي · دراسة التشريعات'], ['NON_LEGISLATIVE', 'غير تشريعي · طلب رأي أو قوانين أو مستندات']], cv('nature', p.nature), 'غير محدد')}
    <label class="field">الجهة المعنية<input name="entityName" list="pentities" autocomplete="off" value="${esc(cv('entityName', p.entity))}" placeholder="اختر من القائمة"></label>
    ${pick('sectorId', 'القطاع المعني', (LISTS.sectors || []).map((x) => [x.id, x.name]), cv('sectorId', p.sectorId), '—')}
    ${pick('departmentCode', 'الإدارة المختصة', (LISTS.departments || []).map((d) => [d.code, d.name]), cv('departmentCode', p.officeCode), '—')}
    <label class="field">تاريخ الورود لأول مرة<input type="date" name="firstReceivedAt" max="${TODAY}" value="${esc(cv('firstReceivedAt', String(p.firstReceivedAt || '').slice(0, 10)))}"></label>
    <label class="field wide">سبب التعديل (اختياري)<input name="note" maxlength="300" value="${esc(sent ? String(sent.note || '') : '')}" placeholder="مثال: النوع الصحيح قرار مجلس تنفيذي حسب كتاب الجهة"></label></div>
    <datalist id="pentities">${(LISTS.entities || []).map((e) => `<option value="${esc(e)}">`).join('')}</datalist>
    <p class="small" style="margin:14px 0 0">يُحفظ ما تغيّر فقط، ويُسجَّل في سجل الإجراءات باسمك مع القيمة السابقة. رقم المرجع لا يتغير بتغيير النوع. تغيير الإدارة أو الطابع يغيّر مؤشر مدة الرد، وتغيير تاريخ الورود يغيّر بداية الجولة الأولى.</p>`,
    `<button class="btn primary">حفظ التعديلات</button>${cancel}`, selfHref, hidden('details'));
  // Status: the «الحالة: … ▾» chip at the top of the page opens a short menu (a <details>, so it works without scripts).
  const statusMenu = `<details class="stmenu"${mode === 'status' ? ' open' : ''}><summary class="stchip" aria-label="تغيير الحالة، الحالة الآن ${esc(p.status || '')}">${FLAG_ICON}<span>الحالة: <b>${esc(p.status || '—')}</b></span>${CARET_ICON}</summary>
    <form class="stpop" method="post" action="${esc(selfHref)}">${hidden('status')}<div class="small" style="padding:4px 10px 6px">تغيير الحالة إلى</div>
    ${savedStatus && !savedStatus.ok ? `<div class="flash err" role="alert" style="margin:0 6px 6px">لم يُحفظ: ${esc(savedStatus.error || 'خطأ غير معروف')}</div>` : ''}
    <div role="radiogroup" aria-label="الحالة">${(LISTS.statuses || []).map((x) => `<label class="stopt"><input type="radio" name="status" value="${esc(x.code)}"${(sent && sent.status ? sent.status === x.code : x.name === p.status) ? ' checked' : ''}><span>${esc(x.name)}</span>${x.name === p.status ? '<span class="small">(الحالية)</span>' : ''}</label>`).join('')}</div>
    <div class="stfoot"><label class="field">السبب (اختياري)<input name="note" maxlength="300" value="${esc(sent && savedStatus ? String(sent.note || '') : '')}" placeholder="مثال: أكدت الإدارة الإنجاز هاتفياً"></label>
    <div class="actions"><button class="btn primary">حفظ الحالة</button>${cancel}</div>
    <p class="small" style="margin:8px 0 0">يُسجَّل التغيير في سجل الإجراءات باسمك. الوكيل لا يضع «منجز» إلا بعد بريد من مكتب المدير العام أو العمليات القانونية إلى الجهة الطالبة أو خارج الشؤون القانونية يفيد إنجاز العمل، لا استيضاحاً.</p></div></form></details>`;
  const pageActions = `<div class="pact">${statusMenu}<a class="btn primary" href="${esc(editHref('details'))}">${PEN_ICON}<span>تعديل المشروع</span></a></div>`;
  const cls = p.classification || {};
  const targetSub = p.targetDays != null ? `مؤشر مدة الرد ${daysWord(p.targetDays)}${p.targetNote === 'NATURE_ASSUMED' ? ' · ' + TARGET_NOTE.NATURE_ASSUMED : ''}` : (TARGET_NOTE[p.targetNote] || 'لا يوجد مؤشر بعد');
  const row = (k, v, sub) => `<div class="pkv"><span>${k}</span><b>${v}</b>${sub ? `<span>${sub}</span>` : ''}</div>`;
  const view = `<div class="grp">
    ${row('الإدارة المختصة', esc(p.officeDept || p.officeSector || '—'), p.officeDept && p.officeSector ? esc(p.officeSector) : '')}
    ${row('الحالة', esc(p.status || '—'))}
    ${row('الجهة المعنية', esc(p.entity || '—'))}
    ${row('القطاع المعني', esc([p.extSector, p.extDept].filter(Boolean).join(' ← ') || '—'))}
    ${row(`طابع المشروع ${kindInfo()}`, esc(p.nature ? `${KIND[p.nature]} · ${KIND_WHAT[p.nature]}` : 'غير محدد'), esc(targetSub))}
    ${row('طريق الورود', esc(p.channel || '—'))}
    ${row('تاريخ الورود لأول مرة', esc(dAr(p.firstReceivedAt)), p.ageDays != null ? `عمر المشروع ${dayWord(p.ageDays)}` : '')}
  </div>${cls.typeReason || cls.natureReason ? `<div class="why">${cls.typeReason ? `<div><b>سبب النوع:</b> ${esc(cls.typeReason)}</div>` : ''}${cls.natureReason ? `<div><b>سبب الطابع:</b> ${esc(cls.natureReason)}</div>` : ''}</div>` : ''}`;
  const info = `<section class="card" id="details"><h2 class="h2" style="margin-bottom:14px">بيانات المشروع</h2>${view}</section>`;
  // Team: shown, and changed with plain form controls (tick members, pick the lead). Saved with tracker_set_project_team.
  const members = (LISTS.team || []).filter((m) => m.active || (p.team || []).some((t) => t.id === m.id));
  const inTeam = new Set((p.team || []).map((t) => t.id));
  const leadId = ((p.team || []).find((t) => t.lead) || {}).id;
  // «تعديل الفريق» is a button in the card's header, like «تعديل البيانات»: the editor shows in place (?edit=team).
  const teamEditing = String(Q.edit || '') === 'team' || (result && !result.ok && String((req.body || {}).team_action || '') === 'team');
  const teamDrawer = !teamEditing ? '' : members.length ? drawer('تعديل فريق المشروع', `<table class="tedit"><thead><tr><th>العضو</th><th class="num">في الفريق</th><th class="num">رئيس الفريق</th></tr></thead><tbody>
      ${members.map((m) => `<tr><td>${esc(m.name)}<div class="small">${esc(m.unitName || 'بلا إدارة')}${m.deptLead ? ' · رئيس الإدارة' : ''}${m.active ? '' : ' · غير نشط'}</div></td><td class="num"><input type="checkbox" name="members" value="${m.id}" aria-label="${esc(m.name)} في الفريق"${inTeam.has(m.id) ? ' checked' : ''}></td><td class="num"><input type="radio" name="lead" value="${m.id}" aria-label="${esc(m.name)} رئيس الفريق"${m.id === leadId ? ' checked' : ''}></td></tr>`).join('')}
      <tr><td>بلا رئيس</td><td></td><td class="num"><input type="radio" name="lead" value="" aria-label="بلا رئيس"${leadId ? '' : ' checked'}></td></tr></tbody></table>
      <p class="small" style="margin:10px 0 0">إلغاء التحديد يزيل العضو من الفريق. رئيس الفريق يُضاف تلقائياً. يُسجَّل التغيير في سجل الإجراءات.</p>`,
      `<button class="btn primary">حفظ الفريق</button>${cancel}`, selfHref, `<input type="hidden" name="team_action" value="team"><input type="hidden" name="project_id" value="${p.id}"><input type="hidden" name="csrf" value="${esc(CSRF)}">`)
    : drawer('تعديل فريق المشروع', `<p>لا يوجد أعضاء بعد. أضفهم من صفحة <a href="${href({ view: 'team' })}">فريق العمل</a>.</p>`, cancel, selfHref, '');
  // Who works on what: team members with their task, and people named in the emails who are not in the team list yet.
  const workers = p.workers || [];
  const taskOf = new Map((p.team || []).map((m) => [m.id, m.task]));
  const whoRows = [
    ...(p.team || []).map((m) => { const w = workers.find((x) => x.memberId === m.id) || {}; return { name: m.name, task: m.task || w.task, lead: m.lead, ev: w.evidence, member: true }; }),
    ...workers.filter((w) => !w.memberId || !taskOf.has(w.memberId)).map((w) => ({ name: w.name, task: w.task, lead: w.lead, ev: w.evidence, member: !!w.memberId, missing: !w.memberId })),
  ];
  const whoWorks = whoRows.length ? `<div style="margin:16px 0 0;font-size:15px;font-weight:600">من يعمل على ماذا <span class="small" style="font-weight:400">· من واقع الرسائل</span></div><ul class="works">${whoRows.map((w) => `<li><b>${esc(w.name)}</b>${w.lead ? '<span class="chip" style="background:#E2E8EE;color:#163F5F">المسؤول</span>' : ''}<span class="task">${esc(w.task || 'لم تُذكر المهمة')}</span>${w.missing ? `<span class="chip" style="background:#EFEBE1;color:#5C5236">ليس في قائمة الفريق</span> <a class="small" href="${href({ view: 'team' })}">إضافته</a>` : ''}${w.ev ? `<span class="ev">من الرسائل: ${esc(w.ev)}</span>` : ''}</li>`).join('')}</ul>` : '';
  const team = `<section class="card" id="team"><div class="chead"><h2 class="h2">الفريق والسرية</h2><a class="clink" href="${esc(href({ view: 'project', ref: p.ref, back: Q.back, edit: 'team' }))}">${PEN_ICON}<span>تعديل الفريق</span></a></div>${teamFlash()}
    <div class="grp">
    ${row('فريق العمل', (p.team || []).length ? esc(p.team.map((m) => m.name + (m.lead ? ' (رئيس)' : '')).join('، ')) : 'لم يُسند بعد')}</div>
    ${whoWorks}
    <div class="box"><span style="font-size:14px"><b>غير سري</b> · يظهر لكل من يدخل هذه اللوحة</span></div>
    <p class="small" style="margin:8px 0 0">المشاريع السرية لا تظهر في هذه اللوحة. يُضاف الأعضاء تلقائياً من البريد: من تُسند إليه المهمة أو يعمل عليها في سلسلة الرسائل، ومن أرسل الرسالة أو استلمها أو ذُكر اسمه فيها، وإلا فرئيس الإدارة المختصة.</p></section>`;

  const roundRows = (p.rounds || []).map((x) => {
    const o = x.target != null ? x.workingDays - x.target : null;
    const chipTxt = o == null ? (p.targetNote === 'NO_DEPARTMENT' ? 'بلا مؤشر (لا إدارة)' : 'لا يوجد مؤشر بعد') : o > 0 ? `متجاوز بـ ${dayWord(o)}` : x.replied ? 'ضمن المؤشر' : 'جارية ضمن المؤشر';
    return `<tr><td data-l="الجولة">${x.n}</td><td data-l="الورود" class="nowrap">${esc(dAr(x.received))}</td><td data-l="الرد" class="nowrap">${x.replied ? esc(dAr(x.replied)) : 'بانتظار الرد'}</td><td data-l="مدة الرد" class="nowrap">${x.workingDays} يوم عمل</td><td data-l="المؤشر"><span class="chip" style="background:${o > 0 ? '#FDECEC' : '#F1EFEA'};color:${o > 0 ? '#A3261F' : '#424242'}">${chipTxt}</span></td></tr>`;
  }).join('') || '<tr><td colspan="5" class="empty">لا توجد جولات بعد</td></tr>';
  const rounds = `<section class="card"><h2 class="h2">الجولات</h2><div class="scroll" style="margin-top:10px"><table class="cards"><thead><tr><th>الجولة</th><th>الورود</th><th>الرد</th><th>مدة الرد</th><th>المؤشر</th></tr></thead><tbody>${roundRows}</tbody></table></div></section>`;

  const EV = { AGENT: ['الوكيل', '#EFEBE1', '#5C5236', 'M12 3l2.5 5 5.5.8-4 3.9.9 5.5L12 15.6 7.1 18.2 8 12.7 4 8.8l5.5-.8z'], USER: ['مستخدم', '#E2E8EE', '#163F5F', 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0'], SYSTEM: ['النظام', '#F1EFEA', '#424242', 'M12 8v4l3 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z'] };
  const events = (p.events || []).map((e) => {
    const [kind, bg, fg, icon] = EV[e.source] || EV.SYSTEM;
    const by = e.source === 'AGENT' ? (e.by ? `راجعه ${e.by}` : e.fromEmail ? 'من البريد' : 'الوكيل') : e.by || (e.source === 'USER' ? 'مستخدم' : 'النظام');
    return `<li><span class="evk" style="background:${bg};color:${fg}"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="${icon}"/></svg>${kind}</span><div><div style="font-size:14.5px">${esc(e.text)}</div><div class="small" style="margin-top:2px">${esc(when(e.at))} · ${esc(by)}</div></div></li>`;
  }).join('');
  const log = `<section class="card"><h2 class="h2">سجل الإجراءات</h2>${events ? `<ol class="events">${events}</ol>` : '<p class="empty">لا توجد إجراءات مسجلة بعد</p>'}</section>`;

  const atts = uniqueFiles(p.attachments || []);
  const files = `<section class="card"><div class="row" style="align-items:baseline"><h2 class="h2">المرفقات</h2><span class="small">من رسائل المشروع · ${atts.length} ${atts.length === 1 ? 'ملف' : atts.length === 2 ? 'ملفان' : 'ملفات'}</span></div>
    ${atts.length ? `<ul class="files grid">${atts.map((a) => `<li>${CLIP}<span>${esc(a.name || 'ملف')}</span><span class="small">${esc([kb(a.size), a.receivedAt ? (a.count > 1 ? `في ${a.count === 2 ? 'رسالتين' : a.count + ' رسائل'}، آخرها ${dAr(a.receivedAt)}` : dAr(a.receivedAt)) : ''].filter(Boolean).join(' · '))}</span>${readChip(a)}${safeLink(a.webLink) ? `<a href="${esc(safeLink(a.webLink))}" target="_blank" rel="noopener">فتح في Outlook ↗</a>` : ''}</li>`).join('')}</ul>${OUTLOOK_HINT}` : '<p class="empty">لا توجد مرفقات في رسائل هذا المشروع</p>'}</section>`;

  return page(p.title, `${back}
    <div class="phead"><div><div class="pmeta"><span style="font-weight:600;color:var(--ink)">${esc(p.ref)}</span>·<span>${esc(p.type)}</span><span class="chip" style="background:${hbg};color:${hfg}"><span class="sw" style="background:${hcolor}"></span>${esc(HOLDER_SHORT[p.holder] || p.holder)}</span></div>
      <h1 style="margin-top:8px">${esc(p.title)}</h1>${p.lastAction ? `<p class="sub">آخر إجراء: ${esc(p.lastAction)}</p>` : ''}</div>${pageActions}</div>
    ${result && result.ok ? flash : ''}${actionFlash()}${alerts}${now}<div class="grid2" style="align-items:start">${info}${team}</div><div class="grid2" style="align-items:start">${rounds}${log}</div>${files}
    <p class="note">مدة الجولة بأيام العمل بعد تاريخ الورود حتى الرد أو اليوم، دون السبت والأحد والعطل الرسمية. أيام الانتظار أيام تقويمية.</p>${detailsDrawer}${teamDrawer}`);
}

// ---------- Team (فريق العمل) ----------
// Members with their email (used to add them to projects automatically), department and whether they head it.
function teamView() {
  const list = LISTS.team || [];
  const units = (LISTS.departments || []).map((d) => [d.code, d.name]);
  const unitSel = (cur) => `<select name="unit"><option value="">بلا إدارة</option>${units.map(([c, n]) => `<option value="${esc(c)}"${c === cur ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select>`;
  const hidden = `<input type="hidden" name="team_action" value="member"><input type="hidden" name="csrf" value="${esc(CSRF)}">`;
  const fields = (m) => `<div class="frow">
      <label class="field" style="flex:1 1 200px">الاسم<input name="name" required value="${esc(m.name || '')}"></label>
      <label class="field" style="flex:1 1 220px">البريد الإلكتروني<input name="email" type="email" dir="ltr" value="${esc(m.email || '')}"></label>
      <label class="field">الإدارة${unitSel(m.unitCode || '')}</label></div>
    <div class="frow" style="margin-top:10px"><label class="field" style="flex:1 1 300px">أسماء أخرى يُذكر بها في الرسائل (مفصولة بفاصلة)<input name="aliases" value="${esc((m.aliases || []).join('، '))}" placeholder="مثال: المستشار أحمد، أحمد سالم"></label>
      <label class="check" style="margin:0;align-self:center"><input type="checkbox" name="dept_lead" value="1"${m.deptLead ? ' checked' : ''}> رئيس الإدارة</label>
      ${m.id ? `<label class="check" style="margin:0;align-self:center"><input type="hidden" name="active" value="0"><input type="checkbox" name="active" value="1"${m.active ? ' checked' : ''}> نشط</label>` : ''}</div>`;
  const add = `<section class="card"><details class="more"${list.length ? '' : ' open'}><summary>+ إضافة عضو</summary>
    <form method="post" action="${href({ view: 'team' })}">${hidden}${fields({ active: true })}<div class="actions"><button class="btn primary">إضافة</button></div></form></details></section>`;
  const rows = list.map((m) => `<tr${m.active ? '' : ' class="off"'}><td><b>${esc(m.name)}</b>${m.deptLead ? ' <span class="chip" style="background:#EFEBE1;color:#5C5236">رئيس الإدارة</span>' : ''}${m.active ? '' : ' <span class="chip" style="background:#EEE;color:#555">غير نشط</span>'}${(m.aliases || []).length ? `<div class="small">يُذكر أيضاً: ${esc(m.aliases.join('، '))}</div>` : ''}</td>
      <td data-l="البريد" dir="ltr" style="text-align:right">${esc(m.email || '—')}</td><td data-l="الإدارة">${esc(m.unitName || '—')}</td><td data-l="مشاريع مفتوحة" class="num">${m.open ?? 0}</td>
      <td><details class="more"><summary>تعديل</summary><form method="post" action="${href({ view: 'team' })}">${hidden}<input type="hidden" name="member_id" value="${m.id}">${fields(m)}<div class="actions"><button class="btn primary">حفظ</button></div></form></details></td></tr>`).join('')
    || '<tr><td colspan="5" class="empty">لا يوجد أعضاء بعد. أضف أول عضو من الأعلى.</td></tr>';
  const leads = (LISTS.unitLeads || []).map((u) => `<div class="pkv"><span>${esc(u.name)}</span><b>${esc(u.lead || 'لم يُحدَّد')}</b></div>`).join('');
  // Shared mailboxes («صناديق البريد المشتركة», 7 Dec): a second tab of this page, laid out like the members tab of the
  // approved design (an add card beside a side card, then the list); a mailbox is edited in the side panel (as on the
  // project page) and switched off or on there. Inside the legal affairs for the «منجز» rule, never team members.
  const TAB = String(Q.tab || '') === 'mailboxes' ? 'mailboxes' : 'members';
  const mailboxes = LISTS.mailboxes || [];
  const tabs = `<div class="pills" role="tablist" aria-label="أقسام فريق العمل">${[['members', 'الأعضاء', list.filter((m) => m.active).length], ['mailboxes', 'صناديق البريد المشتركة', mailboxes.filter((m) => m.active).length]]
    .map(([k, l, n]) => `<a class="pill${k === TAB ? ' on' : ''}" role="tab" aria-selected="${k === TAB}" href="${href({ view: 'team', tab: k === 'members' ? '' : k })}">${l}<span style="opacity:.75;margin-inline-start:6px">${n}</span></a>`).join('')}</div>`;
  const membersTab = `${add}
    <section class="card"><h2 class="h2">رؤساء الإدارات</h2><p class="sub">يُسند إليهم المشروع الجديد من البريد عندما لا يكون أي عضو في الرسالة.</p><div class="grp">${leads || '<p class="empty">لا توجد إدارات</p>'}</div></section>
    <section class="card" style="padding:0"><div class="scroll"><table class="cards"><thead><tr><th>العضو</th><th>البريد</th><th>الإدارة</th><th class="num">مشاريع مفتوحة</th><th></th></tr></thead><tbody>${rows}</tbody></table></div></section>
    <p class="note">يُضاف العضو إلى المشروع تلقائياً من البريد إذا كان مرسل الرسالة أو مستلمها أو في نسخة منها (حسب بريده)، أو ذُكر اسمه أو أحد أسمائه الأخرى في الموضوع أو النص. إن لم يكن أي عضو في الرسالة يُسند المشروع إلى رئيس الإدارة المختصة. لا يُزال أحد تلقائياً.</p>`;
  return page('فريق العمل', `<div><h1>فريق العمل</h1><p class="sub">أعضاء الشؤون القانونية والتشريعات وصناديق بريدها المشتركة</p></div>
    ${tabs}${teamFlash()}${TAB === 'mailboxes' ? mailboxTab(mailboxes, units) : membersTab}`);
}

const MB_ROLES = [
  ['OPERATIONS', 'العمليات القانونية', 'صندوق العمليات القانونية الذي تصل إليه الطلبات وتُرسل منه الردود.'],
  ['DEPARTMENT_TEAM', 'صندوق بريد إدارة', 'صندوق مشترك لفريق إدارة، مثل إدارة التشريعات المحلية أو الاتحادية.'],
  ['DG_OFFICE', 'مكتب المدير العام', 'صندوق مكتب المدير العام.'],
];
const mbRoleName = (r) => (MB_ROLES.find(([c]) => c === r) || [r, r])[1];
/** «صناديق البريد المشتركة» tab: add card + what the kinds mean, the list, and the side panel to edit one. */
function mailboxTab(mailboxes, units) {
  let result = null; try { result = $('Save review').first().json.result; } catch (e) { /* nothing posted */ }
  const body = req.body || {};
  const posted = body.team_action === 'mailbox' && !body.switch;
  const failed = posted && result && !result.ok;
  const editId = String(Q.mb || '');
  const editing = mailboxes.find((m) => String(m.id) === editId);
  // The panel stays open after a failed save, with what was typed; it closes after a save.
  const openPanel = editing && !(result && result.ok && result.form === 'mailbox');
  const typed = (m) => (failed && String(body.mailbox_id || '') === String(m.id || '')
    ? { ...m, address: body.address, role: body.role, unitCode: body.unit, names: String(body.names || '').split(/[،,]/).map((x) => x.trim()).filter(Boolean) } : m);
  const tabHref = href({ view: 'team', tab: 'mailboxes' });
  const hid = (id) => `<input type="hidden" name="team_action" value="mailbox"><input type="hidden" name="csrf" value="${esc(CSRF)}">${id ? `<input type="hidden" name="mailbox_id" value="${id}">` : ''}`;
  const unitSel = (cur) => `<select name="unit"><option value="">—</option>${units.map(([c, n]) => `<option value="${esc(c)}"${c === cur ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select>`;
  const fields = (m, wide) => `<div class="${wide ? 'dgrid' : 'frow'}" style="align-items:flex-start">
      <label class="field${wide ? ' wide' : ''}" style="flex:1 1 260px">عنوان البريد<input name="address" type="email" dir="ltr" required maxlength="320" value="${esc(m.address || '')}" placeholder="team@example.ae"></label>
      <label class="field" style="flex:1 1 200px">النوع<select name="role" required>${MB_ROLES.map(([c, n]) => `<option value="${c}"${c === (m.role || 'DEPARTMENT_TEAM') ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
      <label class="field" style="flex:1 1 200px">الإدارة${unitSel(m.unitCode || '')}<span class="small">مطلوبة لصندوق بريد إدارة فقط</span></label>
      <label class="field${wide ? ' wide' : ''}" style="flex:1 1 100%">أسماؤه في Outlook (مفصولة بفاصلة)<input name="names" maxlength="600" value="${esc((m.names || []).join('، '))}" placeholder="مثال: Legislations Department، إدارة التشريعات"></label></div>`;
  const ok = (a) => `<span class="chip" style="background:${a ? '#E6EFE9;color:#3C7855' : '#F1EFEA;color:#5A5A5A'}">${a ? 'مفعّل' : 'موقوف'}</span>`;
  const addCard = `<section class="card" style="display:flex;flex-direction:column;gap:12px"><h2 class="h2">إضافة صندوق بريد</h2>
    <p class="sub" style="margin:0">أضف صناديق البريد المشتركة للشؤون القانونية والتشريعات. يُطبَّق على الرسائل التي تُقرأ من الآن.</p>
    ${failed && !body.mailbox_id ? `<div class="flash err" role="alert">لم يُحفظ: ${esc(result.error || 'خطأ غير معروف')}</div>` : ''}
    <form method="post" action="${esc(tabHref)}">${hid('')}${fields(failed && !body.mailbox_id ? typed({}) : {})}<div class="actions"><button class="btn primary">إضافة صندوق البريد</button></div></form></section>`;
  const counts = Object.fromEntries(MB_ROLES.map(([c]) => [c, mailboxes.filter((m) => m.active && m.role === c).length]));
  const kindsCard = `<section class="card"><h2 class="h2">لماذا تُسجَّل؟</h2>
    <p class="sub">الرسائل من هذه الصناديق وإليها تُحتسب من داخل الشؤون القانونية: يُعدّ المشروع «منجزاً» عندما يُرسل أحدها النتيجة إلى الجهة، ولا تُحتسب المراسلات بينها. لا تُضاف إلى فريق العمل ولا تظهر فيمن يعمل على المشروع.</p>
    <ul class="mbkinds">${MB_ROLES.map(([c, n, d]) => `<li><div><b>${n}</b><span class="small">${d}</span></div><span class="num" aria-label="${counts[c]} مفعّل">${counts[c]}</span></li>`).join('')}</ul></section>`;
  const rows = mailboxes.map((m) => `<tr${m.active ? '' : ' class="off"'}><td><b dir="ltr" style="unicode-bidi:isolate">${esc(m.address)}</b>${(m.names || []).length ? `<div class="small">${esc(m.names.join('، '))}</div>` : ''}</td>
      <td data-l="النوع">${esc(mbRoleName(m.role))}</td><td data-l="الإدارة">${m.role === 'DEPARTMENT_TEAM' ? esc(m.unitName || '') || '<span class="chip" style="background:#FFF4DB;color:#6B4E00">اختر الإدارة</span>' : '—'}</td>
      <td data-l="الحالة">${ok(m.active)}</td>
      <td><a class="clink" href="${href({ view: 'team', tab: 'mailboxes', mb: m.id })}">${PEN_ICON}تعديل</a></td></tr>`).join('')
    || '<tr><td colspan="5" class="empty">لا توجد صناديق بريد مشتركة بعد. أضف أولها من الأعلى.</td></tr>';
  const list = `<section class="card" style="padding:0"><div class="scroll"><table class="cards"><thead><tr><th>العنوان</th><th>النوع</th><th>الإدارة</th><th>الحالة</th><th></th></tr></thead><tbody>${rows}</tbody></table></div></section>`;
  let panel = '';
  if (openPanel) {
    const m = typed(editing);
    const sw = editing.active
      ? `<button class="btn danger" name="switch" value="off" formnovalidate style="margin-inline-start:auto">إيقاف الصندوق</button>`
      : `<button class="btn" name="switch" value="on" formnovalidate style="margin-inline-start:auto">تفعيل الصندوق</button>`;
    panel = `<div class="dov"><a class="dov-bg" href="${esc(tabHref)}" aria-label="إغلاق" tabindex="-1"></a>
    <aside class="drawer" role="dialog" aria-modal="true" aria-labelledby="dtitle"><form method="post" action="${esc(href({ view: 'team', tab: 'mailboxes', mb: editing.id }))}">${hid(editing.id)}
      <header><div><div class="dt" id="dtitle">تعديل صندوق البريد</div><div class="small" dir="ltr" style="text-align:right">${esc(editing.address)}</div></div><a class="dx" href="${esc(tabHref)}" aria-label="إغلاق">×</a></header>
      <div class="dbody">${failed && String(body.mailbox_id || '') === String(editing.id) ? `<div class="flash err" role="alert">لم يُحفظ: ${esc(result.error || 'خطأ غير معروف')}</div>` : ''}${fields(m, true)}
        <p class="note" style="margin-top:16px">${editing.active ? 'إيقاف الصندوق يعني أن رسائله لن تُحتسب من داخل الشؤون القانونية من الآن. لا يُحذف، ويمكن تفعيله مرة أخرى.' : 'هذا الصندوق موقوف: رسائله لا تُحتسب من داخل الشؤون القانونية.'}</p></div>
      <footer><button class="btn primary">حفظ</button><a class="btn" href="${esc(tabHref)}">إلغاء</a>${sw}</footer></form></aside></div>`;
  }
  return `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(420px,100%),1fr));gap:16px;align-items:start">${addCard}${kindsCard}</div>${list}${panel}`;
}


const page_ = VIEW === 'quality' ? qualityView() : VIEW === 'feedback' ? feedbackView() : VIEW === 'chat' ? chatView() : VIEW === 'projects' ? projectsView() : VIEW === 'project' ? projectView() : VIEW === 'review' ? reviewView() : VIEW === 'team' ? teamView() : mainView();
const html = LANG === 'en' ? toEnglish(page_) : page_;
return [{ json: { html } }];
