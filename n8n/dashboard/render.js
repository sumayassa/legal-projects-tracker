// Builds the read-only dashboard page from the database query («Read tracker data»).
// Everything is rendered here, so the page works even where n8n blocks scripts in webhook pages;
// the small script at the end only adds search and filters.
const D = $input.first().json.data || {};
const projects = D.projects || [];
const emails = D.emails || [];
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const day = (v) => (v ? String(v).slice(0, 10) : '—');
const avg = (a) => (a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : null);

const HOLDERS = [
  ['OFFICE', 'لدى الشؤون القانونية والتشريعات', '#163F5F'],
  ['ENTITY', 'مع الجهة', '#86784E'],
  ['SECTOR', 'مع القطاع', '#06626A'],
  ['STOPPED', 'موقوف', '#A08EB9'],
];
const HOLDER_NAME = Object.fromEntries([...HOLDERS.map(([k, l]) => [k, l]), ['CLOSED', 'منجز']]);
const HOLDER_CHIP = { OFFICE: ['#E2E8EE', '#163F5F'], ENTITY: ['#EFEBE1', '#5C5236'], SECTOR: ['#E3F0F1', '#06626A'], STOPPED: ['#EEEAF4', '#5B4B78'], CLOSED: ['#E6EFE9', '#3C7855'] };

const open = projects.filter((p) => p.holder !== 'CLOSED');
const closed = projects.length - open.length;
const lastRound = (p) => (p.rounds && p.rounds.length ? p.rounds[p.rounds.length - 1] : null);
const overTarget = (r) => r && r.target != null && !r.replied && r.workingDays > r.target;
const allRounds = projects.flatMap((p) => p.rounds || []);
const repliedWithTarget = allRounds.filter((r) => r.replied && r.target != null);
const within = repliedWithTarget.filter((r) => r.workingDays <= r.target).length;
const openOver = open.filter((p) => overTarget(lastRound(p))).length;

// Groups projects into sector → department rows for the waiting chart.
function breakdown(items, sectorKey, deptKey, total) {
  const groups = new Map();
  for (const p of items) {
    const s = p[sectorKey] || 'غير محدد';
    if (!groups.has(s)) groups.set(s, { items: [], depts: new Map() });
    const g = groups.get(s);
    g.items.push(p);
    if (p[deptKey]) {
      if (!g.depts.has(p[deptKey])) g.depts.set(p[deptKey], []);
      g.depts.get(p[deptKey]).push(p);
    }
  }
  const row = (name, list, cls) => {
    const days = avg(list.map((p) => p.ageDays).filter((d) => d != null));
    const over = list.filter((p) => overTarget(lastRound(p))).length;
    return `<div class="${cls}"><div class="row"><span>${esc(name)}</span><span><b>${list.length}</b>${days != null ? ` · ${days} يوماً` : ''}${over ? ` · <span class="warn">${over} متجاوزة</span>` : ''}</span></div>`
      + `<div class="bar ${cls}-bar"><i style="width:${total ? (list.length / total) * 100 : 0}%"></i></div></div>`;
  };
  return [...groups.entries()].sort((a, b) => b[1].items.length - a[1].items.length).map(([name, g]) =>
    row(name, g.items, 'sec') + [...g.depts.entries()].map(([dn, dl]) => row(dn, dl, 'dept')).join('')).join('');
}

const maxHolder = Math.max(1, ...HOLDERS.map(([k]) => open.filter((p) => p.holder === k).length));
const holderRows = HOLDERS.map(([k, label, color]) => {
  const list = open.filter((p) => p.holder === k);
  const days = avg(list.map((p) => p.ageDays).filter((d) => d != null));
  const head = `<div class="row"><span><i class="dot" style="background:${color}"></i>${label}</span><span><b>${list.length}</b>${days != null ? ` <span class="muted">· متوسط ${days} يوماً</span>` : ''}</span></div>`
    + `<div class="bar"><i style="width:${(list.length / maxHolder) * 100}%;background:${color}"></i></div>`;
  if ((k === 'OFFICE' || k === 'SECTOR') && list.length) {
    const inner = k === 'OFFICE' ? breakdown(list, 'officeSector', 'officeDept', list.length) : breakdown(list, 'extSector', 'extDept', list.length);
    return `<details class="holder" ${k === 'OFFICE' ? 'open' : ''}><summary>${head}<span class="more">التفصيل حسب القطاع والإدارة</span></summary><div class="tree">${inner}</div></details>`;
  }
  return `<div class="holder">${head}</div>`;
}).join('');

const types = new Map();
for (const p of projects) {
  const t = types.get(p.type) || { open: 0, closed: 0 };
  if (p.holder === 'CLOSED') t.closed++; else t.open++;
  types.set(p.type, t);
}
const typeRows = [...types.entries()].sort((a, b) => (b[1].open + b[1].closed) - (a[1].open + a[1].closed))
  .map(([t, c]) => `<tr><td>${esc(t)}</td><td class="num">${c.open}</td><td class="num">${c.closed}</td></tr>`).join('')
  || '<tr><td colspan="3" class="empty">لا توجد مشاريع بعد</td></tr>';

const chip = (h) => { const [bg, fg] = HOLDER_CHIP[h] || ['#eee', '#333']; return `<span class="chip" style="background:${bg};color:${fg}">${esc(HOLDER_NAME[h] || h)}</span>`; };
const projectRows = projects.map((p) => {
  const r = lastRound(p);
  const roundTxt = r ? `الجولة ${r.n}: ${r.workingDays} يوم عمل${r.target != null ? ` من ${r.target}` : ''}${r.replied ? ' (رُدّ عليها)' : ''}` : '—';
  const unit = [p.officeDept || p.officeSector, p.holder === 'SECTOR' ? [p.extSector, p.extDept].filter(Boolean).join(' ← ') : null].filter(Boolean).join(' · ');
  const hist = (p.rounds || []).map((x) => `<li>الجولة ${x.n}: ورد ${day(x.received)}${x.replied ? `، رُدّ ${day(x.replied)}` : '، بانتظار الرد'} · ${x.workingDays} يوم عمل${x.target != null ? ` (المؤشر ${x.target})` : ''}</li>`).join('');
  const search = [p.ref, p.title, p.type, p.status, p.entity, unit].join(' ');
  return `<tr class="p" data-holder="${esc(p.holder)}" data-search="${esc(search)}"><td class="ref">${esc(p.ref)}</td>`
    + `<td><details><summary>${esc(p.title)}</summary><div class="detail"><div>آخر إجراء: ${esc(p.lastAction || '—')}</div><ul>${hist}</ul></div></details></td>`
    + `<td data-l="النوع">${esc(p.type)}</td><td data-l="الحالة">${chip(p.holder)}<div class="small">${esc(p.status)}</div></td><td data-l="الجهة">${esc(p.entity || '—')}</td><td data-l="الإدارة / القطاع">${esc(unit || '—')}</td>`
    + `<td class="num" data-l="العمر (يوم)">${p.ageDays ?? '—'}</td><td data-l="الجولة الحالية" class="${overTarget(r) ? 'warn' : ''}">${esc(roundTxt)}</td></tr>`;
}).join('') || '<tr><td colspan="8" class="empty">لا توجد مشاريع بعد. أرسل بريداً تجريبياً وشغّل سير العمل.</td></tr>';

const EMAIL = { APPLIED: ['طُبّق', '#E6EFE9', '#3C7855'], PENDING_REVIEW: ['بانتظار المراجعة', '#FBF0DC', '#8A5A00'], IGNORED: ['غير متعلق', '#EEEEEE', '#555'], FAILED: ['تعذّرت القراءة', '#F8E3DC', '#B4441B'], DISMISSED: ['مستبعد', '#EEEEEE', '#555'] };
const INTENT = { new_project: 'مشروع جديد', update_project: 'تحديث مشروع', not_relevant: 'غير متعلق' };
// Emails waiting for review: what the model extracted, in a form the reviewer can correct, then approve or dismiss.
const NATURE = { LEGISLATIVE: 'تشريعي', NON_LEGISLATIVE: 'غير تشريعي' };
const review = D.review || [];
const LISTS = D.lists || {};
const CSRF = $('Check login').first().json.csrf || '';
const opt = (value, label, selected) => `<option value="${esc(value)}"${selected ? ' selected' : ''}>${esc(label)}</option>`;
const select = (name, items, current, blank) => {
  const known = items.some(([v]) => v === current);
  return `<select name="${name}">${blank !== undefined ? opt('', blank, !current) : ''}${!known && current ? opt(current, current + ' (غير موجود في القائمة)', true) : ''}${items.map(([v, l]) => opt(v, l, v === current)).join('')}</select>`;
};
const entityOptions = `<datalist id="entities">${(LISTS.entities || []).map((e) => `<option value="${esc(e)}">`).join('')}</datalist>`;
// Shows the result of the last approve / dismiss.
let flash = '';
try {
  const r = $('Save review').first().json.result || {};
  flash = r.status === 'APPLIED' ? `<div class="flash ok">تم الاعتماد${r.projectRef ? `: ${esc(r.projectRef)}` : ''}</div>`
    : r.status === 'DISMISSED' ? '<div class="flash ok">تم الاستبعاد</div>'
    : r.status === 'UNHIDDEN' ? '<div class="flash ok">أُظهرت تفاصيل الرسالة</div>'
    : r.status ? `<div class="flash err">لم يُعتمد: ${esc(r.reason || r.status)}</div>` : '';
} catch (e) { /* no review action in this request */ }
const reviewCards = review.map((r) => {
  const when = r.receivedAt ? new Date(r.receivedAt).toLocaleString('en-GB', { timeZone: 'Asia/Dubai', dateStyle: 'short', timeStyle: 'short' }) : '—';
  const head = `<div class="row"><b>${esc(r.subject)}</b><span class="small nowrap">${esc(when)}</span></div><div class="small">${esc(r.from)}${r.confidence != null ? ` · ثقة ${Math.round(r.confidence * 100)}%` : ''}</div>`
    + `<div class="why">سبب الانتظار: ${esc(r.reason || '—')}</div>`;
  if (r.hidden) {
    return `<form class="rv" method="post" action="?">${head}<input type="hidden" name="review" value="${r.id}"><input type="hidden" name="csrf" value="${esc(CSRF)}">
      <p class="small">قد تكون الرسالة سرية، لذلك لا تُعرض تفاصيلها هنا. افتحها في Outlook: إن لم تكن سرية فأظهر تفاصيلها لمراجعتها، وإلا فاستبعدها وسجّل المشروع لاحقاً في التطبيق مع قائمة الاطلاع.</p>
      <div class="btns"><button name="decision" value="unhide" class="b2">ليست سرية، أظهر التفاصيل</button><button name="decision" value="dismiss" class="b3">استبعاد</button></div></form>`;
  }
  const types = (LISTS.types || []).map((t) => [t.code, t.name]);
  const fields = `
    <label>الطلب ${select('intent', [['new_project', 'مشروع جديد'], ['update_project', 'تحديث مشروع قائم'], ['not_relevant', 'غير متعلق']], r.intent)}</label>
    <label>المشروع القائم (للتحديث) ${select('matchRef', (LISTS.projects || []).map((p) => [p.ref, p.ref + ' · ' + p.title]), r.matchRef || '', '—')}</label>
    <label class="wide">الموضوع <input name="title" value="${esc(r.title || '')}"></label>
    <label>نوع المشروع ${select('typeCode', types, r.typeCode || '', '—')}</label>
    <label>الطبيعة ${select('nature', [['LEGISLATIVE', 'تشريعي'], ['NON_LEGISLATIVE', 'غير تشريعي']], r.nature || '', 'غير محدد')}</label>
    <label>الجهة <input name="entityName" list="entities" value="${esc(r.entity || '')}"></label>
    <label>الإدارة المختصة ${select('departmentCode', (LISTS.departments || []).map((d) => [d.code, d.name]), r.departmentCode || '', '—')}</label>
    <label>الحالة ${select('statusCode', (LISTS.statuses || []).map((s) => [s.code, s.name]), r.statusCode || '', 'دون تغيير')}</label>
    <label>تاريخ الورود <input type="date" name="receivedAt" value="${esc(r.receivedOn || '')}"></label>
    <label>تاريخ الرد <input type="date" name="repliedAt" value="${esc(r.repliedOn || '')}"></label>
    <label class="wide">آخر إجراء <input name="action" value="${esc(r.action || '')}"></label>
    <label class="check"><input type="checkbox" name="confidential" value="1"> مشروع سري (يُخفى من هذه اللوحة)</label>`;
  return `<form class="rv" method="post" action="?">${head}${r.why ? `<div class="small">تعليل النموذج: ${esc(r.why)}</div>` : ''}
    <input type="hidden" name="review" value="${r.id}"><input type="hidden" name="csrf" value="${esc(CSRF)}"><div class="grid">${fields}</div>
    <div class="btns"><button name="decision" value="apply" class="b1">اعتماد</button><button name="decision" value="dismiss" class="b3">استبعاد</button></div></form>`;
}).join('') || '<p class="empty">لا توجد رسائل بانتظار المراجعة</p>';

const emailRows = emails.map((e) => {
  const [label, bg, fg] = EMAIL[e.status] || [e.status, '#eee', '#333'];
  const when = e.receivedAt ? new Date(e.receivedAt).toLocaleString('en-GB', { timeZone: 'Asia/Dubai', dateStyle: 'short', timeStyle: 'short' }) : '—';
  return `<tr><td class="nowrap">${esc(when)}</td><td>${esc(e.subject)}<div class="small">${esc(e.from)}</div></td>`
    + `<td data-l="النتيجة"><span class="chip" style="background:${bg};color:${fg}">${label}</span></td><td data-l="التصنيف">${esc(INTENT[e.intent] || '—')}${e.confidence != null ? `<div class="small">ثقة ${Math.round(e.confidence * 100)}%</div>` : ''}</td>`
    + `<td data-l="المشروع">${esc(e.ref || '—')}</td><td class="small" data-l="السبب">${esc(e.reason || '')}</td></tr>`;
}).join('') || '<tr><td colspan="6" class="empty">لم تصل رسائل بعد</td></tr>';
const ec = D.emailCounts || {};

const tile = (label, value, note) => `<div class="tile"><div class="tl">${label}</div><div class="tv">${value}</div>${note ? `<div class="small">${note}</div>` : ''}</div>`;
const count = (k) => open.filter((p) => p.holder === k).length;

const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>لوحة متابعة المشاريع التشريعية</title><style>
:root{--navy:#163F5F;--gold:#86784E;--teal:#06626A;--ink:#171717;--muted:#5A5A5A;--line:#E4DFD3;--bg:#F7F5F0;--card:#fff;--warn:#B4441B}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.6 "Graphik Arabic","Segoe UI",Tahoma,"Noto Sans Arabic",sans-serif}
header{background:var(--navy);color:#fff;padding:18px 16px}header .in,main{max-width:1240px;margin:0 auto}
h1{margin:0;font-size:22px;font-weight:600}header .small{color:#C9D6E0}main{padding:16px;display:flex;flex-direction:column;gap:16px}
.card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:18px}h2{margin:0 0 4px;font-size:17px;color:var(--navy)}
.sub{margin:0 0 14px;color:var(--muted);font-size:13.5px}.tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:12px}
.tile{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:14px;border-top:3px solid var(--gold)}.tl{color:var(--muted);font-size:13px}.tv{font-size:26px;font-weight:700;color:var(--navy)}
.grid2{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(420px,100%),1fr));gap:16px}
.row{display:flex;justify-content:space-between;gap:8px;align-items:center}.dot{display:inline-block;width:10px;height:10px;border-radius:3px;margin-inline-end:8px}
.bar{height:10px;background:#EFECE5;border-radius:4px;margin:6px 0 12px;overflow:hidden}.bar i{display:block;height:100%;border-radius:4px;background:#45657F}
.sec-bar{height:7px}.dept-bar{height:5px}.dept-bar i{background:#7E95A7}.sec{font-weight:600;font-size:14px}.dept{font-size:13px;color:#424242;padding-inline-start:16px}
details.holder>summary{list-style:none;cursor:pointer}details.holder>summary::-webkit-details-marker{display:none}.more{font-size:13px;color:var(--navy);text-decoration:underline}
.tree{border-inline-start:2px solid #D5DEE5;padding-inline-start:12px;margin:8px 0 14px}
table{width:100%;border-collapse:collapse;font-size:14px}th{background:#F1EEE6;color:var(--navy);font-weight:600;text-align:start;padding:8px}td{padding:8px;border-top:1px solid var(--line);vertical-align:top}
.num{text-align:center}.ref{white-space:nowrap;font-weight:600;color:var(--navy)}.nowrap{white-space:nowrap}.small{font-size:12.5px;color:var(--muted)}.muted{color:var(--muted)}
.warn{color:var(--warn)}.empty{text-align:center;color:var(--muted);padding:24px}.chip{display:inline-block;padding:1px 10px;border-radius:999px;font-size:12.5px;white-space:nowrap}
.scroll{overflow-x:auto}.tools{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px}.tools input,.tools select{font:inherit;padding:6px 10px;border:1px solid var(--line);border-radius:8px;min-height:40px;background:#fff}
.tools input{flex:1;min-width:200px}td details summary{cursor:pointer}.detail{margin-top:6px;font-size:13px;color:#424242}.detail ul{margin:4px 0;padding-inline-start:18px}
.note{font-size:12.5px;color:var(--muted)}.grid{display:grid;grid-template-columns:1fr 1fr;gap:8px 12px;margin-top:10px}.grid label{display:flex;flex-direction:column;gap:3px;font-size:12.5px;color:var(--muted)}.grid .wide,.grid .check{grid-column:1/-1}.grid .check{flex-direction:row;align-items:center;gap:8px;color:#424242;font-size:13.5px}.grid input:not([type=checkbox]),.grid select{font:inherit;font-size:14px;color:var(--ink);padding:6px 8px;border:1px solid #CFC9BA;border-radius:6px;min-height:38px;background:#fff;width:100%}.btns{display:flex;gap:8px;margin-top:12px;flex-wrap:wrap}.btns button{font:inherit;border-radius:8px;min-height:40px;padding:0 16px;cursor:pointer;border:1px solid transparent}.b1{background:var(--navy);color:#fff}.b2{background:#E2E8EE;color:var(--navy)}.b3{background:#fff;border-color:#CFC9BA !important;color:#424242}.flash{margin:0 0 12px;padding:10px 12px;border-radius:8px;font-size:14px}.flash.ok{background:#E6EFE9;color:#3C7855}.flash.err{background:#F8E3DC;color:var(--warn)}@media (max-width:520px){.grid{grid-template-columns:1fr}}.rvs{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(460px,100%),1fr));gap:12px}.rv{border:1px solid var(--line);border-inline-start:4px solid #C9A04A;border-radius:10px;padding:12px 14px}.rv .row{align-items:flex-start}.fields{margin-top:8px;font-size:14px;display:flex;flex-direction:column;gap:2px}.why{margin-top:8px;font-size:12.5px;color:#8A5A00;background:#FBF0DC;border-radius:6px;padding:4px 8px}.top{display:flex;justify-content:space-between;align-items:center;gap:12px}.out{color:#fff;font-size:13.5px;border:1px solid #5C7A92;border-radius:8px;padding:6px 12px;text-decoration:none;white-space:nowrap}.out:hover{background:#0F3049}
@media (max-width:700px){table.cards thead{display:none}table.cards tr{display:block;border-top:1px solid var(--line);padding:10px 0}table.cards td{display:block;border:none;padding:2px 4px;text-align:start}table.cards td[data-l]::before{content:attr(data-l) ": ";color:var(--muted);font-size:12.5px}table.cards td.ref{font-size:15px}}
</style></head><body>
<header><div class="in"><div class="top"><h1>لوحة متابعة المشاريع التشريعية</h1><a class="out" href="?logout=1">تسجيل الخروج</a></div><div class="small">نسخة تجريبية · بيانات ${esc(day(D.today))} · المشاريع السرية غير معروضة</div></div></header>
<main>
<div class="tiles">
${tile('المشاريع المفتوحة', open.length)}${tile('لدى الشؤون القانونية', count('OFFICE'))}${tile('مع الجهة', count('ENTITY'))}${tile('مع القطاع', count('SECTOR'))}${tile('موقوف', count('STOPPED'))}${tile('منجزة', closed)}
${tile('الرد ضمن المؤشر', repliedWithTarget.length ? Math.round((within / repliedWithTarget.length) * 100) + '%' : '—', `${within} من ${repliedWithTarget.length} جولة`)}${tile('جولات مفتوحة متجاوزة', openOver)}
</div>
<div class="grid2">
<section class="card"><h2>حالة الانتظار حسب الجهة</h2><p class="sub">المشاريع المفتوحة حسب من لديه المشروع الآن، مع متوسط العمر منذ أول ورود.</p>${holderRows}</section>
<section class="card"><h2>حسب نوع المشروع</h2><p class="sub">عدد المشاريع المفتوحة والمنجزة</p><div class="scroll"><table><thead><tr><th>النوع</th><th class="num">مفتوح</th><th class="num">منجز</th></tr></thead><tbody>${typeRows}</tbody></table></div></section>
</div>
<section class="card"><h2>المشاريع</h2><p class="sub">اضغط على عنوان المشروع لعرض الجولات وآخر إجراء.</p>
<div class="tools"><input id="q" type="search" placeholder="بحث بالمرجع أو العنوان أو الجهة"><select id="h"><option value="">كل الحالات</option><option value="OPEN">المفتوحة</option>${[...HOLDERS, ['CLOSED', 'منجز']].map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></div>
<div class="scroll"><table class="cards"><thead><tr><th>المرجع</th><th>الموضوع</th><th>النوع</th><th>الحالة</th><th>الجهة</th><th>الإدارة / القطاع</th><th class="num">العمر (يوم)</th><th>مدة الجولة الحالية</th></tr></thead><tbody>${projectRows}</tbody></table></div></section>
<section class="card" id="review"><h2>بانتظار المراجعة</h2><p class="sub">ما استخرجه النموذج من كل رسالة لم تُطبّق تلقائياً. صحّح ما يلزم ثم اعتمد أو استبعد.</p>${flash}${entityOptions}<div class="rvs">${reviewCards}</div></section>
<section class="card"><h2>آخر الرسائل الواردة</h2><p class="sub">طُبّق ${ec.APPLIED || 0} · بانتظار المراجعة ${ec.PENDING_REVIEW || 0} · غير متعلق ${ec.IGNORED || 0} · تعذّرت القراءة ${ec.FAILED || 0}</p>
<div class="scroll"><table class="cards"><thead><tr><th>الوقت</th><th>الموضوع</th><th>النتيجة</th><th>التصنيف</th><th>المشروع</th><th>السبب</th></tr></thead><tbody>${emailRows}</tbody></table></div></section>
<p class="note">مدة الجولة بأيام العمل بعد تاريخ الورود حتى الرد أو اليوم، دون السبت والأحد والعطل الرسمية.</p>
</main>
<script>(function(){var q=document.getElementById('q'),h=document.getElementById('h');function f(){var t=q.value.trim(),v=h.value;document.querySelectorAll('tr.p').forEach(function(r){var ok=(!t||r.dataset.search.indexOf(t)>-1)&&(!v||(v==='OPEN'?r.dataset.holder!=='CLOSED':r.dataset.holder===v));r.style.display=ok?'':'none';});}q.addEventListener('input',f);h.addEventListener('change',f);})();</script>
</body></html>`;

return [{ json: { html } }];
