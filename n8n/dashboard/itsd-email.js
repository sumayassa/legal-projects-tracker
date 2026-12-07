// Builds the email to the IT service desk (ITSD) for feedback sent from the dashboard («إرسال ملاحظة»), or sent again
// from the side panel («إرسال إلى ITSD»). Settings in «Login settings»: itsdEmail (empty = off; several with ;),
// itsdKinds (which kinds go by themselves: PROBLEM by default; PROBLEM,SUGGESTION for both), dashboardUrl (optional,
// for the link; otherwise taken from the request). Output: send (true → «Email ITSD»), id and reason for «Record ITSD».
const cfg = $('Login settings').first().json;
let r = {};
try { r = $('Save review').first().json.result || {}; } catch (e) { /* nothing saved */ }
const m = r.mail;
if (!r.ok || r.form !== 'feedback' || !m || !['new', 'itsd'].includes(r.action)) return [{ json: { send: false, id: 0 } }];
const to = String(cfg.itsdEmail || '').split(/[;,\s]+/).map((x) => x.trim()).filter((x) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x));
const kinds = String(cfg.itsdKinds || 'PROBLEM').toUpperCase().split(/[,;\s]+/).filter(Boolean);
if (!to.length) {
  // Only a request by hand is recorded as failed; with no address set, new feedback is simply not emailed.
  return [{ json: { send: false, id: r.action === 'itsd' ? m.id : 0, reason: 'لم يُضبط عنوان بريد ITSD (itsdEmail في «Login settings»)' } }];
}
if (r.action === 'new' && !kinds.includes(m.kind)) return [{ json: { send: false, id: 0 } }];

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const KIND = { PROBLEM: 'مشكلة', SUGGESTION: 'اقتراح' };
const PRIORITY = { HIGH: 'عالي', MEDIUM: 'متوسط', LOW: 'منخفض' };
const h = cfg.headers || {};
const base = String(cfg.dashboardUrl || '').trim()
  || `${String(h['x-forwarded-proto'] || 'https').split(',')[0]}://${String(h['x-forwarded-host'] || h.host || '').split(',')[0]}/webhook/legal-tracker-dashboard`;
const link = (q) => `${base.replace(/[?#].*$/, '')}${q}`;
const itemLink = link(`?view=feedback&f=all&fb=${m.id}`);
const pageLink = /^\?/.test(String(m.url || '')) ? link(m.url) : '';
const d = new Date(new Date(m.createdAt).getTime() + 4 * 3600e3).toISOString().replace('T', ' ').slice(0, 16);
const row = (k, v) => `<tr><td style="padding:6px 10px;color:#5A5A5A;white-space:nowrap;vertical-align:top">${k}</td><td style="padding:6px 10px">${v}</td></tr>`;
const html = `<div dir="rtl" style="font-family:Calibri,'Segoe UI',Tahoma,sans-serif;font-size:15px;color:#171717">
<p>ملاحظة جديدة من مختبري متتبع المشاريع القانونية (الشؤون القانونية والتشريعات).</p>
<table style="border-collapse:collapse;border:1px solid #E4E0D6">
${row('رقم الملاحظة', `#${m.id}`)}${row('النوع', esc(KIND[m.kind] || m.kind))}${row('الأولوية', esc(PRIORITY[m.priority] || m.priority))}
${row('الصفحة', pageLink ? `<a href="${esc(pageLink)}">${esc(m.page)}</a>` : esc(m.page))}${m.projectRef ? row('المشروع', esc(m.projectRef)) : ''}
${row('المرسل', esc(m.author))}${row('التاريخ', esc(d))}${m.checkNo ? row('بند الاختبار', String(m.checkNo)) : ''}
${row('الملاحظة', esc(m.comment).replace(/\n/g, '<br>'))}${row('لقطة الشاشة', m.shot ? 'مرفقة بهذه الرسالة' : 'لا توجد')}
</table>
<p><a href="${esc(itemLink)}">فتح الملاحظة في المتتبع</a> (يحتاج تسجيل الدخول إلى لوحة المتابعة).</p>
<p style="color:#5A5A5A;font-size:13px">أُرسلت هذه الرسالة تلقائياً من لوحة متابعة المشاريع التشريعية. للرد على المختبِر استخدم «متابعة الملاحظات» في اللوحة.</p></div>`;
const ext = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' }[m.shotType] || 'png';
const message = {
  subject: `[ملاحظة #${m.id}] ${KIND[m.kind] || m.kind} · ${PRIORITY[m.priority] || m.priority} · ${String(m.page || '').slice(0, 80)}`,
  body: { contentType: 'HTML', content: html },
  toRecipients: to.map((address) => ({ emailAddress: { address } })),
  attachments: m.shot ? [{ '@odata.type': '#microsoft.graph.fileAttachment', name: `ملاحظة-${m.id}.${ext}`, contentType: m.shotType, contentBytes: m.shot }] : [],
};
return [{ json: { send: true, id: m.id, to: to.join('; '), mail: { message, saveToSentItems: true } } }];
