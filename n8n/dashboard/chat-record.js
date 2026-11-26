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
      why = /timeout|timed out|ETIMEDOUT|ECONNABORTED|aborted/i.test(t) ? 'لم يرد خادم النموذج في الوقت المتاح (الخادم بطيء أو مشغول).'
        : /ECONNREFUSED|ENOTFOUND|EAI_AGAIN|refused the connection|offline|DNS server|EHOSTUNREACH|getaddrinfo|socket hang up|ECONNRESET/i.test(t) ? 'تعذّر الوصول إلى خادم النموذج: تحقّق من عنوان الخادم في اعتماد LLM.'
        : /\b(401|403)\b|auth|api key|unauthor|forbidden/i.test(t) ? 'رفض خادم النموذج بيانات الاعتماد: تحقّق من اعتماد LLM في عقدة Ask DeepSeek.'
        : /\b404\b|not found|does not exist|model/i.test(t) ? 'اسم النموذج llmModel في Login settings أو عنوان الخادم في اعتماد LLM غير صحيح.'
        : '';
      why = (why ? why + ' ' : '') + 'التفاصيل: ' + t;
    }
    const msg = j.message ?? j.choices?.[0]?.message ?? {};
    answer = String(typeof msg.content === 'string' ? msg.content : '').replace(/<think>[\s\S]*?<\/think>/g, '').replace(/\*\*/g, '').trim();
  } catch (e) { answer = ''; }
  // The title line the assistant adds to the first answer of a conversation.
  let title = '';
  const m = answer.match(/(?:^|\n)\s*[«"]?\s*العنوان\s*[:：]\s*([^\n]{2,120})\s*$/);
  if (m) { title = m[1].replace(/[«»"*]/g, '').trim(); answer = answer.slice(0, m.index).trim(); }
  if (!answer) {
    failed = true; title = '';
    answer = why ? 'تعذّر الحصول على إجابة. ' + why
      : 'تعذّر الحصول على إجابة في الوقت المتاح. جرّب سؤالاً أقصر أو أكثر تحديداً (مثل رقم المرجع)، أو حاول مرة أخرى بعد قليل.';
  }
  rec = { owner, action: 'ask', conv: prep.conv, question: prep.question, answer, failed, title: title.split(/\s+/).slice(0, 8).join(' ') };
} else if (auth.chatAction) {
  rec = { owner, action: auth.chatAction, conv: String(b.conv || ''), title: String(b.title || '').slice(0, 80) };
}
return [{ json: { payload: JSON.stringify(rec) } }];
