// The emails of this run: unread emails in the folder, plus emails whose long PDF someone asked to read in full
// from the dashboard («اقرأ الملف كاملاً»). One item per email; a full-read request wins over the same unread email.
const unread = ($('Read unread emails').first().json.value ?? []).map((m) => ({ ...m, _fullRead: false }));
const asked = $('Full-read requests').all().map((i) => i.json).filter((r) => r && r.messageId);
const fetched = $('Fetch requested emails').all().map((i) => i.json).filter((m) => m && m.id && !m.error);
const requested = fetched.map((m) => ({ ...m, _fullRead: true, _emailId: (asked.find((r) => r.messageId === m.id) || {}).id ?? null }));
const ids = new Set(requested.map((m) => m.id));
return [...requested, ...unread.filter((m) => !ids.has(m.id))].map((json) => ({ json }));
