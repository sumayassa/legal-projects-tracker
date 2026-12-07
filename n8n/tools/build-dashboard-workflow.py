"""Builds dashboard.workflow.json: a read-only Arabic dashboard page served by n8n from the tracker database.
Sources: the files in n8n/dashboard/ (dashboard-data.sql, save-review.sql, render.js, auth.js, login.js, prepare-review.js)."""
import json, uuid, pathlib
root = pathlib.Path(__file__).resolve().parent.parent
def nid(s): return str(uuid.uuid5(uuid.NAMESPACE_URL, 'tracker-dashboard/' + s))
sql = (root.parent / 'db/schema-check.sql').read_text() + (root / 'dashboard/dashboard-data.sql').read_text()
i18n_js = (root / 'dashboard/i18n.js').read_text()
# The English version: the translator (i18n.js) goes before the page code (render.js), which uses it at the end.
js = i18n_js + '\n' + (root / 'dashboard/render.js').read_text()
import secrets
auth_js = (root / 'dashboard/auth.js').read_text()
login_js = i18n_js + '\n' + (root / 'dashboard/login.js').read_text()
prep_js = (root / 'dashboard/prepare-review.js').read_text()
review_sql = (root / 'dashboard/save-review.sql').read_text()
chat_js = (root / 'dashboard/prepare-chat.js').read_text()
chat_rec_js = (root / 'dashboard/chat-record.js').read_text()
err_js = (root / 'dashboard/error-page.js').read_text()
itsd_js = (root / 'dashboard/itsd-email.js').read_text()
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
        setting("llmModel", "deepseek-ai/DeepSeek-V4.1-Flash"),
        # Testers' feedback to the IT service desk (7 Dec 2026): empty = no email. Several addresses: separate with ;
        setting("itsdEmail", ""), setting("itsdKinds", "PROBLEM"), setting("dashboardUrl", "")]}, "options": {}},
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
    # Feedback: email the IT service desk (ITSD) and record whether it went out. Never stops the page.
    {"parameters": {"jsCode": itsd_js}, "id": nid('itsd-prep'), "name": "Prepare ITSD email", "type": "n8n-nodes-base.code", "typeVersion": 2,
     "position": [1560, 160], "onError": "continueRegularOutput"},
    {"parameters": {"conditions": {"options": {"caseSensitive": True, "leftValue": "", "typeValidation": "loose", "version": 2},
                                   "conditions": [{"id": nid('cond-itsd'), "leftValue": "={{ $json.send }}", "rightValue": "",
                                                   "operator": {"type": "boolean", "operation": "true", "singleValue": True}}],
                                   "combinator": "and"}, "options": {}},
     "id": nid('if-itsd'), "name": "Email ITSD?", "type": "n8n-nodes-base.if", "typeVersion": 2.2, "position": [1680, 160]},
    {"parameters": {"method": "POST", "url": "https://graph.microsoft.com/v1.0/me/sendMail",
        "authentication": "predefinedCredentialType", "nodeCredentialType": "microsoftOutlookOAuth2Api",
        "sendBody": True, "specifyBody": "json", "jsonBody": "={{ JSON.stringify($json.mail) }}", "options": {"timeout": 30000}},
     "id": nid('itsd-send'), "name": "Email ITSD", "type": "n8n-nodes-base.httpRequest", "typeVersion": 4.2, "position": [1800, 60],
     "onError": "continueRegularOutput"},
    {"parameters": {"operation": "executeQuery",
                    "query": "SELECT CASE WHEN $1::int > 0 THEN tracker_feedback_itsd($1::int, $2::boolean, $3::text, NULLIF($4::text, '')) END AS itsd",
                    "options": {"queryReplacement": "={{ [ $('Prepare ITSD email').first().json.id || 0, !!($('Prepare ITSD email').first().json.send && !$json.error), $('Prepare ITSD email').first().json.to || '', $('Prepare ITSD email').first().json.send ? ($json.error ? (typeof $json.error === 'string' ? $json.error : String(($json.error.message || '') + ' ' + ($json.error.description || '')).trim() || JSON.stringify($json.error)).slice(0, 400) : '') : ($('Prepare ITSD email').first().json.reason || '') ] }}"}},
     "id": nid('itsd-rec'), "name": "Record ITSD", "type": "n8n-nodes-base.postgres", "typeVersion": 2.5, "position": [1920, 160],
     "onError": "continueRegularOutput", "alwaysOutputData": True},
    {"parameters": {"operation": "executeQuery", "query": sql,
                    # $1: the feedback item opened on «ملاحظات الاختبار» (?fb=), the only one whose screenshot is read.
                    "options": {"queryReplacement": "={{ [ Number(($('Login settings').first().json.query || {}).fb) || 0, String($('Check login').first().json.user || ''), (($('Login settings').first().json.query || {}).view === 'quality' ? ([7, 30, 90].includes(Number(($('Login settings').first().json.query || {}).qr)) ? Number(($('Login settings').first().json.query || {}).qr) : 30) : 0) ] }}"}},
     "id": nid('pg'), "name": "Read tracker data", "type": "n8n-nodes-base.postgres", "typeVersion": 2.5, "position": [1680, 300], "executeOnce": True},
    {"parameters": {"jsCode": chat_js}, "id": nid('chat-prep'), "name": "Prepare chat", "type": "n8n-nodes-base.code", "typeVersion": 2, "position": [1920, 300]},
    {"parameters": {"conditions": {"options": {"caseSensitive": True, "leftValue": "", "typeValidation": "loose", "version": 2},
                                   "conditions": [{"id": nid('cond-chat'), "leftValue": "={{ $json.asked }}", "rightValue": "",
                                                   "operator": {"type": "boolean", "operation": "true", "singleValue": True}}],
                                   "combinator": "and"}, "options": {}},
     "id": nid('if-chat'), "name": "Question asked?", "type": "n8n-nodes-base.if", "typeVersion": 2.2, "position": [2160, 300]},
    # The OpenAI node (version 1.8 calls /chat/completions, which SGLang serves) with the «LLM» credential: the server
    # address comes from the credential. A failed answer becomes a «try again» message in the chat.
    {"parameters": {"resource": "text", "operation": "message",
                    "modelId": {"__rl": True, "mode": "id", "value": "={{ $('Login settings').first().json.llmModel }}"},
                    "messages": {"values": [{"role": "system", "content": "={{ $json.system }}"}, {"content": "={{ $json.user }}"}]},
                    "simplify": False, "options": {"maxTokens": 900, "temperature": 0.2}},
     "id": nid('chat-llm'), "name": "Ask DeepSeek", "type": "@n8n/n8n-nodes-langchain.openAi", "typeVersion": 1.8,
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
        "2. **Read tracker data**, **Save review** and **Chat history**: pick the *Legal tracker DB* Postgres credential. **Ask DeepSeek** (chat assistant): pick your *LLM* OpenAI credential (it holds the server address); the model id is `llmModel` in Login settings.\n"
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
        "Save review": {"main": [[to("Prepare ITSD email")]]},
        "Prepare ITSD email": {"main": [[to("Email ITSD?")]]},
        "Email ITSD?": {"main": [[to("Email ITSD")], [to("Record ITSD")]]},
        "Email ITSD": {"main": [[to("Record ITSD")]]},
        "Record ITSD": {"main": [[to("Read tracker data")]]},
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
