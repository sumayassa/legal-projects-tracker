// Turns the submitted review form into the extraction the database function applies.
const req = $('Login settings').first().json;
const b = typeof req.body === 'object' && req.body ? req.body : {};
const v = (k) => { const s = String(b[k] ?? '').trim().replace(/\s+/g, ' '); return s || null; };
const extraction = {
  intent: v('intent'),
  matchRef: v('intent') === 'update_project' ? v('matchRef') : null,
  project: { title: v('title'), typeCode: v('typeCode'), entityName: v('entityName'), channelName: null, nature: v('nature'), departmentCode: v('departmentCode') },
  update: { statusCode: v('statusCode'), receivedAt: v('receivedAt'), repliedAt: v('repliedAt'), action: v('action') },
  // Kept with the dismissed email (finalExtraction) for the agent quality report.
  rejectReason: b.decision === 'dismiss' ? v('rejectReason') : null,
};
// «عربي / English» in the side menu: the person's language, kept for their sign-in.
if (b.lang_action === 'ar' || b.lang_action === 'en') {
  return [{ json: { id: 0, decision: 'lang', error: '', extraction: JSON.stringify({ lang: b.lang_action }), confidential: false, reviewer: String($('Check login').first().json.user || req.username || '') } }];
}
// «إرسال ملاحظة» (any page) and «ملاحظات الاختبار» (status and reply). The page's script shrinks a chosen or pasted
// screenshot and sends it as a data URL in `shot`; where scripts are blocked the file itself arrives as the webhook's binary.
if (b.feedback_action === 'new' || b.feedback_action === 'update') {
  let shot = '', shotType = '';
  const m = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=\s]+)$/.exec(String(b.shot || ''));
  if (m) { shotType = m[1]; shot = m[2]; }
  else if (b.feedback_action === 'new') {
    try {
      const f = ($('Open dashboard').first().binary || {}).shot_file;
      if (f && /^image\/(png|jpeg|webp)$/.test(f.mimeType || '') && /^[A-Za-z0-9+/=]{100,}$/.test(String(f.data || '').slice(0, 200))) { shotType = f.mimeType; shot = f.data; }
    } catch (e) { /* no file sent */ }
  }
  const data = b.feedback_action === 'new'
    ? { action: 'new', kind: v('kind'), priority: v('priority'), page: v('page'), url: v('url'), projectRef: v('projectRef'), checkNo: v('checkNo'),
        comment: String(b.comment ?? '').trim(), shot, shotType }
    : b.itsd === '1' ? { action: 'itsd', id: v('feedback_id') }
    : { action: 'update', id: v('feedback_id'), status: v('status'), ...(b.reply !== undefined ? { reply: String(b.reply).trim() } : {}) };
  return [{ json: { id: Number(b.feedback_id) || 0, decision: 'feedback', error: '', extraction: JSON.stringify(data), confidential: false, reviewer: String($('Check login').first().json.user || req.username || '') } }];
}
// Team changes from the «فريق العمل» page and the project page's team editor use the same path.
// «صناديق البريد المشتركة» on the same page.
if (b.team_action === 'mailbox') {
  const onOff = String(b.switch ?? '');
  const data = onOff ? { id: v('mailbox_id'), active: onOff === 'on' }
    : { id: v('mailbox_id'), address: v('address'), role: v('role'), unit: v('unit'), active: true,
        names: String(b.names ?? '').split(/[،,\n]/).map((x) => x.trim()).filter(Boolean).slice(0, 10) };
  return [{ json: { id: 0, decision: 'mailbox', error: '', extraction: JSON.stringify(data), confidential: false, reviewer: String($('Check login').first().json.user || req.username || '') } }];
}
if (b.team_action === 'member' || b.team_action === 'team') {
  const list = (k) => [].concat(b[k] ?? []).map((x) => String(x).trim()).filter(Boolean);
  const data = b.team_action === 'member'
    ? { id: v('member_id'), name: v('name'), email: v('email'), unit: v('unit'), lead: b.dept_lead === '1', active: b.active !== '0',
        aliases: String(b.aliases ?? '').split(/[،,\n]/).map((x) => x.trim()).filter(Boolean).slice(0, 10) }
    : { members: list('members').filter((x) => /^\d+$/.test(x)).map(Number), lead: /^\d+$/.test(String(b.lead ?? '')) ? Number(b.lead) : null };
  return [{ json: { id: Number(b.project_id) || 0, decision: b.team_action, error: '', extraction: JSON.stringify(data), confidential: false, reviewer: String($('Check login').first().json.user || req.username || '') } }];
}
// Project page: status changed by hand. Review and project pages: the choice on a long PDF read in part.
if (b.status_action === 'status') {
  return [{ json: { id: Number(b.project_id) || 0, decision: 'status', error: '', extraction: JSON.stringify({ status: v('status'), note: v('note') }), confidential: false, reviewer: String($('Check login').first().json.user || req.username || '') } }];
}
// Project page: details corrected by hand («تعديل البيانات»). Every field of the form is sent; the database changes the ones that differ.
if (b.details_action === 'details') {
  const data = { title: v('title'), typeCode: v('typeCode'), nature: v('nature'), entityName: v('entityName'), sectorId: v('sectorId'),
    departmentCode: v('departmentCode'), firstReceivedAt: v('firstReceivedAt'), note: v('note') };
  return [{ json: { id: Number(b.project_id) || 0, decision: 'details', error: '', extraction: JSON.stringify(data), confidential: false, reviewer: String($('Check login').first().json.user || req.username || '') } }];
}
if (['read', 'dismiss', 'reopen'].includes(b.pdf_action)) {
  return [{ json: { id: Number(b.email_id) || 0, decision: 'pdf', error: '', extraction: JSON.stringify({ action: b.pdf_action }), confidential: false, reviewer: String($('Check login').first().json.user || req.username || '') } }];
}
// A dismissal needs a reason; 'restore' undoes a dismissal made in the last 15 minutes.
let decision = ['apply', 'dismiss', 'unhide', 'restore'].includes(b.decision) ? b.decision : 'none';
let error = decision === 'none' ? 'لم يُحدَّد الإجراء' : '';
if (decision === 'dismiss' && !extraction.rejectReason) { decision = 'none'; error = 'اختر سبب الرفض ثم اضغط «رفض»'; }
return [{ json: {
  id: Number(b.review),
  decision,
  error,
  extraction: JSON.stringify(extraction),
  confidential: b.confidential === '1',
  reviewer: String($('Check login').first().json.user || req.username || ''),
} }];
