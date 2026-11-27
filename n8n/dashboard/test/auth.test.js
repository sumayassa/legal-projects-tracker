// Sign-ins of the n8n dashboard: one per person, cookies and page tokens tied to that person. Run: node n8n/dashboard/test/auth.test.js
const fs = require('fs'), assert = require('assert');
const code = fs.readFileSync('n8n/dashboard/auth.js', 'utf8');
const run = (json) => new Function('$json', code)(json)[0].json;
const cfg = { username: 'tracker', password: 'main-pass', users: '# comment\nsara@ecouncil.ae: s-pass\nmariam:m-pass\nbad:CHANGE-ME', sessionSecret: 'secret123', sessionHours: 12 };
const login = (u, p) => run({ ...cfg, body: { username: u, password: p }, headers: {} });
const a = login('Sara@ecouncil.ae', 's-pass'); assert.ok(a.ok); assert.strictEqual(a.user, 'sara@ecouncil.ae');
const b = login('mariam', 'm-pass'); assert.ok(b.ok);
assert.ok(!login('mariam', 's-pass').ok); assert.ok(!login('bad', 'CHANGE-ME').ok); assert.ok(login('tracker', 'main-pass').ok);
const cookie = (r) => r.setCookie.split(';')[0];
const visit = (r, body = {}) => run({ ...cfg, headers: { cookie: cookie(r) }, body, query: {} });
const va = visit(a); assert.ok(va.ok); assert.strictEqual(va.user, 'sara@ecouncil.ae');
assert.notStrictEqual(va.csrf, visit(b).csrf, 'csrf per person');
// Sara's page token does not work for Mariam's session.
assert.strictEqual(visit(b, { csrf: va.csrf, ask: 'x' }).question, '');
assert.strictEqual(visit(a, { csrf: va.csrf, ask: 'x' }).question, 'x');
assert.strictEqual(visit(b, { csrf: va.csrf, ask: 'x' }).askRejected, true, 'a question with the wrong csrf is reported, not dropped silently');
assert.strictEqual(visit(a, { csrf: va.csrf, ask: 'x' }).askRejected, false);
// Tampered name in the cookie is refused; a removed sign-in stops working.
const forged = cookie(a).replace(/\.([0-9a-f]+)\./, '.' + Buffer.from('mariam').toString('hex') + '.');
assert.ok(!run({ ...cfg, headers: { cookie: forged }, body: {}, query: {} }).ok);
assert.ok(!run({ ...cfg, users: 'mariam:m-pass', headers: { cookie: cookie(a) }, body: {}, query: {} }).ok);
console.log('auth ok');
