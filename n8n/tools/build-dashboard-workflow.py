"""Builds dashboard.workflow.json: a read-only Arabic dashboard page served by n8n from the tracker database.
Sources: the files in n8n/dashboard/ (dashboard-data.sql, save-review.sql, render.js, auth.js, login.js, prepare-review.js)."""
import json, uuid, pathlib
root = pathlib.Path(__file__).resolve().parent.parent
def nid(s): return str(uuid.uuid5(uuid.NAMESPACE_URL, 'tracker-dashboard/' + s))
sql = (root / 'dashboard/dashboard-data.sql').read_text()
js = (root / 'dashboard/render.js').read_text()
import secrets
auth_js = (root / 'dashboard/auth.js').read_text()
login_js = (root / 'dashboard/login.js').read_text()
prep_js = (root / 'dashboard/prepare-review.js').read_text()
review_sql = (root / 'dashboard/save-review.sql').read_text()
chat_js = (root / 'dashboard/prepare-chat.js').read_text()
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
        setting("sessionSecret", secrets.token_hex(24)), setting("sessionHours", 12, "number"),
        setting("llmModel", "deepseek-ai/DeepSeek-V4.1-Flash")]}, "options": {}},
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
    # Version 1.8 calls /chat/completions, which SGLang serves. A failed call still shows the page, with a message in the chat.
    {"parameters": {"resource": "text", "operation": "message",
      "modelId": {"__rl": True, "mode": "id", "value": "={{ $('Login settings').first().json.llmModel }}"},
      "messages": {"values": [{"role": "system", "content": "={{ $json.system }}"}, {"content": "={{ $json.user }}"}]},
      "simplify": False, "jsonOutput": False,
      # Short limits so the page always answers before the web server's proxy gives up (it shows 502 after about a minute):
      # a slow or over-long answer becomes a «try again» message in the chat instead.
      "options": {"temperature": 0.2, "maxTokens": 1500, "timeout": 40000, "maxRetries": 0}},
     "id": nid('chat-llm'), "name": "Ask DeepSeek", "type": "@n8n/n8n-nodes-langchain.openAi", "typeVersion": 1.8,
     "onError": "continueRegularOutput", "position": [2400, 200]},
    {"parameters": {"jsCode": js}, "id": nid('code'), "name": "Build page", "type": "n8n-nodes-base.code", "typeVersion": 2, "position": [2640, 300]},
    respond("Send page", [2880, 300], "={{ $json.html }}", "={{ $('Check login').first().json.setCookie }}"),
    {"parameters": {"jsCode": login_js}, "id": nid('login'), "name": "Login page", "type": "n8n-nodes-base.code", "typeVersion": 2, "position": [960, 520]},
    respond("Send login page", [1200, 520], "={{ $json.html }}", "={{ $('Check login').first().json.setCookie }}"),
    {"parameters": {"width": 660, "height": 330, "content":
        "## لوحة المتابعة · Tracker dashboard\n"
        "1. **Login settings**: set your own `username` and `password` (replace CHANGE-ME). Anyone who can edit this workflow can see them.\n"
        "2. **Read tracker data** and **Save review**: pick the *Legal tracker DB* Postgres credential. **Ask DeepSeek** (chat assistant): pick your *LLM* OpenAI credential (SGLang base URL ending in /v1); the model id is `llmModel` in Login settings.\n"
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
        "Question asked?": {"main": [[to("Ask DeepSeek")], [to("Build page")]]},
        "Ask DeepSeek": {"main": [[to("Build page")]]},
        "Build page": {"main": [[to("Send page")]]},
        "Login page": {"main": [[to("Send login page")]]}}
wf = {"name": "Legal tracker · dashboard (read-only)", "nodes": nodes, "connections": conn, "settings": {"executionOrder": "v1"}, "pinData": {}}
(root / 'dashboard.workflow.json').write_text(json.dumps(wf, ensure_ascii=False, indent=2) + '\n')
print('wrote dashboard.workflow.json')
