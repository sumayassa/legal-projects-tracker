"""Builds dashboard.workflow.json: a read-only Arabic dashboard page served by n8n from the tracker database.
Sources: n8n/dashboard/dashboard-data.sql and n8n/dashboard/render.js."""
import json, uuid, pathlib
root = pathlib.Path(__file__).resolve().parent.parent
def nid(s): return str(uuid.uuid5(uuid.NAMESPACE_URL, 'tracker-dashboard/' + s))
sql = (root / 'dashboard/dashboard-data.sql').read_text()
js = (root / 'dashboard/render.js').read_text()
import secrets
auth_js = (root / 'dashboard/auth.js').read_text()
login_js = (root / 'dashboard/login.js').read_text()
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
        setting("sessionSecret", secrets.token_hex(24)), setting("sessionHours", 12, "number")]}, "options": {}},
     "id": nid('settings'), "name": "Login settings", "type": "n8n-nodes-base.set", "typeVersion": 3.4, "position": [240, 400]},
    {"parameters": {"jsCode": auth_js}, "id": nid('auth'), "name": "Check login", "type": "n8n-nodes-base.code", "typeVersion": 2, "position": [480, 400]},
    {"parameters": {"conditions": {"options": {"caseSensitive": True, "leftValue": "", "typeValidation": "strict", "version": 2},
                                   "conditions": [{"id": nid('cond'), "leftValue": "={{ $json.ok }}", "rightValue": "",
                                                   "operator": {"type": "boolean", "operation": "true", "singleValue": True}}],
                                   "combinator": "and"}, "options": {}},
     "id": nid('if'), "name": "Signed in?", "type": "n8n-nodes-base.if", "typeVersion": 2.2, "position": [720, 400]},
    {"parameters": {"operation": "executeQuery", "query": sql, "options": {}},
     "id": nid('pg'), "name": "Read tracker data", "type": "n8n-nodes-base.postgres", "typeVersion": 2.5, "position": [960, 300]},
    {"parameters": {"jsCode": js}, "id": nid('code'), "name": "Build page", "type": "n8n-nodes-base.code", "typeVersion": 2, "position": [1200, 300]},
    respond("Send page", [1440, 300], "={{ $json.html }}", "={{ $('Check login').first().json.setCookie }}"),
    {"parameters": {"jsCode": login_js}, "id": nid('login'), "name": "Login page", "type": "n8n-nodes-base.code", "typeVersion": 2, "position": [960, 520]},
    respond("Send login page", [1200, 520], "={{ $json.html }}", "={{ $('Check login').first().json.setCookie }}"),
    {"parameters": {"width": 660, "height": 330, "content":
        "## لوحة المتابعة (عرض فقط) · Read-only dashboard\n"
        "1. **Login settings**: set your own `username` and `password` (replace CHANGE-ME). Anyone who can edit this workflow can see them.\n"
        "2. **Read tracker data**: pick the *Legal tracker DB* Postgres credential.\n"
        "3. Save, then **Publish**. Signing in takes two requests, so use the **Production URL** of *Open dashboard*, not the Test URL.\n"
        "4. Open the Production URL in your browser and sign in. The session lasts `sessionHours`; «تسجيل الخروج» signs out.\n\n"
        "Confidential projects and emails about them are never shown. Nothing is changed in the database."},
     "id": nid('note'), "name": "Notes", "type": "n8n-nodes-base.stickyNote", "typeVersion": 1, "position": [0, 0]},
]
to = lambda n: {"node": n, "type": "main", "index": 0}
conn = {"Open dashboard": {"main": [[to("Login settings")], [to("Login settings")]]},
        "Login settings": {"main": [[to("Check login")]]},
        "Check login": {"main": [[to("Signed in?")]]},
        "Signed in?": {"main": [[to("Read tracker data")], [to("Login page")]]},
        "Read tracker data": {"main": [[to("Build page")]]},
        "Build page": {"main": [[to("Send page")]]},
        "Login page": {"main": [[to("Send login page")]]}}
wf = {"name": "Legal tracker · dashboard (read-only)", "nodes": nodes, "connections": conn, "settings": {"executionOrder": "v1"}, "pinData": {}}
(root / 'dashboard.workflow.json').write_text(json.dumps(wf, ensure_ascii=False, indent=2) + '\n')
print('wrote dashboard.workflow.json')
