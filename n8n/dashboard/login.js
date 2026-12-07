// The sign-in page for the dashboard. The form posts back to the same address.
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const msg = $json.message || '';
const isError = msg && !msg.startsWith('تم');
// The sign-in page in English with ?lang=en (link at the bottom); after signing in, each person's own choice applies.
let EN = false;
try { EN = String(($('Login settings').first().json.query || {}).lang || '') === 'en'; } catch (e) { EN = false; }
const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>تسجيل الدخول · لوحة متابعة المشاريع التشريعية</title><style>
:root{--navy:#163F5F;--gold:#86784E;--line:#E4DFD3;--muted:#5A5A5A;--warn:#B4441B}
*{box-sizing:border-box}body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#F7F5F0;color:#171717;font:15px/1.6 "Graphik Arabic","Segoe UI",Tahoma,"Noto Sans Arabic",sans-serif;padding:16px}
.box{width:100%;max-width:380px;background:#fff;border:1px solid var(--line);border-top:4px solid var(--gold);border-radius:14px;padding:28px 24px}
h1{margin:0 0 4px;font-size:20px;color:var(--navy)}p.sub{margin:0 0 20px;color:var(--muted);font-size:13.5px}
label{display:block;font-size:13.5px;margin:14px 0 6px;color:#424242}input{width:100%;font:inherit;padding:10px 12px;border:1px solid #CFC9BA;border-radius:8px;min-height:44px}
input:focus{outline:2px solid #9BC7CA;border-color:var(--navy)}button{margin-top:20px;width:100%;min-height:46px;border:none;border-radius:8px;background:var(--navy);color:#fff;font:inherit;font-weight:600;cursor:pointer}
button:hover{background:#0F3049}.msg{margin:0 0 6px;padding:10px 12px;border-radius:8px;font-size:13.5px}.err{background:#F8E3DC;color:var(--warn)}.ok{background:#E6EFE9;color:#3C7855}
</style></head><body><form class="box" method="post" action="?${EN ? 'lang=en' : ''}" autocomplete="on">
<h1>لوحة متابعة المشاريع التشريعية</h1><p class="sub">سجّل الدخول لعرض اللوحة</p>
${msg ? `<p class="msg ${isError ? 'err' : 'ok'}" role="alert">${esc(msg)}</p>` : ''}
<label for="u">اسم المستخدم</label><input id="u" name="username" autocomplete="username" required autofocus>
<label for="p">كلمة المرور</label><input id="p" name="password" type="password" autocomplete="current-password" required>
<button type="submit">دخول</button>
<p style="margin:16px 0 0;text-align:center;font-size:13.5px"><a href="?lang=${EN ? 'ar' : 'en'}" lang="${EN ? 'ar' : 'en'}" style="color:var(--navy)">${EN ? 'عربي' : 'English'}</a></p></form></body></html>`;
return [{ json: { html: EN ? toEnglish(html) : html } }];
