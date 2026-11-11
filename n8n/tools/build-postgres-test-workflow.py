"""Generates n8n/mailbox-test-postgres.workflow.json: the test-mode variant that writes to PostgreSQL
through the n8n Postgres node instead of calling the backend API.
The prompt and JSON schema are taken from backend/src/agent/extraction.ts so both variants stay identical.
Run from the repo root: python3 n8n/tools/build-postgres-test-workflow.py  (needs backend/node_modules)."""
import json, pathlib, subprocess, uuid

ROOT = pathlib.Path(__file__).resolve().parents[2]
NS = uuid.UUID('6f1c1d2e-0000-4000-8000-000000000002')
def nid(name): return str(uuid.uuid5(NS, name))
CFG = "$('Config').first().json"

# Prompt template with placeholders, and the schema, straight from the backend code.
ts = r"""
const x = require('./src/agent/extraction');
const ph = (k) => '__' + k + '__';
console.log(JSON.stringify({
  template: x.systemPrompt({ types: ph('TYPES'), statuses: ph('STATUSES'), entities: ph('ENTITIES'), channels: ph('CHANNELS'), departments: ph('DEPARTMENTS'), projects: ph('PROJECTS') }),
  schema: x.EXTRACTION_SCHEMA, version: x.PROMPT_VERSION,
}));
"""
src = json.loads(subprocess.check_output(["npx", "ts-node", "--transpile-only", "-e", ts], cwd=ROOT / "backend"))

def code(name, pos, js, mode="runOnceForEachItem"):
    return {"parameters": {"mode": mode, "jsCode": js}, "id": nid(name), "name": name, "type": "n8n-nodes-base.code", "typeVersion": 2, "position": pos}

def pg(name, pos, query, replacement=None):
    p = {"operation": "executeQuery", "query": query, "options": {}}
    if replacement: p["options"]["queryReplacement"] = replacement
    return {"parameters": p, "id": nid(name), "name": name, "type": "n8n-nodes-base.postgres", "typeVersion": 2.5, "position": pos}

def http(name, pos, method, url, extra):
    # One request per second and retries, so Microsoft Graph does not refuse bursts ("too many requests").
    p = {"method": method, "url": url, "options": {"timeout": 120000, "batching": {"batch": {"batchSize": 1, "batchInterval": 1000}}}}
    p.update(extra)
    return {"parameters": p, "id": nid(name), "name": name, "type": "n8n-nodes-base.httpRequest", "typeVersion": 4.2, "position": pos,
            "retryOnFail": True, "maxTries": 4, "waitBetweenTries": 5000}

GRAPH_AUTH = {"authentication": "predefinedCredentialType", "nodeCredentialType": "microsoftOutlookOAuth2Api"}
config_values = [
    ("graphUrl", "https://graph.microsoft.com/v1.0"),
    ("mailbox", "me"),
    ("folder", "inbox"),
    ("batchSize", "10"),
    ("llmModel", "deepseek-ai/DeepSeek-V4.1-Flash"),
    ("autoApplyConfidence", "0.85"),
]

build_js = """// One request per email. Prompt and schema are copied from the tracker backend (prompt %s).
const TEMPLATE = %s;
const SCHEMA = %s;
const ctx = $('Load lists').first().json.ctx;
const cfg = $('Config').first().json;
let system = TEMPLATE;
for (const [key, field] of [['TYPES','types'],['STATUSES','statuses'],['ENTITIES','entities'],['CHANNELS','channels'],['DEPARTMENTS','departments'],['PROJECTS','projects']]) {
  system = system.split(JSON.stringify('__' + key + '__')).join(JSON.stringify(ctx[field] ?? []));
}
const m = $('One item per email').item.json;
const files = ($('Read attachment list').item.json.value ?? []).filter((a) => !a.isInline).map((a) => a.name);
// Emails attached to this one (Outlook item attachments) are read as part of it.
const strip = (s) => String(s ?? '').replace(/<style[\\s\\S]*?<\\/style>/gi, '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ')
  .replace(/[ \\t]+/g, ' ').replace(/\\n\\s*\\n+/g, '\\n' + '\\n').trim();
const attached = ($json.value ?? []).map((a) => a.item)
  .filter((it) => it && typeof it === 'object' && !/event|contact|task/i.test(String(it['@odata.type'] ?? '')))
  .map((it, i) => [`--- Attached email ${i + 1} ---`, `From: ${it.from?.emailAddress?.name ?? ''} <${it.from?.emailAddress?.address ?? ''}>`,
    `Date: ${it.sentDateTime ?? it.receivedDateTime ?? ''}`, `Subject: ${it.subject ?? ''}`, '', strip(it.body?.content).slice(0, 6000)].join('\\n'));
const attachedText = attached.join('\\n' + '\\n').slice(0, 9000);
const user = [
  `From: ${m.from?.emailAddress?.name ?? ''} <${m.from?.emailAddress?.address ?? ''}>`,
  `Date: ${m.receivedDateTime}`,
  `Subject: ${m.subject ?? ''}`,
  `Attachments: ${files.length ? files.join(', ') : 'none'}`,
  '',
  String(m.body?.content ?? '').slice(0, attachedText ? 9000 : 12000),
  ...(attachedText ? ['', attachedText] : []),
].join('\\n');
// SGLang gets plain JSON mode from the OpenAI node, so the schema is spelled out in the prompt.
return { json: {
  system: system + '\\n\\nAnswer with one JSON object only, matching this JSON schema:\\n' + JSON.stringify(SCHEMA),
  user,
  attachedText,
} };""" % (src["version"], json.dumps(src["template"], ensure_ascii=False), json.dumps(src["schema"]))

prepare_js = r"""// Reads the model's JSON and builds the record for the database function.
const m = $('One item per email').item.json;
const cfg = $('Config').first().json;
let extraction = null, error = null, diag = '';
try {
  // Full model response (Simplify Output off), so the reasoning and token counts are visible when something goes wrong.
  const msg = $json.message ?? $json.choices?.[0]?.message ?? {};
  const content = msg.content ?? '';
  const finish = $json.finish_reason ?? $json.choices?.[0]?.finish_reason ?? '';
  const reasoning = String(msg.reasoning_content ?? msg.reasoning ?? '');
  const usage = $json.usage ?? {};
  diag = ` [finish: ${finish || '?'}, output tokens: ${usage.completion_tokens ?? '?'}, input tokens: ${usage.prompt_tokens ?? '?'}, reasoning: ${reasoning.length} characters]`;
  // The last JSON object in the text that has an intent (the model may wrap it in text, fences or its reasoning).
  const pick = (t) => {
    t = String(t).replace(/<think>[\s\S]*?<\/think>/g, '');
    const end = t.lastIndexOf('}');
    for (let s = t.lastIndexOf('{', end), n = 0; s >= 0 && n < 200; s = t.lastIndexOf('{', s - 1), n++) {
      try { const o = JSON.parse(t.slice(s, end + 1)); if (o && typeof o === 'object' && o.intent) return o; } catch (e) { /* keep looking */ }
    }
    return null;
  };
  if (typeof content === 'object' && content !== null) extraction = content;
  // An empty answer whose reasoning already ends with the JSON (the model ran out of room) is still used.
  else extraction = pick(content) ?? (String(content).trim() ? null : pick(reasoning));
  if (!extraction) throw new Error(String(content).trim() ? 'no JSON object in the answer' : 'empty answer');
  // Per-field certainty: keep numbers from 0 to 1 only, so empty fields have no key (the dashboard shows a dash).
  if (extraction && typeof extraction === 'object') {
    const fc = extraction.fieldConfidence, kept = {};
    if (fc && typeof fc === 'object') for (const [k, n] of Object.entries(fc)) if (typeof n === 'number' && n >= 0 && n <= 1) kept[k] = n;
    if (Object.keys(kept).length) extraction.fieldConfidence = kept; else delete extraction.fieldConfidence;
  }
} catch (e) {
  const finish = $json.finish_reason ?? $json.choices?.[0]?.finish_reason ?? '';
  error = 'Model answer is not valid JSON: ' + String(e.message ?? e).slice(0, 300)
    + (finish === 'length' ? ' (the model hit the maxTokens limit in «Ask DeepSeek»)' : '') + diag;
}
// Attachments stay in Outlook: keep the list (not inline signature images) and the link that opens the email.
const files = ($('Read attachment list').item.json.value ?? []).filter((a) => !a.isInline)
  .map((a) => ({ name: String(a.name ?? ''), contentType: String(a.contentType ?? ''), size: Number(a.size) || 0 }));
const payload = {
  email: {
    messageId: m.id,
    from: m.from?.emailAddress?.address ?? '',
    subject: m.subject ?? '',
    receivedAt: m.receivedDateTime,
    bodyText: (String(m.body?.content ?? '') + ($('Build model request').item.json.attachedText ? '\n\n' + $('Build model request').item.json.attachedText : '')).slice(0, 20000),
    webLink: m.webLink ?? null,
    attachments: files,
    // Who else is on the email: team members among them are put on the project.
    recipients: [...(m.toRecipients ?? []).map((r) => ({ kind: 'to', r })), ...(m.ccRecipients ?? []).map((r) => ({ kind: 'cc', r }))]
      .map(({ kind, r }) => ({ kind, address: String(r.emailAddress?.address ?? ''), name: String(r.emailAddress?.name ?? '') }))
      .filter((r) => r.address.includes('@')),
  },
  model: cfg.llmModel,
};
if (extraction) payload.extraction = extraction; else payload.error = error;
return { json: { messageId: m.id, payload: JSON.stringify(payload), threshold: Number(cfg.autoApplyConfidence) || 0.85 } };"""

nodes = [
    {"parameters": {"rule": {"interval": [{"field": "minutes", "minutesInterval": 10}]}},
     "id": nid("Every 10 minutes"), "name": "Every 10 minutes", "type": "n8n-nodes-base.scheduleTrigger", "typeVersion": 1.2, "position": [0, 300]},
    {"parameters": {"mode": "manual", "assignments": {"assignments": [
        {"id": nid("cfg-" + k), "name": k, "value": v, "type": "string"} for k, v in config_values]}, "options": {}},
     "id": nid("Config"), "name": "Config", "type": "n8n-nodes-base.set", "typeVersion": 3.4, "position": [220, 300]},
    pg("Load lists", [440, 300], "SELECT tracker_agent_context() AS ctx;"),
    http("Read unread emails", [660, 300], "GET",
         "={{ " + CFG + ".graphUrl }}/{{ " + CFG + ".mailbox }}/mailFolders/{{ " + CFG + ".folder }}/messages",
         {**GRAPH_AUTH, "sendQuery": True, "queryParameters": {"parameters": [
             {"name": "$filter", "value": "isRead eq false"},
             {"name": "$top", "value": "={{ " + CFG + ".batchSize }}"},
             {"name": "$orderby", "value": "receivedDateTime asc"},
             {"name": "$select", "value": "id,subject,from,toRecipients,ccRecipients,receivedDateTime,body,hasAttachments,webLink"}]},
          "sendHeaders": True, "headerParameters": {"parameters": [{"name": "Prefer", "value": 'outlook.body-content-type="text"'}]}}),
    {"parameters": {"fieldToSplitOut": "value", "options": {}},
     "id": nid("One item per email"), "name": "One item per email", "type": "n8n-nodes-base.splitOut", "typeVersion": 1, "position": [880, 300]},
    http("Read attachment list", [990, 120], "GET",
         "={{ " + CFG + ".graphUrl }}/{{ " + CFG + ".mailbox }}/messages/{{ $json.id }}/attachments",
         {**GRAPH_AUTH, "sendQuery": True, "queryParameters": {"parameters": [
             # Names and sizes only: the files stay in Outlook and open from the email's link.
             {"name": "$select", "value": "id,name,contentType,size,isInline"}]}}),
    {**http("Read attached emails", [1100, 120], "GET",
         "={{ " + CFG + ".graphUrl }}/{{ " + CFG + ".mailbox }}/messages/{{ $('One item per email').item.json.id }}/attachments",
         {**GRAPH_AUTH, "sendQuery": True, "queryParameters": {"parameters": [
             # Emails attached to the email (Outlook item attachments), with their text, so the model reads them too.
             {"name": "$select", "value": "id,name"},
             {"name": "$expand", "value": "microsoft.graph.itemattachment/item"}]},
          "sendHeaders": True, "headerParameters": {"parameters": [{"name": "Prefer", "value": 'outlook.body-content-type="text"'}]}}),
     # If Graph refuses this call, the email is still processed, just without the attached emails' text.
     "onError": "continueRegularOutput"},
    code("Build model request", [1100, 300], build_js),
    {"parameters": {"resource": "text", "operation": "message",
      "modelId": {"__rl": True, "mode": "id", "value": "={{ " + CFG + ".llmModel }}"},
      "messages": {"values": [{"role": "system", "content": "={{ $json.system }}"}, {"content": "={{ $json.user }}"}]},
      "simplify": False, "jsonOutput": True, "options": {"temperature": 0, "maxTokens": 16384}},
     # Version 1.8 calls /chat/completions, which SGLang serves; version 2 uses the Responses API.
     "id": nid("Ask DeepSeek"), "name": "Ask DeepSeek", "type": "@n8n/n8n-nodes-langchain.openAi", "typeVersion": 1.8, "retryOnFail": True, "maxTries": 3, "waitBetweenTries": 5000, "position": [1320, 300]},
    code("Prepare record", [1540, 300], prepare_js),
    pg("Save to tracker database", [1760, 300], "SELECT tracker_ingest_email($1::jsonb, $2::numeric) AS result;",
       "={{ [$json.payload, $json.threshold] }}"),
    http("Mark email as read", [1980, 300], "PATCH",
         "={{ " + CFG + ".graphUrl }}/{{ " + CFG + ".mailbox }}/messages/{{ $('Prepare record').item.json.messageId }}",
         {**GRAPH_AUTH, "sendBody": True, "specifyBody": "json", "jsonBody": "{\"isRead\": true}"}),
    {"parameters": {"width": 760, "height": 600, "content": """## TEST MODE · متتبع المشاريع: البريد ← قاعدة البيانات مباشرة
Writes straight to PostgreSQL, no backend needed. For testing the mailbox and DeepSeek only.

**Setup (once)**
1. Create an empty database (e.g. `legal_tracker`) and run `db/tracker-test-setup.sql` in it once.
2. **Load lists** and **Save to tracker database**: pick a Postgres credential that points to that database.
3. **Read unread emails** and **Mark email as read**: pick your Microsoft Outlook OAuth2 credential.
4. **Ask DeepSeek** (OpenAI node): pick an *OpenAI* credential with **Base URL** = your SGLang address ending in `/v1`, API key = the SGLang key (any text if none).
5. **Config**: `llmModel`, `mailbox` (`me` or `users/<address>`).
6. Send a test email, click **Execute workflow**, then check the tables `InboundEmail` and `Project`.

Confident updates are applied; the rest stay in `InboundEmail` with status PENDING_REVIEW and the reason.
When the backend is deployed, switch to mailbox-ingestion.workflow.json; the data stays."""},
     "id": nid("Notes"), "name": "Notes", "type": "n8n-nodes-base.stickyNote", "typeVersion": 1, "position": [0, -360]},
]
order = [n["name"] for n in nodes if n["type"] != "n8n-nodes-base.stickyNote"]
connections = {a: {"main": [[{"node": b, "type": "main", "index": 0}]]} for a, b in zip(order, order[1:])}
wf = {"name": "Legal tracker · mailbox TEST (direct to Postgres)", "nodes": nodes, "connections": connections,
      "settings": {"executionOrder": "v1", "saveManualExecutions": True}, "pinData": {}, "meta": {"templateCredsSetupCompleted": False}}
out = ROOT / "n8n" / "mailbox-test-postgres.workflow.json"
out.write_text(json.dumps(wf, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
print(out)
