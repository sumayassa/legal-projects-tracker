"""Generates n8n/mailbox-ingestion.workflow.json. Edit here, then run: python3 n8n/tools/build-mailbox-workflow.py"""
import json, pathlib, uuid

NS = uuid.UUID('6f1c1d2e-0000-4000-8000-000000000001')
def nid(name): return str(uuid.uuid5(NS, name))

CFG = "$('Config').first().json"

def http(name, pos, method, url, extra):
    # One request per second and retries, so Microsoft Graph does not refuse bursts ("too many requests").
    p = {"method": method, "url": url, "options": {"timeout": 120000, "batching": {"batch": {"batchSize": 1, "batchInterval": 1000}}}}
    p.update(extra)
    return {"parameters": p, "id": nid(name), "name": name, "type": "n8n-nodes-base.httpRequest", "typeVersion": 4.2, "position": pos,
            "retryOnFail": True, "maxTries": 4, "waitBetweenTries": 5000}

def code(name, pos, js, mode="runOnceForEachItem"):
    return {"parameters": {"mode": mode, "jsCode": js}, "id": nid(name), "name": name, "type": "n8n-nodes-base.code", "typeVersion": 2, "position": pos}

def hmac(name, pos, value):
    return {"parameters": {"action": "hmac", "type": "SHA256", "value": value, "dataPropertyName": "signature",
                           "secret": "={{ " + CFG + ".agentSecret }}", "encoding": "hex"},
            "id": nid(name), "name": name, "type": "n8n-nodes-base.crypto", "typeVersion": 1, "position": pos}

def headers(*pairs):
    return {"sendHeaders": True, "headerParameters": {"parameters": [{"name": k, "value": v} for k, v in pairs]}}

GRAPH_AUTH = {"authentication": "predefinedCredentialType", "nodeCredentialType": "microsoftOutlookOAuth2Api"}

config_values = [
    ("backendUrl", "https://legal-tracker.example.gov.ae", "Tracker API address, no trailing slash"),
    ("agentSecret", "PASTE-AGENT_WEBHOOK_SECRET-HERE", ""),
    ("graphUrl", "https://graph.microsoft.com/v1.0", ""),
    ("mailbox", "me", ""),
    ("folder", "inbox", ""),
    ("batchSize", "10", ""),
    ("llmModel", "deepseek-ai/DeepSeek-V4.1-Flash", ""),
]

nodes = [
    {"parameters": {"rule": {"interval": [{"field": "minutes", "minutesInterval": 10}]}},
     "id": nid("Every 10 minutes"), "name": "Every 10 minutes", "type": "n8n-nodes-base.scheduleTrigger", "typeVersion": 1.2, "position": [0, 300]},
    {"parameters": {"mode": "manual", "assignments": {"assignments": [
        {"id": nid("cfg-" + k), "name": k, "value": v, "type": "string"} for k, v, _ in config_values]}, "options": {}},
     "id": nid("Config"), "name": "Config", "type": "n8n-nodes-base.set", "typeVersion": 3.4, "position": [220, 300]},
    code("Context timestamp", [440, 300], "return [{ json: { ts: String(Math.floor(Date.now() / 1000)) } }];", mode="runOnceForAllItems"),
    hmac("Sign context request", [660, 300], "={{ $json.ts }}."),
    http("Get prompt and lists", [880, 300], "GET", "={{ " + CFG + ".backendUrl }}/api/agent/context",
         headers(("x-agent-timestamp", "={{ $json.ts }}"), ("x-agent-signature", "={{ $json.signature }}"))),
    http("Read unread emails", [1100, 300], "GET",
         "={{ " + CFG + ".graphUrl }}/{{ " + CFG + ".mailbox }}/mailFolders/{{ " + CFG + ".folder }}/messages",
         {**GRAPH_AUTH, "sendQuery": True, "queryParameters": {"parameters": [
             {"name": "$filter", "value": "isRead eq false"},
             {"name": "$top", "value": "={{ " + CFG + ".batchSize }}"},
             {"name": "$orderby", "value": "receivedDateTime asc"},
             {"name": "$select", "value": "id,subject,from,toRecipients,ccRecipients,receivedDateTime,body,hasAttachments,webLink"}]},
          **headers(("Prefer", 'outlook.body-content-type="text"'))}),
    {"parameters": {"fieldToSplitOut": "value", "options": {}},
     "id": nid("One item per email"), "name": "One item per email", "type": "n8n-nodes-base.splitOut", "typeVersion": 1, "position": [1320, 300]},
    http("Read attachment list", [1430, 120], "GET",
         "={{ " + CFG + ".graphUrl }}/{{ " + CFG + ".mailbox }}/messages/{{ $json.id }}/attachments",
         {**GRAPH_AUTH, "sendQuery": True, "queryParameters": {"parameters": [
             # Names and sizes only: the files stay in Outlook and open from the email's link.
             {"name": "$select", "value": "id,name,contentType,size,isInline"}]}}),
    {**http("Read attached emails", [1540, 120], "GET",
         "={{ " + CFG + ".graphUrl }}/{{ " + CFG + ".mailbox }}/messages/{{ $('One item per email').item.json.id }}/attachments",
         {**GRAPH_AUTH, "sendQuery": True, "queryParameters": {"parameters": [
             # Emails attached to the email (Outlook item attachments), with their text, so the model reads them too.
             {"name": "$select", "value": "id,name"},
             {"name": "$expand", "value": "microsoft.graph.itemattachment/item"}]},
          "sendHeaders": True, "headerParameters": {"parameters": [{"name": "Prefer", "value": 'outlook.body-content-type="text"'}]}}),
     # If Graph refuses this call, the email is still processed, just without the attached emails' text.
     "onError": "continueRegularOutput"},
    code("Build model request", [1540, 300], r"""// One request per email. The prompt and JSON schema come from the tracker (Get prompt and lists).
const ctx = $('Get prompt and lists').first().json;
const cfg = $('Config').first().json;
const m = $('One item per email').item.json;
const files = ($('Read attachment list').item.json.value ?? []).filter((a) => !a.isInline).map((a) => a.name);
// Emails attached to this one (Outlook item attachments) are read as part of it.
const strip = (s) => String(s ?? '').replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ')
  .replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n' + '\n').trim();
const attached = ($json.value ?? []).map((a) => a.item)
  .filter((it) => it && typeof it === 'object' && !/event|contact|task/i.test(String(it['@odata.type'] ?? '')))
  .map((it, i) => [`--- Attached email ${i + 1} ---`, `From: ${it.from?.emailAddress?.name ?? ''} <${it.from?.emailAddress?.address ?? ''}>`,
    `Date: ${it.sentDateTime ?? it.receivedDateTime ?? ''}`, `Subject: ${it.subject ?? ''}`, '', strip(it.body?.content).slice(0, 6000)].join('\n'));
const attachedText = attached.join('\n' + '\n').slice(0, 9000);
const user = [
  `From: ${m.from?.emailAddress?.name ?? ''} <${m.from?.emailAddress?.address ?? ''}>`,
  `Date: ${m.receivedDateTime}`,
  `Subject: ${m.subject ?? ''}`,
  `Attachments: ${files.length ? files.join(', ') : 'none'}`,
  '',
  String(m.body?.content ?? '').slice(0, attachedText ? 9000 : 12000),
  ...(attachedText ? ['', attachedText] : []),
].join('\n');
// SGLang gets plain JSON mode from the OpenAI node, so the schema is spelled out in the prompt.
const schema = ctx.responseFormat?.json_schema?.schema;
return { json: {
  system: ctx.systemPrompt + (schema ? '\n\nAnswer with one JSON object only, matching this JSON schema:\n' + JSON.stringify(schema) : ''),
  user,
  attachedText,
} };"""),
    {"parameters": {"resource": "text", "operation": "message",
      "modelId": {"__rl": True, "mode": "id", "value": "={{ " + CFG + ".llmModel }}"},
      "messages": {"values": [{"role": "system", "content": "={{ $json.system }}"}, {"content": "={{ $json.user }}"}]},
      "simplify": False, "jsonOutput": True, "options": {"temperature": 0, "maxTokens": 16384}},
     # Version 1.8 calls /chat/completions, which SGLang serves; version 2 uses the Responses API.
     "id": nid("Ask DeepSeek"), "name": "Ask DeepSeek", "type": "@n8n/n8n-nodes-langchain.openAi", "typeVersion": 1.8, "retryOnFail": True, "maxTries": 3, "waitBetweenTries": 5000, "position": [1760, 300]},
    code("Prepare tracker update", [1980, 300], r"""// Reads the model's JSON and builds the exact body that is signed and sent.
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
const body = JSON.stringify(payload);
const ts = String(Math.floor(Date.now() / 1000));
return { json: { messageId: m.id, ts, body, toSign: ts + '.' + body } };"""),
    hmac("Sign update", [2200, 300], "={{ $json.toSign }}"),
    http("Send to tracker", [2420, 300], "POST", "={{ " + CFG + ".backendUrl }}/api/agent/email-updates",
         {**headers(("x-agent-timestamp", "={{ $json.ts }}"), ("x-agent-signature", "={{ $json.signature }}")),
          "sendBody": True, "contentType": "raw", "rawContentType": "application/json", "body": "={{ $json.body }}"}),
    http("Mark email as read", [2640, 300], "PATCH",
         "={{ " + CFG + ".graphUrl }}/{{ " + CFG + ".mailbox }}/messages/{{ $('Prepare tracker update').item.json.messageId }}",
         {**GRAPH_AUTH, "sendBody": True, "specifyBody": "json", "jsonBody": "{\"isRead\": true}"}),
    {"parameters": {"width": 760, "height": 560, "content": """## متتبع المشاريع القانونية: قراءة البريد
**Setup (once)**
1. **Config** node: set `backendUrl`, `agentSecret` (same value as `AGENT_WEBHOOK_SECRET` in the tracker's .env) and `llmModel`. `mailbox` = `me` when the Outlook credential is signed in as the tracker mailbox, or `users/<address>` for a shared mailbox.
2. **Read unread emails** and **Mark email as read**: pick your Microsoft Outlook OAuth2 credential (needs Mail.ReadWrite, plus Mail.ReadWrite.Shared for a shared mailbox).
3. **Ask DeepSeek** (OpenAI node): pick an *OpenAI* credential whose **Base URL** is your SGLang address ending in `/v1` (e.g. `http://sglang.internal:30000/v1`) and whose API key is the SGLang key (any text if SGLang has none).
4. Run once with **Execute workflow**, then activate.

**What it does**: every 10 minutes it reads up to `batchSize` unread emails, asks DeepSeek to extract the update (prompt and lists come from the tracker), sends it signed to the tracker, then marks the email as read. The tracker applies confident updates and puts the rest in the review queue. If a step fails the email stays unread and is retried next run; the tracker ignores repeats."""},
     "id": nid("Notes"), "name": "Notes", "type": "n8n-nodes-base.stickyNote", "typeVersion": 1, "position": [0, -320]},
]

order = [n["name"] for n in nodes if n["type"] != "n8n-nodes-base.stickyNote"]
connections = {a: {"main": [[{"node": b, "type": "main", "index": 0}]]} for a, b in zip(order, order[1:])}

wf = {"name": "Legal tracker · mailbox ingestion", "nodes": nodes, "connections": connections,
      "settings": {"executionOrder": "v1", "saveManualExecutions": True}, "pinData": {}, "meta": {"templateCredsSetupCompleted": False}}
out = pathlib.Path(__file__).resolve().parents[1] / "mailbox-ingestion.workflow.json"
out.write_text(json.dumps(wf, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
print(out)
