// Shown instead of n8n's bare "Workflow execution failed" when a step of the dashboard fails: which step, the
// database's own message (for example the upgrade it still needs) and what to check.
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const j = $json || {};
const err = j.error && typeof j.error === 'object' ? j.error : { message: j.error };
const step = (() => { try { return $prevNode.name; } catch (e) { return ''; } })();
// The node's own message comes first; a "Failed query: …" description would only repeat the SQL.
const msg = [j.message || err.message, /^Failed query/.test(String(err.description || '')) ? '' : err.description].filter(Boolean).join(' · ') || 'خطأ غير معروف';
const needsUpgrade = /upgrade|ترقية|does not exist|tracker_chat|tracker_sla_target/i.test(msg);
const hints = [];
if (!needsUpgrade && /credential|ECONNREFUSED|Connection refused|password authentication|getaddrinfo/i.test(msg)) hints.push('اختر حساب Postgres الخاص بقاعدة بيانات المتتبع في هذه الخطوة (وفي «Read tracker data» و«Save review» و«Chat history»)، ثم احفظ وانشر.');
if (needsUpgrade) hints.push('شغّل سير عمل الترقية upgrade-2026-11-26-department-targets.workflow.json بنفس حساب Postgres، ثم أعد تحميل الصفحة.');
if (!hints.length) hints.push('افتح n8n ← سير عمل اللوحة ← Executions، وافتح آخر تشغيل فاشل لرؤية التفاصيل.');
const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>تعذّر عرض اللوحة</title>
<style>body{margin:0;background:#F7F5F1;font-family:"Graphik Arabic",Tahoma,Arial,sans-serif;color:#1F1F1F}main{max-width:720px;margin:48px auto;padding:0 16px}
.card{background:#fff;border:1px solid #E4DED0;border-top:4px solid #B4441B;border-radius:14px;padding:22px}h1{font-size:22px;margin:0 0 8px;color:#163F5F}
code{display:block;direction:ltr;text-align:left;background:#F7F5F1;border-radius:8px;padding:10px 12px;font-size:13px;white-space:pre-wrap;overflow-wrap:anywhere;margin:10px 0}
li{margin:6px 0;line-height:1.7}a{color:#163F5F}</style></head><body><main><div class="card"><h1>تعذّر عرض اللوحة</h1>
<p>توقفت الخطوة «${esc(step || 'غير معروفة')}» في سير عمل اللوحة. رسالة الخطأ:</p><code>${esc(msg)}</code>
<p><b>ما يمكن فعله:</b></p><ul>${hints.map((h) => `<li>${esc(h)}</li>`).join('')}</ul><p><a href="?">أعد المحاولة</a></p></div></main></body></html>`;
return [{ json: { html } }];
