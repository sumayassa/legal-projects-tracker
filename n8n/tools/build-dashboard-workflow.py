"""Builds dashboard.workflow.json: a read-only Arabic dashboard page served by n8n from the tracker database.
Sources: the files in n8n/dashboard/ (dashboard-data.sql, save-review.sql, render.js, auth.js, login.js, prepare-review.js)."""
import json, uuid, pathlib
root = pathlib.Path(__file__).resolve().parent.parent
def nid(s): return str(uuid.uuid5(uuid.NAMESPACE_URL, 'tracker-dashboard/' + s))
sql = (root.parent / 'db/schema-check.sql').read_text() + (root / 'dashboard/dashboard-data.sql').read_text()
js = (root / 'dashboard/render.js').read_text()
import secrets
auth_js = (root / 'dashboard/auth.js').read_text()
login_js = (root / 'dashboard/login.js').read_text()
prep_js = (root / 'dashboard/prepare-review.js').read_text()
review_sql = (root / 'dashboard/save-review.sql').read_text()
chat_js = (root / 'dashboard/prepare-chat.js').read_text()
chat_rec_js = (root / 'dashboard/chat-record.js').read_text()
err_js = (root / 'dashboard/error-page.js').read_text()
def respond(name, pos, body, cookie):
    return {"parameters": {"respondWith": "text", "responseBody": body,
                           "options": {"responseHeaders": {"entries": [
                               {"name": "Content-Type", "value": "text/html; charset=utf-8"},
                               {"name": "Cache-Control", "value": "no-store"},
                               {"name": "Set-Cookie", "value": cookie}]}}},
            "id": nid(name), "name": name, "type": "n8n-nodes-base.respondToWebhook", "typeVersion": 1.1, "position": pos}
def setting(name, value, typ="string"):
    return {"id": nid('set-' + name), "name": name, "value": value, "type": typ}
nodes = [
    {"parameters": {"multipleMethods": True, "httpMethod": ["GET", "POST"], "path": "legal-tracker-dashboard", "responseMode": "responseNode", "options": {}},
     "id": nid('webhook'), "name": "Open dashboard", "type": "n8n-nodes-base.webhook", "typeVersion": 2, "position": [0, 400],
     "webhookId": nid('webhook-id')},
    {"parameters": {"mode": "manual", "includeOtherFields": True, "assignments": {"assignments": [
        setting("username", "tracker"), setting("password", "CHANGE-ME"),
        setting("users", "# One sign-in per line: name:password (the name can be the person's email). Each person has their own chat history.\n"),
        setting("sessionSecret", secrets.token_hex(24)), setting("sessionHours", 12, "number"),
        setting("llmModel", "deepseek-ai/DeepSeek-V4.1-Flash"), setting("llmUrl", "http://CHANGE-ME:30000/v1")]}, "options": {}},
     "id": nid('settings'), "name": "Login settings", "type": "n8n-nodes-base.set", "typeVersion": 3.4, "position": [240, 400]},
    {"parameters": {"jsCode": auth_js}, "id": nid('auth'), "name": "Check login", "type": "n8n-nodes-base.code", "typeVersion": 2, "position": [480, 400]},
    {"parameters": {"conditions": {"options": {"caseSensitive": True, "leftValue": "", "typeValidation": "strict", "version": 2},
                                   "conditions": [{"id": nid('cond'), "leftValue": "={{ $json.ok }}", "rightValue": "",
                                                   "operator": {"type": "boolean", "operation": "true", "singleValue": True}}],
                                   "combinator": "and"}, "options": {}},
     "id": nid('if'), "name": "Signed in?", "type": "n8n-nodes-base.if", "typeVersion": 2.2, "position": [720, 400]},
    {"parameters": {"conditions": {"options": {"caseSensitive": True, "leftValue": "", "typeValidation": "loose", "version": 2},
                                   "conditions": [{"id": nid('cond-review'), "leftValue": "={{ $('Check login').first().json.reviewAllowed }}", "rightValue": "",
                                                   "operator": {"type": "boolean", "operation": "true", "singleValue": True}}],
                                   "combinator": "and"}, "options": {}},
     "id": nid('if-review'), "name": "Review submitted?", "type": "n8n-nodes-base.if", "typeVersion": 2.2, "position": [960, 300]},
    {"parameters": {"jsCode": prep_js}, "id": nid('prep'), "name": "Prepare review", "type": "n8n-nodes-base.code", "typeVersion": 2, "position": [1200, 160]},
    {"parameters": {"operation": "executeQuery",
                    "query": review_sql,
                    "options": {"queryReplacement": "={{ [$json.id, $json.decision, $json.extraction, $json.confidential, $json.reviewer, $json.error] }}"}},
     "id": nid('pg-review'), "name": "Save review", "type": "n8n-nodes-base.postgres", "typeVersion": 2.5, "position": [1440, 160]},
    {"parameters": {"operation": "executeQuery", "query": sql, "options": {}},
     "id": nid('pg'), "name": "Read tracker data", "type": "n8n-nodes-base.postgres", "typeVersion": 2.5, "position": [1680, 300], "executeOnce": True},
    {"parameters": {"jsCode": chat_js}, "id": nid('chat-prep'), "name": "Prepare chat", "type": "n8n-nodes-base.code", "typeVersion": 2, "position": [1920, 300]},
    {"parameters": {"conditions": {"options": {"caseSensitive": True, "leftValue": "", "typeValidation": "loose", "version": 2},
                                   "conditions": [{"id": nid('cond-chat'), "leftValue": "={{ $json.asked }}", "rightValue": "",
                                                   "operator": {"type": "boolean", "operation": "true", "singleValue": True}}],
                                   "combinator": "and"}, "options": {}},
     "id": nid('if-chat'), "name": "Question asked?", "type": "n8n-nodes-base.if", "typeVersion": 2.2, "position": [2160, 300]},
    # An HTTP Request (not the OpenAI node, which has no time limit): it must answer before the web server's proxy gives up
    # (about a minute, then 502). A slow, failed or over-long answer becomes a «try again» message in the chat.
    {"parameters": {"method": "POST", "url": "={{ $('Login settings').first().json.llmUrl.replace(/\\/+$/, '') }}/chat/completions",
                    "authentication": "predefinedCredentialType", "nodeCredentialType": "openAiApi",
                    "sendBody": True, "specifyBody": "json",
                    "jsonBody": "={{ JSON.stringify({ model: $('Login settings').first().json.llmModel, temperature: 0.2, max_tokens: 1500, messages: [{ role: 'system', content: $json.system }, { role: 'user', content: $json.user }], chat_template_kwargs: { thinking: false, enable_thinking: false } }) }}",
                    "options": {"timeout": 40000}},
     "id": nid('chat-llm'), "name": "Ask DeepSeek", "type": "n8n-nodes-base.httpRequest", "typeVersion": 4.2,
     "onError": "continueRegularOutput", "position": [2400, 200]},
    # Saved conversations («المحادثات»): the turn just asked, a rename or delete, or the conversation to open.
    {"parameters": {"jsCode": chat_rec_js}, "id": nid('chat-rec'), "name": "Chat record", "type": "n8n-nodes-base.code", "typeVersion": 2, "position": [2640, 300]},
    {"parameters": {"operation": "executeQuery", "query": "SELECT tracker_chat($1::jsonb) AS chat;",
                    "options": {"queryReplacement": "={{ [$json.payload] }}"}},
     "id": nid('pg-chat'), "name": "Chat history", "type": "n8n-nodes-base.postgres", "typeVersion": 2.5, "position": [2880, 300]},
    {"parameters": {"jsCode": js}, "id": nid('code'), "name": "Build page", "type": "n8n-nodes-base.code", "typeVersion": 2, "position": [3120, 300]},
    respond("Send page", [3360, 300], "={{ $json.html }}", "={{ $('Check login').first().json.setCookie }}"),
    # A failed step shows what failed and what to check, instead of n8n's bare "Workflow execution failed".
    {"parameters": {"jsCode": err_js}, "id": nid('err'), "name": "Error page", "type": "n8n-nodes-base.code", "typeVersion": 2, "position": [3120, 560]},
    {"parameters": {"jsCode": login_js}, "id": nid('login'), "name": "Login page", "type": "n8n-nodes-base.code", "typeVersion": 2, "position": [960, 520]},
    respond("Send login page", [1200, 520], "={{ $json.html }}", "={{ $('Check login').first().json.setCookie }}"),
    {"parameters": {"width": 660, "height": 330, "content":
        "## لوحة المتابعة · Tracker dashboard\n"
        "1. **Login settings**: set your own `username` and `password` (replace CHANGE-ME), and add one line per colleague in `users` (`name:password`, the name can be their email). Each person sees only their own chat conversations. Anyone who can edit this workflow can see the passwords.\n"
        "2. **Read tracker data**, **Save review** and **Chat history**: pick the *Legal tracker DB* Postgres credential. **Ask DeepSeek** (chat assistant): pick your *LLM* OpenAI credential, and set `llmUrl` in Login settings to the same SGLang base URL as that credential (ending in /v1); the model id is `llmModel`.\n"
        "3. Save, then **Publish**. Signing in takes two requests, so use the **Production URL** of *Open dashboard*, not the Test URL.\n"
        "4. Open the Production URL in your browser and sign in. The session lasts `sessionHours`; «تسجيل الخروج» signs out.\n\n"
        "Confidential projects and emails about them are never shown. The only change it makes is approving or dismissing held emails (section «بانتظار المراجعة»)."},
     "id": nid('note'), "name": "Notes", "type": "n8n-nodes-base.stickyNote", "typeVersion": 1, "position": [0, 0]},
]
to = lambda n: {"node": n, "type": "main", "index": 0}
conn = {"Open dashboard": {"main": [[to("Login settings")], [to("Login settings")]]},
        "Login settings": {"main": [[to("Check login")]]},
        "Check login": {"main": [[to("Signed in?")]]},
        "Signed in?": {"main": [[to("Review submitted?")], [to("Login page")]]},
        "Review submitted?": {"main": [[to("Prepare review")], [to("Read tracker data")]]},
        "Prepare review": {"main": [[to("Save review")]]},
        "Save review": {"main": [[to("Read tracker data")]]},
        "Read tracker data": {"main": [[to("Prepare chat")]]},
        "Prepare chat": {"main": [[to("Question asked?")]]},
        "Question asked?": {"main": [[to("Ask DeepSeek")], [to("Chat record")]]},
        "Ask DeepSeek": {"main": [[to("Chat record")]]},
        "Chat record": {"main": [[to("Chat history")]]},
        "Chat history": {"main": [[to("Build page")]]},
        "Build page": {"main": [[to("Send page")]]},
        "Login page": {"main": [[to("Send login page")]]}}
# Steps that can fail on the user's setup (credential, database upgrade) send their error to «Error page».
FAILS = ["Save review", "Read tracker data", "Chat history", "Build page"]
for n in nodes:
    if n["name"] in FAILS: n["onError"] = "continueErrorOutput"
for name in FAILS: conn[name]["main"].append([to("Error page")])
conn["Error page"] = {"main": [[to("Send page")]]}
wf = {"name": "Legal tracker · dashboard (read-only)", "nodes": nodes, "connections": conn, "settings": {"executionOrder": "v1"}, "pinData": {}}
(root / 'dashboard.workflow.json').write_text(json.dumps(wf, ensure_ascii=False, indent=2) + '\n')
print('wrote dashboard.workflow.json')
