// Turns this request into one call to tracker_chat (saved conversations, «المحادثات»): the question just asked with
// the assistant's answer and the title it gave a new conversation, a rename or delete from the chat page, or which
// conversation to open (?conv=). The owner is the person signed in: each person sees only their own conversations.
const prep = $('Prepare chat').first().json;
const auth = $('Check login').first().json;
const req = $('Login settings').first().json;
const b = typeof req.body === 'object' && req.body ? req.body : {};
const q = req.query || {};
const owner = String(auth.user || '').trim().toLowerCase();
let rec = { owner, action: 'view', open: String(q.conv || '') };
if (prep.asked) {
  let answer = '', failed = false, why = '';
  try {
    const j = $('Ask DeepSeek').first().json || {};
    // With «continue on error» the OpenAI node hands over { error: … } instead of the model's reply: name the cause.
    const err = j.error;
    if (err) {
      const t = (typeof err === 'string' ? err : [err.message, err.description, err.code, err.httpCode].filter(Boolean).join(' ')).slice(0, 300);
      why = /timeout|timed out|ETIMEDOUT|ECONNABORTED|aborted|unavailable|overloaded|try again later|\b(429|502|503|504)\b/i.test(t) ? 'خادم النموذج مشغول أو بطيء الآن، اضغط «إعادة المحاولة» بعد قليل.'
        : /ECONNREFUSED|ENOTFOUND|EAI_AGAIN|refused the connection|offline|DNS server|EHOSTUNREACH|getaddrinfo|socket hang up|ECONNRESET/i.test(t) ? 'تعذّر الوصول إلى خادم النموذج: تحقّق من عنوان الخادم في اعتماد LLM.'
        : /\b(401|403)\b|auth|api key|unauthor|forbidden/i.test(t) ? 'رفض خادم النموذج بيانات الاعتماد: تحقّق من اعتماد LLM في عقدة Ask DeepSeek.'
        : /\b404\b|not found|does not exist|model/i.test(t) ? 'اسم النموذج llmModel في Login settings أو عنوان الخادم في اعتماد LLM غير صحيح.'
        : '';
      why = (why ? why + ' ' : '') + 'التفاصيل: ' + t;
    }
    const msg = j.message ?? j.choices?.[0]?.message ?? {};
    answer = String(typeof msg.content === 'string' ? msg.content : '').replace(/<think>[\s\S]*?<\/think>/g, '').replace(/\*\*/g, '').trim();
  } catch (e) { answer = ''; }
  // The last lines the assistant adds: «اقتراحات: …» (follow-up questions) and, in a new conversation, «العنوان: …».
  let title = '', suggestions = [];
  const lines = answer.split('\n');
  for (let i = lines.length - 1; i >= 0 && i >= lines.length - 4; i--) {
    const line = lines[i].replace(/[«»"*]/g, '').trim();
    if (!line) { lines.splice(i, 1); continue; }
    const t = line.match(/^العنوان\s*[:：]\s*(.{2,120})$/);
    const g = line.match(/^(?:اقتراحات|أسئلة مقترحة|أسئلة متابعة)\s*[:：]\s*(.+)$/);
    if (t && !title) { title = t[1].trim(); lines.splice(i, 1); }
    else if (g && !suggestions.length) { suggestions = g[1].split(/\s*[|؛;]\s*/).map((x) => x.replace(/^[-–•\d.)\s]+/, '').trim()).filter((x) => x.length >= 3 && x.length <= 120).slice(0, 3); lines.splice(i, 1); }
    else break;
  }
  answer = lines.join('\n').trim();
  if (!answer) {
    failed = true; title = ''; suggestions = [];
    answer = why ? 'تعذّر الحصول على إجابة. ' + why
      : 'تعذّر الحصول على إجابة في الوقت المتاح. جرّب سؤالاً أقصر أو أكثر تحديداً (مثل رقم المرجع)، أو حاول مرة أخرى بعد قليل.';
  }
  rec = { owner, action: 'ask', conv: prep.conv, retry: prep.retry || '', question: prep.question, answer, failed, title: title.split(/\s+/).slice(0, 8).join(' '), suggestions: failed ? [] : suggestions };
} else if (auth.chatAction) {
  rec = { owner, action: auth.chatAction, conv: String(b.conv || ''), title: String(b.title || '').slice(0, 80), message: String(b.message || ''), rating: String(b.rating || '0'), open: String(b.conv || '') };
}
return [{ json: { payload: JSON.stringify(rec) } }];
