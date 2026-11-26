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
  let answer = '', failed = false;
  try {
    const j = $('Ask DeepSeek').first().json || {};
    const msg = j.message ?? j.choices?.[0]?.message ?? {};
    answer = String(typeof msg.content === 'string' ? msg.content : '').replace(/<think>[\s\S]*?<\/think>/g, '').replace(/\*\*/g, '').trim();
  } catch (e) { answer = ''; }
  // The title line the assistant adds to the first answer of a conversation.
  let title = '';
  const m = answer.match(/(?:^|\n)\s*[«"]?\s*العنوان\s*[:：]\s*([^\n]{2,120})\s*$/);
  if (m) { title = m[1].replace(/[«»"*]/g, '').trim(); answer = answer.slice(0, m.index).trim(); }
  if (!answer) { failed = true; answer = 'تعذّر الحصول على إجابة في الوقت المتاح. جرّب سؤالاً أقصر أو أكثر تحديداً (مثل رقم المرجع)، أو حاول مرة أخرى بعد قليل.'; title = ''; }
  rec = { owner, action: 'ask', conv: prep.conv, question: prep.question, answer, failed, title: title.split(/\s+/).slice(0, 8).join(' ') };
} else if (auth.chatAction) {
  rec = { owner, action: auth.chatAction, conv: String(b.conv || ''), title: String(b.title || '').slice(0, 80) };
}
return [{ json: { payload: JSON.stringify(rec) } }];
