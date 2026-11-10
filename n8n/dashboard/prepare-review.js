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
  reviewer: String(req.username || ''),
} }];
