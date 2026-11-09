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
  template: x.systemPrompt({ types: ph('TYPES'), statuses: ph('STATUSES'), entities: ph('ENTITIES'), channels: ph('CHANNELS'), projects: ph('PROJECTS') }),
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
    p = {"method": method, "url": url, "options": {"timeout": 120000}}
    p.update(extra)
    return {"parameters": p, "id": nid(name), "name": name, "type": "n8n-nodes-base.httpRequest", "typeVersion": 4.2, "position": pos}

GRAPH_AUTH = {"authentication": "predefinedCredentialType", "nodeCredentialType": "microsoftOutlookOAuth2Api"}
config_values = [
    ("graphUrl", "https://graph.microsoft.com/v1.0"),
    ("mailbox", "me"),
    ("folder", "inbox"),
    ("batchSize", "10"),
    ("llmUrl", "http://sglang.internal:30000/v1/chat/completions"),
    ("llmModel", "deepseek-ai/DeepSeek-V4.1-Flash-101"),
    ("autoApplyConfidence", "0.85"),
]

build_js = """// One request per email. Prompt and schema are copied from the tracker backend (prompt %s).
const TEMPLATE = %s;
const SCHEMA = %s;
const ctx = $('Load lists').first().json.ctx;
const cfg = $('Config').first().json;
let system = TEMPLATE;
for (const [key, field] of [['TYPES','types'],['STATUSES','statuses'],['ENTITIES','entities'],['CHANNELS','channels'],['PROJECTS','projects']]) {
  system = system.split(JSON.stringify('__' + key + '__')).join(JSON.stringify(ctx[field] ?? []));
}
const m = $json;
const user = [
  `From: ${m.from?.emailAddress?.name ?? ''} <${m.from?.emailAddress?.address ?? ''}>`,
  `Date: ${m.receivedDateTime}`,
  `Subject: ${m.subject ?? ''}`,
  `Attachments: ${m.hasAttachments ? 'yes' : 'no'}`,
  '',
  String(m.body?.content ?? '').slice(0, 12000),
].join('\\n');
return { json: { llmBody: {
  model: cfg.llmModel,
  temperature: 0,
  max_tokens: 1500,
  messages: [ { role: 'system', content: system }, { role: 'user', content: user } ],
  response_format: { type: 'json_schema', json_schema: { name: 'project_update', strict: true, schema: SCHEMA } },
} } };""" % (src["version"], json.dumps(src["template"], ensure_ascii=False), json.dumps(src["schema"]))

prepare_js = r"""// Reads the model's JSON and builds the record for the database function.
const m = $('One item per email').item.json;
const cfg = $('Config').first().json;
let extraction = null, error = null;
try {
  const content = String($json.choices?.[0]?.message?.content ?? '');
  extraction = JSON.parse(content.replace(/^\s*```(?:json)?\s*/i, '').replace(/\s*```\s*$/, ''));
} catch (e) {
  error = 'Model answer is not valid JSON: ' + String(e.message ?? e).slice(0, 300);
}
const payload = {
  email: {
    messageId: m.id,
    from: m.from?.emailAddress?.address ?? '',
    subject: m.subject ?? '',
    receivedAt: m.receivedDateTime,
    bodyText: String(m.body?.content ?? '').slice(0, 20000),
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
             {"name": "$select", "value": "id,subject,from,receivedDateTime,body,hasAttachments"}]},
          "sendHeaders": True, "headerParameters": {"parameters": [{"name": "Prefer", "value": 'outlook.body-content-type="text"'}]}}),
    {"parameters": {"fieldToSplitOut": "value", "options": {}},
     "id": nid("One item per email"), "name": "One item per email", "type": "n8n-nodes-base.splitOut", "typeVersion": 1, "position": [880, 300]},
    code("Build model request", [1100, 300], build_js),
    http("Ask DeepSeek", [1320, 300], "POST", "={{ " + CFG + ".llmUrl }}",
         {"authentication": "genericCredentialType", "genericAuthType": "httpHeaderAuth",
          "sendBody": True, "specifyBody": "json", "jsonBody": "={{ JSON.stringify($json.llmBody) }}"}),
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
4. **Ask DeepSeek**: pick a Header Auth credential (`Authorization` = `Bearer <key>`) or set Authentication to None.
5. **Config**: `llmUrl`, `llmModel`, `mailbox` (`me` or `users/<address>`).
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
