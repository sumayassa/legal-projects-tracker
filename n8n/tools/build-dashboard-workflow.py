"""Builds dashboard.workflow.json: a read-only Arabic dashboard page served by n8n from the tracker database.
Sources: n8n/dashboard/dashboard-data.sql and n8n/dashboard/render.js."""
import json, uuid, pathlib
root = pathlib.Path(__file__).resolve().parent.parent
def nid(s): return str(uuid.uuid5(uuid.NAMESPACE_URL, 'tracker-dashboard/' + s))
sql = (root / 'dashboard/dashboard-data.sql').read_text()
js = (root / 'dashboard/render.js').read_text()
nodes = [
    {"parameters": {"path": "legal-tracker-dashboard", "authentication": "basicAuth", "responseMode": "responseNode", "options": {}},
     "id": nid('webhook'), "name": "Open dashboard", "type": "n8n-nodes-base.webhook", "typeVersion": 2, "position": [0, 300],
     "webhookId": nid('webhook-id')},
    {"parameters": {"operation": "executeQuery", "query": sql, "options": {}},
     "id": nid('pg'), "name": "Read tracker data", "type": "n8n-nodes-base.postgres", "typeVersion": 2.5, "position": [240, 300]},
    {"parameters": {"jsCode": js}, "id": nid('code'), "name": "Build page", "type": "n8n-nodes-base.code", "typeVersion": 2, "position": [480, 300]},
    {"parameters": {"respondWith": "text", "responseBody": "={{ $json.html }}",
                    "options": {"responseHeaders": {"entries": [{"name": "Content-Type", "value": "text/html; charset=utf-8"}, {"name": "Cache-Control", "value": "no-store"}]}}},
     "id": nid('respond'), "name": "Send page", "type": "n8n-nodes-base.respondToWebhook", "typeVersion": 1.1, "position": [720, 300]},
    {"parameters": {"width": 620, "height": 300, "content":
        "## لوحة المتابعة (عرض فقط) · Read-only dashboard\n"
        "1. **Open dashboard**: create a *Basic Auth* credential (any user name and password you choose) and pick it. Anyone with the link also needs this password.\n"
        "2. **Read tracker data**: pick the *Legal tracker DB* Postgres credential.\n"
        "3. Save, then **Publish / activate** the workflow.\n"
        "4. Open the **Production URL** shown in *Open dashboard* in your browser.\n\n"
        "Confidential projects and emails about them are never shown. Nothing is changed in the database."},
     "id": nid('note'), "name": "Notes", "type": "n8n-nodes-base.stickyNote", "typeVersion": 1, "position": [0, 0]},
]
conn = {"Open dashboard": {"main": [[{"node": "Read tracker data", "type": "main", "index": 0}]]},
        "Read tracker data": {"main": [[{"node": "Build page", "type": "main", "index": 0}]]},
        "Build page": {"main": [[{"node": "Send page", "type": "main", "index": 0}]]}}
wf = {"name": "Legal tracker · dashboard (read-only)", "nodes": nodes, "connections": conn, "settings": {"executionOrder": "v1"}, "pinData": {}}
(root / 'dashboard.workflow.json').write_text(json.dumps(wf, ensure_ascii=False, indent=2) + '\n')
print('wrote dashboard.workflow.json')
