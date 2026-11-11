"""Builds directory-check.workflow.json: checks what your Outlook credential may read from the Microsoft 365
directory (your profile, other users' department and job title, managers), to see whether team members and
department heads could be filled from it. Read-only; failures are shown, not raised."""
import json, uuid, pathlib
def nid(s): return str(uuid.uuid5(uuid.NAMESPACE_URL, 'directory-check/' + s))
G = "https://graph.microsoft.com/v1.0/"
checks = [
    ("Me", "me?$select=displayName,mail,department,jobTitle,officeLocation", "Your own profile"),
    ("My manager", "me/manager?$select=displayName,mail,department,jobTitle", "Your manager (needs User.Read.All or similar)"),
    ("My direct reports", "me/directReports?$select=displayName,mail,department,jobTitle", "People reporting to you"),
    ("Users with department", "users?$top=10&$select=displayName,mail,department,jobTitle", "Other users and their department (needs User.Read.All)"),
    ("People I work with", "me/people?$top=10&$select=displayName,scoredEmailAddresses,department,jobTitle", "Relevant people (needs People.Read)"),
]
nodes = [{"parameters": {}, "id": nid('run'), "name": "Run", "type": "n8n-nodes-base.manualTrigger", "typeVersion": 1, "position": [0, 300]}]
conn = {"Run": {"main": [[]]}}
prev = "Run"
for i, (name, path, _) in enumerate(checks):
    nodes.append({"parameters": {"method": "GET", "url": G + path, "authentication": "predefinedCredentialType",
                                 "nodeCredentialType": "microsoftOutlookOAuth2Api", "options": {}},
                  "id": nid(name), "name": name, "type": "n8n-nodes-base.httpRequest", "typeVersion": 4.2,
                  "position": [240 + 220 * i, 300], "onError": "continueRegularOutput", "alwaysOutputData": True})
    conn[prev] = {"main": [[{"node": name, "type": "main", "index": 0}]]}
    prev = name
summary = """// One row per check: did it work, and what came back.
const checks = %s;
return checks.map(([node, what]) => {
  let j = {};
  try { j = $(node).first().json ?? {}; } catch (e) { j = { error: { message: 'not run' } }; }
  const err = j.error ? (j.error.message || j.error.description || JSON.stringify(j.error)).slice(0, 200) : null;
  const rows = Array.isArray(j.value) ? j.value : (j.displayName ? [j] : []);
  return { json: {
    check: what,
    works: !err,
    error: err,
    found: rows.length,
    sample: rows.slice(0, 5).map((u) => [u.displayName, u.department, u.jobTitle].filter(Boolean).join(' · ')).join(' | '),
  } };
});""" % json.dumps([[n, w] for n, _, w in checks], ensure_ascii=False)
nodes.append({"parameters": {"mode": "runOnceForAllItems", "jsCode": summary}, "id": nid('sum'), "name": "Summary",
              "type": "n8n-nodes-base.code", "typeVersion": 2, "position": [240 + 220 * len(checks), 300]})
conn[prev] = {"main": [[{"node": "Summary", "type": "main", "index": 0}]]}
nodes.append({"parameters": {"width": 560, "height": 220, "content": """## Microsoft 365 directory check
1. On each of the 5 HTTP nodes pick your Outlook credential.
2. Click **Execute workflow**, then open **Summary** (Table view).
3. Send a screenshot: `works` = true means the tracker could read that from Microsoft 365.
Nothing is changed in Microsoft 365."""}, "id": nid('notes'), "name": "Notes", "type": "n8n-nodes-base.stickyNote", "typeVersion": 1, "position": [0, 0]})
wf = {"name": "Legal tracker: Microsoft 365 directory check", "nodes": nodes, "connections": conn, "settings": {"executionOrder": "v1"}, "pinData": {}}
pathlib.Path(__file__).resolve().parent.parent.joinpath('directory-check.workflow.json').write_text(json.dumps(wf, ensure_ascii=False, indent=2) + '\n')
print('ok')
