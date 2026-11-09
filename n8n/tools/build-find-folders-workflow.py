"""Builds find-mail-folders.workflow.json: lists the mailbox folders and their ids (top level and under Inbox)."""
import json, uuid, pathlib
def nid(s): return str(uuid.uuid5(uuid.NAMESPACE_URL, 'find-folders/' + s))
SEL = 'id,displayName,unreadItemCount,totalItemCount'
def http(name, path, pos):
    return {"parameters": {"method": "GET", "url": "https://graph.microsoft.com/v1.0/me/" + path,
        "authentication": "predefinedCredentialType", "nodeCredentialType": "microsoftOutlookOAuth2Api",
        "sendQuery": True, "queryParameters": {"parameters": [{"name": "$top", "value": "100"}, {"name": "$select", "value": SEL}]},
        "options": {}}, "id": nid(name), "name": name, "type": "n8n-nodes-base.httpRequest", "typeVersion": 4.2, "position": pos}
def split(name, pos):
    return {"parameters": {"fieldToSplitOut": "value", "options": {}}, "id": nid(name), "name": name,
            "type": "n8n-nodes-base.splitOut", "typeVersion": 1, "position": pos}
nodes = [
    {"parameters": {}, "id": nid('t'), "name": "Run", "type": "n8n-nodes-base.manualTrigger", "typeVersion": 1, "position": [0, 300]},
    http("Top-level folders", "mailFolders", [240, 200]), split("List top-level", [480, 200]),
    http("Folders under Inbox", "mailFolders/inbox/childFolders", [240, 420]), split("List under Inbox", [480, 420]),
]
conn = {"Run": {"main": [[{"node": "Top-level folders", "type": "main", "index": 0}, {"node": "Folders under Inbox", "type": "main", "index": 0}]]},
        "Top-level folders": {"main": [[{"node": "List top-level", "type": "main", "index": 0}]]},
        "Folders under Inbox": {"main": [[{"node": "List under Inbox", "type": "main", "index": 0}]]}}
wf = {"name": "Legal tracker: find mail folder ids", "nodes": nodes, "connections": conn, "settings": {"executionOrder": "v1"}, "pinData": {}}
pathlib.Path(__file__).resolve().parent.parent.joinpath('find-mail-folders.workflow.json').write_text(json.dumps(wf, ensure_ascii=False, indent=2) + '\n')
