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
    # Email reading (24 Nov 2026): the whole email always goes to the model, attachments share the rest.
    # The model has a 512K-token window (1 Dec 2026): 400,000 characters leaves room even at 1 character per token.
    ("maxInputChars", "400000"),
    ("pdfPreviewPages", "2"),
    ("maxAttachmentMB", "25"),
    ("dateOrder", "DMY"),
    ("holdIncompleteReads", "true"),
    # An email not read in full for a reason that can pass (answer cut off, text trimmed, end code missing) stays
    # unread and is read again on the next runs, this many reads in all; 1 = no retry. An email too long for
    # maxInputChars is never retried (it would come out the same): it goes to review at once.
    ("readAgainTries", "3"),
    ("strongSignal", "5"),
]

MB = ROOT / "n8n" / "mailbox"
LIB = (MB / "lib.js").read_text(encoding="utf-8")
def node_js(name, preamble=""):
    # Each Code node gets the shared helpers in front of its own code (n8n Code nodes cannot import files).
    return preamble + LIB + "\n// ── " + name + " ──\n" + (MB / name).read_text(encoding="utf-8")

# The prompt and schema are copied from the tracker backend; the lists come from the database on every run.
system_js = """// Prompt %s, copied from the tracker backend (backend/src/agent/extraction.ts).
const TEMPLATE = %s;
const SCHEMA = %s;
function makeSystem(ctx) {
  let system = TEMPLATE;
  for (const [key, field] of [['TYPES','types'],['STATUSES','statuses'],['ENTITIES','entities'],['CHANNELS','channels'],['DEPARTMENTS','departments'],['PROJECTS','projects']]) {
    system = system.split(JSON.stringify('__' + key + '__')).join(JSON.stringify(ctx[field] ?? []));
  }
  // SGLang gets plain JSON mode from the OpenAI node, so the schema is spelled out in the prompt.
  return system + '\\n\\nAnswer with one JSON object only, matching this JSON schema:\\n' + JSON.stringify(SCHEMA);
}
""" % (src["version"], json.dumps(src["template"], ensure_ascii=False), json.dumps(src["schema"]))

SELECT_MSG = "id,subject,from,toRecipients,ccRecipients,sentDateTime,receivedDateTime,body,hasAttachments,webLink"
PREFER_TEXT = {"sendHeaders": True, "headerParameters": {"parameters": [{"name": "Prefer", "value": 'outlook.body-content-type="text"'}]}}
LOOP = "$('Loop over emails').first().json"
nodes = [
    {"parameters": {"rule": {"interval": [{"field": "minutes", "minutesInterval": 10}]}},
     "id": nid("Every 10 minutes"), "name": "Every 10 minutes", "type": "n8n-nodes-base.scheduleTrigger", "typeVersion": 1.2, "position": [0, 300]},
    {"parameters": {"mode": "manual", "assignments": {"assignments": [
        {"id": nid("cfg-" + k), "name": k, "value": v, "type": "string"} for k, v in config_values]}, "options": {}},
     "id": nid("Config"), "name": "Config", "type": "n8n-nodes-base.set", "typeVersion": 3.4, "position": [200, 300]},
    pg("Load lists", [400, 300], (ROOT / "db" / "schema-check.sql").read_text(encoding="utf-8") + "SELECT tracker_agent_context() AS ctx;"),
    # Emails whose long PDF someone asked to read in full from the dashboard («اقرأ الملف كاملاً»).
    {**pg("Full-read requests", [600, 300], 'SELECT * FROM tracker_full_read_requests(3);'), "alwaysOutputData": True},
    {"parameters": {"conditions": {"options": {"caseSensitive": True, "leftValue": "", "typeValidation": "loose", "version": 2},
                                   "conditions": [{"id": nid("cond-fr"), "leftValue": "={{ $json.messageId }}", "rightValue": "",
                                                   "operator": {"type": "string", "operation": "notEmpty", "singleValue": True}}],
                                   "combinator": "and"}, "options": {}},
     "id": nid("Any full-read requests?"), "name": "Any full-read requests?", "type": "n8n-nodes-base.if", "typeVersion": 2.2, "position": [800, 300]},
    {**http("Fetch requested emails", [1000, 160], "GET",
         "={{ " + CFG + ".graphUrl }}/{{ " + CFG + ".mailbox }}/messages/{{ $json.messageId }}",
         {**GRAPH_AUTH, "sendQuery": True, "queryParameters": {"parameters": [{"name": "$select", "value": SELECT_MSG}]}, **PREFER_TEXT}),
     "onError": "continueRegularOutput"},
    {**http("Read unread emails", [1200, 300], "GET",
         "={{ " + CFG + ".graphUrl }}/{{ " + CFG + ".mailbox }}/mailFolders/{{ " + CFG + ".folder }}/messages",
         {**GRAPH_AUTH, "sendQuery": True, "queryParameters": {"parameters": [
             {"name": "$filter", "value": "isRead eq false"},
             {"name": "$top", "value": "={{ " + CFG + ".batchSize }}"},
             {"name": "$orderby", "value": "receivedDateTime asc"},
             {"name": "$select", "value": SELECT_MSG}]}, **PREFER_TEXT}), "executeOnce": True},
    code("Emails to process", [1400, 300], (MB / "emails-to-process.js").read_text(encoding="utf-8")
         .replace("const fetched = $('Fetch requested emails').all()", "let fetchedItems = [];\ntry { fetchedItems = $('Fetch requested emails').all(); } catch (e) { /* no requests this run */ }\nconst fetched = fetchedItems"), "runOnceForAllItems"),
    # One email at a time, so each email's files and messages stay together.
    {"parameters": {"batchSize": 1, "options": {}}, "id": nid("Loop over emails"), "name": "Loop over emails", "type": "n8n-nodes-base.splitInBatches", "typeVersion": 3, "position": [1600, 300]},
    http("Read attachment files", [1800, 420], "GET",
         "={{ " + CFG + ".graphUrl }}/{{ " + CFG + ".mailbox }}/messages/{{ " + LOOP + ".id }}/attachments", {**GRAPH_AUTH}),
    {**http("Read attached emails", [2000, 420], "GET",
         "={{ " + CFG + ".graphUrl }}/{{ " + CFG + ".mailbox }}/messages/{{ " + LOOP + ".id }}/attachments",
         {**GRAPH_AUTH, "sendQuery": True, "queryParameters": {"parameters": [
             # Emails attached to the email (Outlook item attachments), with their text, so the model reads them too.
             {"name": "$select", "value": "id,name"},
             {"name": "$expand", "value": "microsoft.graph.itemattachment/item"}]}, **PREFER_TEXT}),
     # If Graph refuses this call, the email is still processed, and the read check says the attached emails were not read.
     "onError": "continueRegularOutput"},
    {**code("Read attachments", [2200, 420], node_js("read-attachments.js"), "runOnceForAllItems"), "alwaysOutputData": True},
    # PDFs: the first pages (pdfPreviewPages) unless a full read was asked for. Other files pass through with an error, which is expected.
    {"parameters": {"operation": "pdf", "binaryPropertyName": "data",
                    "options": {"joinPages": False, "maxPages": "={{ $json.pageLimit || 1 }}", "keepSource": "json"}},
     "id": nid("Read PDF text"), "name": "Read PDF text", "type": "n8n-nodes-base.extractFromFile", "typeVersion": 1,
     "position": [2400, 420], "onError": "continueRegularOutput", "alwaysOutputData": True},
    code("Build model request", [2600, 420], node_js("build-request.js", system_js), "runOnceForAllItems"),
    {"parameters": {"resource": "text", "operation": "message",
      "modelId": {"__rl": True, "mode": "id", "value": "={{ " + CFG + ".llmModel }}"},
      "messages": {"values": [{"role": "system", "content": "={{ $json.system }}"}, {"content": "={{ $json.user }}"}]},
      "simplify": False, "jsonOutput": True, "options": {"temperature": 0, "maxTokens": 16384}},
     # Version 1.8 calls /chat/completions, which SGLang serves; version 2 uses the Responses API.
     "id": nid("Ask DeepSeek"), "name": "Ask DeepSeek", "type": "@n8n/n8n-nodes-langchain.openAi", "typeVersion": 1.8, "retryOnFail": True, "maxTries": 3, "waitBetweenTries": 5000, "onError": "continueRegularOutput", "position": [2800, 420]},
    code("Prepare record", [3000, 420], node_js("prepare-record.js")),
    pg("Save to tracker database", [3200, 420], "SELECT tracker_ingest_email($1::jsonb, $2::numeric) AS result;",
       "={{ [$json.payload, $json.threshold] }}"),
    # A model that could not be reached, or an email not read in full (up to 3 tries): the email stays unread for the
    # next run (which replaces what was saved), and the loop goes on with the other emails.
    {"parameters": {"conditions": {"options": {"caseSensitive": True, "leftValue": "", "typeValidation": "loose"},
                                   "conditions": [{"id": nid("cond-retry"), "leftValue": "={{ $('Prepare record').item.json.retryLater || !!($json.result || {}).readAgain }}", "rightValue": "",
                                                   "operator": {"type": "boolean", "operation": "true", "singleValue": True}}],
                                   "combinator": "and"}, "options": {}},
     "id": nid("Try again next run?"), "name": "Try again next run?", "type": "n8n-nodes-base.if", "typeVersion": 2.2, "position": [3300, 420]},
    http("Mark email as read", [3500, 420], "PATCH",
         "={{ " + CFG + ".graphUrl }}/{{ " + CFG + ".mailbox }}/messages/{{ $('Prepare record').item.json.messageId }}",
         {**GRAPH_AUTH, "sendBody": True, "specifyBody": "json", "jsonBody": "{\"isRead\": true}"}),
    {"parameters": {"width": 860, "height": 700, "content": """## TEST MODE · متتبع المشاريع: البريد ← قاعدة البيانات مباشرة
Writes straight to PostgreSQL, no backend needed. For testing the mailbox and DeepSeek only.

**Setup (once)**
1. Create an empty database (e.g. `legal_tracker`) and run `db/tracker-test-setup.sql` in it once.
2. **Load lists** and **Save to tracker database**: pick a Postgres credential that points to that database.
3. All Graph nodes (**Read unread emails**, **Fetch requested emails**, **Read attachment files**, **Read attached emails**, **Mark email as read**): pick your Microsoft Outlook OAuth2 credential. **Full-read requests** also uses the Postgres credential.
4. **Ask DeepSeek** (OpenAI node): pick an *OpenAI* credential with **Base URL** = your SGLang address ending in `/v1`, API key = the SGLang key (any text if none).
5. **Config**: `llmModel`, `mailbox` (`me` or `users/<address>`).
6. Send a test email, click **Execute workflow**, then check the tables `InboundEmail` and `Project`.

Confident updates are applied; the rest stay in `InboundEmail` with status PENDING_REVIEW and the reason.
The whole email chain is read (rounds and dates come from each message's header); Word/Excel/PowerPoint files are read in full, PDFs up to `pdfPreviewPages` pages until someone asks for the full file on the dashboard.
An email that was not read to its end is held for review with the reason («لم تُقرأ الرسالة كاملة»).
When the backend is deployed, switch to mailbox-ingestion.workflow.json; the data stays."""},
     "id": nid("Notes"), "name": "Notes", "type": "n8n-nodes-base.stickyNote", "typeVersion": 1, "position": [0, -360]},
]
to = lambda n, i=0: {"node": n, "type": "main", "index": i}
chain_names = ["Every 10 minutes", "Config", "Load lists", "Full-read requests", "Any full-read requests?"]
connections = {a: {"main": [[to(b)]]} for a, b in zip(chain_names, chain_names[1:])}
connections.update({
    "Any full-read requests?": {"main": [[to("Fetch requested emails")], [to("Read unread emails")]]},
    "Fetch requested emails": {"main": [[to("Read unread emails")]]},
    "Read unread emails": {"main": [[to("Emails to process")]]},
    "Emails to process": {"main": [[to("Loop over emails")]]},
    # Loop: output 0 = all done, output 1 = the next email.
    "Loop over emails": {"main": [[], [to("Read attachment files")]]},
    "Read attachment files": {"main": [[to("Read attached emails")]]},
    "Read attached emails": {"main": [[to("Read attachments")]]},
    "Read attachments": {"main": [[to("Read PDF text")]]},
    "Read PDF text": {"main": [[to("Build model request")]]},
    "Build model request": {"main": [[to("Ask DeepSeek")]]},
    "Ask DeepSeek": {"main": [[to("Prepare record")]]},
    "Prepare record": {"main": [[to("Save to tracker database")]]},
    "Save to tracker database": {"main": [[to("Try again next run?")]]},
    "Try again next run?": {"main": [[to("Loop over emails")], [to("Mark email as read")]]},
    "Mark email as read": {"main": [[to("Loop over emails")]]},
})
wf = {"name": "Legal tracker · mailbox TEST (direct to Postgres)", "nodes": nodes, "connections": connections,
      "settings": {"executionOrder": "v1", "saveManualExecutions": True}, "pinData": {}, "meta": {"templateCredsSetupCompleted": False}}
out = ROOT / "n8n" / "mailbox-test-postgres.workflow.json"
out.write_text(json.dumps(wf, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
print(out)
