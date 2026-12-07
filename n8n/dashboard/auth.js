// Checks the sign-in for the dashboard. Settings come from «Login settings»; the request fields
// (headers, query, body) are passed through by that node.
// Each person has their own sign-in («Login settings»: username/password, plus one "name:password" per line in
// `users`), so each sees only their own saved chat conversations and their name is logged on their changes.
// A signed-in browser holds a cookie "tracker_s" = "<expiry>.<name, hex>.<HMAC-SHA256(secret, name.expiry)>".
// No n8n built-in modules are needed, so this works without NODE_FUNCTION_ALLOW_BUILTIN.
const cfg = $json;
const COOKIE = 'tracker_s';

function sha256(bytes) {
  const K = [0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2];
  const H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
  const len = bytes.length, bitLen = len * 8;
  const total = ((len + 9 + 63) >> 6) << 6;
  const m = new Uint8Array(total); m.set(bytes); m[len] = 0x80;
  const dv = new DataView(m.buffer);
  dv.setUint32(total - 8, Math.floor(bitLen / 0x100000000)); dv.setUint32(total - 4, bitLen >>> 0);
  const w = new Uint32Array(64);
  const rotr = (x, n) => (x >>> n) | (x << (32 - n));
  for (let off = 0; off < total; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const t1 = (h + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) >>> 0;
      const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0; H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0; H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
  }
  const out = new Uint8Array(32);
  H.forEach((v, i) => new DataView(out.buffer).setUint32(i * 4, v));
  return out;
}
const utf8 = (s) => new TextEncoder().encode(String(s));
function hmacHex(key, msg) {
  let k = utf8(key);
  if (k.length > 64) k = sha256(k);
  const pad = (x) => { const p = new Uint8Array(64); for (let i = 0; i < 64; i++) p[i] = (k[i] || 0) ^ x; return p; };
  const join = (a, b) => { const r = new Uint8Array(a.length + b.length); r.set(a); r.set(b, a.length); return r; };
  const inner = sha256(join(pad(0x36), utf8(msg)));
  return [...sha256(join(pad(0x5c), inner))].map((b) => b.toString(16).padStart(2, '0')).join('');
}
const same = (a, b) => { a = String(a); b = String(b); let d = a.length ^ b.length; for (let i = 0; i < Math.max(a.length, b.length); i++) d |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0); return d === 0; };

const headers = cfg.headers || {};
// n8n serves webhook pages in a sandbox, so the page's own forms count as cross-site: the cookie must be
// SameSite=None (which requires Secure, i.e. https; browsers also accept it on http://localhost).
// Review forms carry a token derived from the secret, so other sites cannot submit them.
const cookieAttrs = 'Path=/; HttpOnly; SameSite=None; Secure';
const clear = `${COOKIE}=; Max-Age=0; ${cookieAttrs}`;
const cookies = Object.fromEntries(String(headers.cookie || '').split(';').map((c) => c.trim().split('=')).filter((p) => p[0]).map(([k, ...v]) => [k, v.join('=')]));
// The sign-ins: the main one, then the `users` lines ("name:password"; the name may be an email address).
const accounts = [[String(cfg.username || '').trim(), String(cfg.password || '')]]
  .concat(String(cfg.users || '').split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#') && l.includes(':'))
    .map((l) => [l.slice(0, l.indexOf(':')).trim(), l.slice(l.indexOf(':') + 1).trim()]))
  .filter(([n, pw]) => n && pw && !pw.startsWith('CHANGE'));
const hexOf = (t) => [...utf8(t)].map((b) => b.toString(16).padStart(2, '0')).join('');
const fromHex = (h) => { try { return new TextDecoder().decode(new Uint8Array((String(h).match(/../g) || []).map((x) => parseInt(x, 16)))); } catch (e) { return ''; } };
const hours = Number(cfg.sessionHours) || 12;
const issue = (user) => {
  const exp = Math.floor(Date.now() / 1000) + hours * 3600;
  return `${COOKIE}=${exp}.${hexOf(user)}.${hmacHex(cfg.sessionSecret, user + '.' + exp)}; Max-Age=${hours * 3600}; ${cookieAttrs}`;
};
const csrfOf = (user) => hmacHex(cfg.sessionSecret || '', 'csrf.' + user);
const body = typeof cfg.body === 'object' && cfg.body ? cfg.body : {};
const query = cfg.query || {};

if (!accounts.length || !cfg.sessionSecret) {
  return [{ json: { ok: false, setCookie: clear, message: 'لم تُضبط كلمة المرور بعد: عدّل عقدة «Login settings» في n8n.' } }];
}
if (body.username !== undefined || body.password !== undefined) {
  const name = String(body.username || '').trim();
  const acc = accounts.find(([n]) => same(n.toLowerCase(), name.toLowerCase()));
  if (acc && same(String(body.password || ''), acc[1])) {
    return [{ json: { ok: true, setCookie: issue(acc[0]), csrf: csrfOf(acc[0]), user: acc[0], reviewAllowed: false } }];
  }
  return [{ json: { ok: false, setCookie: clear, message: 'اسم المستخدم أو كلمة المرور غير صحيحة.' } }];
}

if (query.logout !== undefined) return [{ json: { ok: false, setCookie: clear, message: 'تم تسجيل الخروج.' } }];

const tok = cookies[COOKIE] || '';
const [exp, enc, sig] = tok.split('.');
const user = fromHex(enc || '');
// A removed sign-in stops working at once, even with a valid cookie.
if (exp && sig && user && accounts.some(([n]) => n === user) && Number(exp) > Date.now() / 1000 && same(sig, hmacHex(cfg.sessionSecret, user + '.' + exp))) {
  const csrf = csrfOf(user);
  const csrfOk = same(String(body.csrf || ''), csrf);
  // A chat question is read-only but calls the model, so it also needs the page's csrf value.
  const question = typeof body.ask === 'string' && csrfOk ? body.ask.trim().slice(0, 500) : '';
  // Renaming, deleting or rating (👍/👎) a saved conversation also needs it.
  // A question sent from a page whose csrf value no longer matches is not dropped silently: the page says so.
  const askRejected = typeof body.ask === 'string' && body.ask.trim() !== '' && !csrfOk;
  const chatAction = csrfOk && ['rename', 'delete', 'rate'].includes(String(body.chat_action || '')) ? String(body.chat_action) : '';
  return [{ json: { ok: true, setCookie: issue(user), csrf, user, reviewAllowed: (body.review !== undefined || body.team_action !== undefined || body.status_action !== undefined || body.pdf_action !== undefined || body.details_action !== undefined || body.feedback_action !== undefined || body.lang_action !== undefined) && csrfOk, question, askRejected, chatAction } }];
}
return [{ json: { ok: false, setCookie: clear, message: tok ? 'انتهت الجلسة، يرجى تسجيل الدخول مجدداً.' : '' } }];
