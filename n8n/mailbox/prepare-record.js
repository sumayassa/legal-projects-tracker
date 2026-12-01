// Reads the model's JSON, checks that the whole email was read, works out the rounds from the chain, checks
// a completion notice and the classification, and builds the record for tracker_ingest_email.
const m = $('Loop over emails').first().json;
const req = $('Build model request').first().json;
const cfg = $('Config').first().json;
const ctx = $('Load lists').first().json.ctx;
const read = JSON.parse(JSON.stringify(req.readCheck));
let extraction = null, error = null, diag = '';
// «Ask DeepSeek» carries on when the model cannot be reached: the email is saved as failed and stays unread, so the
// next run tries it again, and the other emails of this run are still read.
const callError = $json.error ? (typeof $json.error === 'string' ? $json.error : [$json.error.message, $json.error.description].filter(Boolean).join(' — ')) : '';
const msg = $json.message ?? $json.choices?.[0]?.message ?? {};
const finish = $json.finish_reason ?? $json.choices?.[0]?.finish_reason ?? '';
const usage = $json.usage ?? {};
try {
  const content = msg.content ?? '';
  const reasoning = String(msg.reasoning_content ?? msg.reasoning ?? '');
  diag = ` [finish: ${finish || '?'}, output tokens: ${usage.completion_tokens ?? '?'}, input tokens: ${usage.prompt_tokens ?? '?'}, reasoning: ${reasoning.length} characters]`;
  // The last JSON object in the text that has an intent (the model may wrap it in text, fences or its reasoning).
  const pick = (t) => {
    t = String(t).replace(/<think>[\s\S]*?<\/think>/g, '');
    const end = t.lastIndexOf('}');
    for (let s = t.lastIndexOf('{', end), n = 0; s >= 0 && n < 400; s = t.lastIndexOf('{', s - 1), n++) {
      try { const o = JSON.parse(t.slice(s, end + 1)); if (o && typeof o === 'object' && o.intent) return o; } catch (e) { /* keep looking */ }
    }
    return null;
  };
  if (typeof content === 'object' && content !== null) extraction = content;
  else extraction = pick(content) ?? (String(content).trim() ? null : pick(reasoning));
  if (!extraction) throw new Error(String(content).trim() ? 'no JSON object in the answer' : 'empty answer');
  const fc = extraction.fieldConfidence, kept = {};
  if (fc && typeof fc === 'object') for (const [k, n] of Object.entries(fc)) if (typeof n === 'number' && n >= 0 && n <= 1) kept[k] = n;
  if (Object.keys(kept).length) extraction.fieldConfidence = kept; else delete extraction.fieldConfidence;
} catch (e) {
  if (callError) error = 'The model could not be reached (will try again next run): ' + String(callError).slice(0, 300);
  else error = 'Model answer is not valid JSON: ' + String(e.message ?? e).slice(0, 300)
    + (finish === 'length' ? ' (the model hit the maxTokens limit in «Ask DeepSeek»)' : '') + diag;
}

// Was the email read to its end? (Attachments have their own status and do not count here.)
if (finish === 'length') read.issues.push('انقطعت إجابة النموذج قبل اكتمالها (حد الطول)');
if (usage.prompt_tokens && usage.prompt_tokens < req.sentChars / 12) read.issues.push(`وصل إلى النموذج جزء من النص فقط (${usage.prompt_tokens} وحدة لنص من ${req.sentChars} حرفاً)؛ قد يكون الخادم اقتطعه`);
const chain = req.chain;
const roles = {};
if (extraction) {
  if (String(extraction.endCode ?? '').trim().toUpperCase() !== req.endCode) read.issues.push('لم يؤكد النموذج أنه قرأ الرسالة حتى نهايتها (رمز النهاية غير مطابق)');
  for (const x of Array.isArray(extraction.messages) ? extraction.messages : []) {
    const n = Number(x && x.n);
    if (!chain[n - 1] || roles[n]) continue;
    roles[n] = String(x.role || 'OTHER').toUpperCase();
    // A date the header did not give, read by the model from the message text.
    if (!chain[n - 1].date && /^\d{4}-\d{2}-\d{2}$/.test(String(x.date || ''))) { chain[n - 1].date = x.date; chain[n - 1].dateSource = 'model'; }
  }
  const missing = chain.filter((c) => !roles[c.n]).map((c) => c.n);
  if (missing.length) read.issues.push(`لم يصنّف النموذج كل رسائل السلسلة (لم تُصنَّف: ${missing.join('، ')} من ${chain.length})`);
}
read.emailComplete = read.issues.length === 0;

if (extraction) {
  extraction.project = extraction.project && typeof extraction.project === 'object' ? extraction.project : {};
  extraction.update = extraction.update && typeof extraction.update === 'object' ? extraction.update : {};
  const up = extraction.update;
  // Dates come from the messages' headers, not from the model's reading of the text.
  const rounds = roundsFromChain(chain, roles);
  up.modelReceivedAt = up.receivedAt ?? null; up.modelRepliedAt = up.repliedAt ?? null;
  if (rounds.length) {
    up.rounds = rounds;
    up.receivedAt = rounds[0].receivedAt;
    up.repliedAt = rounds[rounds.length - 1].repliedAt;
    up.datesFrom = 'chain';
  } else up.datesFrom = up.receivedAt || up.repliedAt ? 'model' : null;
  // «منجز»: Legal Operations or the DG office emailed the requesting entity or someone outside the legal affairs.
  extraction.completion = completionCheck(chain, roles, ctx.mailboxRoles, ctx.teamEmails);
  if (extraction.completion.verified && !up.statusCode) up.statusCode = 'FINISHED';
  // Classification evidence, and a check against strong wording signals.
  const strong = Number(cfg.strongSignal) || 5;
  extraction.signals = { type: req.signals.type.slice(0, 4), nature: req.signals.nature.slice(0, 3), refs: req.signals.refs };
  const checks = {};
  const t = req.signals.type[0], n = req.signals.nature[0];
  if (t && t.score >= strong && extraction.project.typeCode && t.value !== extraction.project.typeCode) checks.typeConflict = { signal: t.value, score: t.score, evidence: t.evidence };
  // The request kind (تشريعي = دراسة تشريع / غير تشريعي = طلب رأي أو تزويد بقوانين أو مستندات) applies to every type.
  if (n && n.score >= strong && extraction.project.nature && n.value !== extraction.project.nature) checks.natureConflict = { signal: n.value, score: n.score, evidence: n.evidence };
  if (Object.keys(checks).length) extraction.checks = checks;
  if (req.readCheck.undated.length) extraction.undatedMessages = req.readCheck.undated.filter((k) => !chain[k - 1].date);
}

const files = req.files.map(({ text, ...f }) => f);
const attachmentText = req.files.filter((f) => f.text).map((f) => `=== ${f.name} ===\n${f.text}`).join('\n\n');
const payload = {
  email: {
    messageId: m.id,
    from: m.from?.emailAddress?.address ?? '',
    subject: m.subject ?? '',
    receivedAt: m.receivedDateTime,
    bodyText: chainForModel(chain),
    webLink: m.webLink ?? null,
    attachments: files,
    attachmentText,
    chain: chain.map(({ text, ...c }) => ({ ...c, role: roles[c.n] ?? null })),
    readCheck: read,
    recipients: [...(m.toRecipients ?? []).map((r) => ({ kind: 'to', r })), ...(m.ccRecipients ?? []).map((r) => ({ kind: 'cc', r }))]
      .map(({ kind, r }) => ({ kind, address: String(r.emailAddress?.address ?? ''), name: String(r.emailAddress?.name ?? '') }))
      .filter((r) => r.address.includes('@')),
  },
  model: cfg.llmModel,
  fullRead: !!m._fullRead,
  holdIncompleteReads: String(cfg.holdIncompleteReads ?? 'true') !== 'false',
  readAgainTries: Math.max(1, Math.floor(Number(cfg.readAgainTries ?? 3)) || 1),
};
if (extraction) payload.extraction = extraction; else payload.error = error;
return { json: { messageId: m.id, payload: JSON.stringify(payload), threshold: Number(cfg.autoApplyConfidence) || 0.85, retryLater: !!callError } };
