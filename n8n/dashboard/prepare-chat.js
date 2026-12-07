// Builds the chat assistant's request from the dashboard data: only what this page may show
// (confidential projects are never in the data), as a compact table plus ready-made totals,
// so the model answers from facts and does not have to count.
const D = $('Read tracker data').first().json.data || {};
const auth = $('Check login').first().json;
const req = $('Login settings').first().json;
const b = typeof req.body === 'object' && req.body ? req.body : {};
const question = String(auth.question || '');
let history = [];
try { history = JSON.parse(String(b.hist || '[]')); } catch (e) { history = []; }
history = (Array.isArray(history) ? history : []).filter((t) => t && typeof t.q === 'string' && typeof t.a === 'string').slice(-3)
  .map((t) => ({ q: t.q.slice(0, 500), a: t.a.slice(0, 1500) }));

const HOLDER = { OFFICE: 'لدى الشؤون القانونية والتشريعات', ENTITY: 'مع الجهة', SECTOR: 'مع القطاع', STOPPED: 'موقوف', CLOSED: 'منجز' };
const projects = D.projects || [];
const today = String(D.today || '').slice(0, 10);
const days = (a, b) => Math.round((Date.parse(String(b).slice(0, 10)) - Date.parse(String(a).slice(0, 10))) / 864e5);
const rows = projects.slice(0, 400).map((p) => {
  const r = (p.rounds || [])[(p.rounds || []).length - 1];
  const over = r && r.target != null && !r.replied && r.workingDays > r.target;
  const since = r ? (r.replied && p.holder !== 'OFFICE' ? r.replied : r.received) : null;
  return [p.ref, p.title, p.type, HOLDER[p.holder] || p.holder, p.status || '', p.entity || '', [p.officeDept || p.officeSector, p.holder === 'SECTOR' ? [p.extSector, p.extDept].filter(Boolean).join(' / ') : ''].filter(Boolean).join(' · '),
    (p.members || []).join('، '), p.ageDays ?? '', r ? `${r.n}: ${r.workingDays}${r.target != null ? '/' + r.target : ''} يوم عمل${r.replied ? ' (رُدّ عليها)' : ''}${over ? ' متجاوزة' : ''}` : '',
    p.holder === 'CLOSED' || !since ? '' : days(since, today), p.targetDate || '', String(p.lastAction || '').slice(0, 160)].join(' | ');
});
const open = projects.filter((p) => p.holder !== 'CLOSED');
const count = (list, key) => Object.entries(list.reduce((m, p) => { for (const k of [].concat(key(p) || [])) if (k) m[k] = (m[k] || 0) + 1; return m; }, {})).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k}: ${n}`).join('، ');
const overdue = open.filter((p) => { const r = (p.rounds || [])[(p.rounds || []).length - 1]; return r && r.target != null && !r.replied && r.workingDays > r.target; }).map((p) => p.ref);
const facts = [
  `اليوم: ${today}`,
  `عدد المشاريع المعروضة: ${projects.length}، المفتوحة: ${open.length}، المنجزة: ${projects.length - open.length}`,
  `المفتوحة حسب مكان الانتظار: ${count(open, (p) => HOLDER[p.holder])}`,
  `المفتوحة حسب النوع: ${count(open, (p) => p.type)}`,
  `المفتوحة حسب الجهة: ${count(open, (p) => p.entity)}`,
  `المفتوحة حسب المستشار: ${count(open, (p) => p.members)}`,
  `الجولات الحالية المتجاوزة لمؤشر مدة الرد (${overdue.length}): ${overdue.join('، ') || 'لا يوجد'}`,
  `رسائل بانتظار المراجعة: ${(D.review || []).length}`,
].join('\n');

const system = `أنت «المساعد الذكي» في لوحة متابعة المشاريع التشريعية لدى الشؤون القانونية والتشريعات.
أجب مباشرة دون تفكير مطوّل، بالعربية الفصحى باختصار ووضوح (لا تتجاوز 120 كلمة إلا عند سرد قائمة)، من البيانات أدناه فقط. لا تخترع مشاريع أو أرقاماً أو تواريخ، وإن لم تجد الجواب فقل ذلك واقترح البحث برقم المرجع أو الجهة.
اذكر رقم مرجع كل مشروع تتحدث عنه كما هو مكتوب (مثل ق-2026-0001). استعمل الإحصاءات الجاهزة للأعداد بدل العدّ بنفسك.
استعمل كلمة «متوسط» للمعدلات ولا تستعمل «وسيط». أنت للاطلاع فقط: لا تستطيع تعديل أي مشروع أو إرسال أي رسالة، فإن طُلب ذلك فوجّه المستخدم إلى التطبيق.
المشاريع السرية غير موجودة في هذه البيانات؛ إن سُئلت عن مشروع غير موجود فقل إنه غير متاح في هذه اللوحة دون تأكيد وجوده أو نفيه.
لا تستعمل جداول Markdown ولا عناوين؛ نص عادي مع قوائم مرقمة قصيرة عند الحاجة.
مدة الجولة بأيام العمل (دون السبت والأحد والعطل). أيام الانتظار أيام تقويمية منذ ورود الجولة أو منذ الرد عليها إن كان المشروع لدى الجهة أو القطاع.

إحصاءات جاهزة:
${facts}

المشاريع (المرجع | العنوان | النوع | مكان الانتظار | الحالة | الجهة | الإدارة أو القطاع | المستشارون | عمر المشروع بالأيام | الجولة الحالية | أيام الانتظار | التاريخ المستهدف | آخر إجراء):
${rows.join('\n') || 'لا توجد مشاريع بعد.'}`;

// Which page the question was asked on, so «this project» means the open project.
const q = req.query || {};
const onProject = q.view === 'project' ? projects.find((p) => p.ref === String(q.ref || '')) : null;
const where = onProject ? `(المستخدم يسأل من صفحة المشروع ${onProject.ref}: ${onProject.title})\n` : q.view === 'review' ? '(المستخدم يسأل من قائمة المراجعة)\n' : '';
// The earlier turns of this conversation go with the question, so follow-ups like «وما آخر إجراء فيه؟» work.
const user = (history.length ? 'المحادثة السابقة:\n' + history.map((t) => `سؤال: ${t.q}\nجواب: ${t.a}`).join('\n\n') + '\n\nالسؤال الجديد:\n' : '') + where + question;
// A new conversation: the assistant also names it (last line «العنوان: …»), so the saved list has readable titles.
const conv = /^\d{1,9}$/.test(String(b.conv || '')) ? String(b.conv) : '';
// Every answer ends with up to three follow-up questions («اقتراحات: …»), shown as buttons under the latest answer.
const followUps = '\n\nبعد إجابتك أضف سطراً بالصيغة «اقتراحات: سؤال | سؤال | سؤال» فيه سؤالان أو ثلاثة أسئلة متابعة قصيرة (أقل من 10 كلمات لكل سؤال) يمكن الإجابة عنها من البيانات أعلاه، واذكر رقم المرجع فيها عند الحديث عن مشروع بعينه.';
// English version (7 Dec 2026): the person reads the dashboard in English, so the answer is in English. The two format
// lines keep their Arabic labels («اقتراحات:», «العنوان:») because «Chat record» reads them; their content is in English.
let lang = 'ar';
try { lang = ($('Read tracker data').first().json.data || {}).lang === 'en' ? 'en' : 'ar'; } catch (e) { lang = 'ar'; }
const english = lang === 'en' ? '\n\nThe person reads the dashboard in English: answer in clear English. Say "average" (the mean), never "median". Keep project references, titles and entity names as they are in the data. Keep the line labels «اقتراحات:» and «العنوان:» exactly in Arabic, but write the suggested questions and the title in English.' : '';
const titled = system + followUps + english + (conv ? '' : '\nوهذه أول رسالة في محادثة جديدة: أضف بعده سطراً أخيراً بالصيغة «العنوان: …» فيه عنوان قصير للمحادثة من 2 إلى 6 كلمات يصف موضوع السؤال (مثل: العنوان: المشاريع المتأخرة لدى الجهات).');
// «إعادة المحاولة»: the failed answer this question replaces.
const retry = /^\d{1,9}$/.test(String(b.retry || '')) ? String(b.retry) : '';
// big: the chat was enlarged; it stays enlarged after the answer.
return [{ json: { question, history, system: titled, user, asked: question.length > 0, big: String(b.big || '') === '1', conv, retry } }];
