"""Builds error-alert.workflow.json: emails you when a tracker workflow fails (for example the model server is down).
Set it as the Error workflow of the mailbox workflow. At most one email per hour per workflow, so a long outage
does not send one every 10 minutes. Failed emails stay unread and are processed on the next run that works."""
import json, uuid, pathlib
def nid(s): return str(uuid.uuid5(uuid.NAMESPACE_URL, 'error-alert/' + s))
throttle = r"""// One alert per workflow per hour; static data is kept between production runs.
const cfg = $('Alert settings').first().json;
const store = $getWorkflowStaticData('global');
const e = $('When a workflow fails').first().json;
const wf = e.workflow?.name ?? 'workflow';
const key = 'last:' + wf;
const now = Date.now();
if (store[key] && now - store[key] < (Number(cfg.quietMinutes) || 60) * 60000) return [];
store[key] = now;
const node = e.execution?.lastNodeExecuted ?? '';
const msg = String(e.execution?.error?.message ?? 'Unknown error');
const hint = /blocked|forbidden|ECONNREFUSED|ETIMEDOUT|timeout|502|503|504|unavailable|PermissionDenied/i.test(msg) && /DeepSeek|model/i.test(node + msg)
  ? 'The AI model server is not answering. Emails stay unread and are processed automatically once it is back.'
  : 'Emails that were not processed stay unread and are tried again on the next run.';
const esc = (v) => String(v).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const html = `<div dir="rtl" style="font-family:Calibri,Arial,sans-serif;font-size:15px">
<p><b>تعذّر تشغيل سير العمل «${esc(wf)}»</b></p><p>الخطوة: ${esc(node)}<br>الخطأ: ${esc(msg)}</p>
<p dir="ltr" style="text-align:left">${esc(hint)}</p>
${e.execution?.url ? `<p><a href="${esc(e.execution.url)}">فتح التنفيذ في n8n</a></p>` : ''}
<p style="color:#666;font-size:13px">لن تصلك رسالة أخرى عن هذا السير قبل ${Number(cfg.quietMinutes) || 60} دقيقة.</p></div>`;
return [{ json: { message: { subject: `متتبع المشاريع: خطأ في «${wf}»`, body: { contentType: 'HTML', content: html },
  toRecipients: String(cfg.alertTo).split(/[;,]/).map((a) => a.trim()).filter(Boolean).map((address) => ({ emailAddress: { address } })) },
  saveToSentItems: false } }];"""
nodes = [
    {"parameters": {}, "id": nid('t'), "name": "When a workflow fails", "type": "n8n-nodes-base.errorTrigger", "typeVersion": 1, "position": [0, 300]},
    {"parameters": {"mode": "manual", "assignments": {"assignments": [
        {"id": nid('to'), "name": "alertTo", "value": "PASTE-YOUR-EMAIL", "type": "string"},
        {"id": nid('q'), "name": "quietMinutes", "value": "60", "type": "string"}]}, "options": {}},
     "id": nid('s'), "name": "Alert settings", "type": "n8n-nodes-base.set", "typeVersion": 3.4, "position": [220, 300]},
    {"parameters": {"jsCode": throttle}, "id": nid('c'), "name": "Once an hour", "type": "n8n-nodes-base.code", "typeVersion": 2, "position": [440, 300]},
    {"parameters": {"method": "POST", "url": "https://graph.microsoft.com/v1.0/me/sendMail",
        "authentication": "predefinedCredentialType", "nodeCredentialType": "microsoftOutlookOAuth2Api",
        "sendBody": True, "specifyBody": "json", "jsonBody": "={{ JSON.stringify($json) }}", "options": {}},
     "id": nid('m'), "name": "Email me", "type": "n8n-nodes-base.httpRequest", "typeVersion": 4.2, "position": [660, 300]},
    {"parameters": {"width": 520, "height": 300, "content": """## Error alert · تنبيه عند الخطأ
1. **Alert settings**: put your email in `alertTo` (several: separate with `;`).
2. **Email me**: pick your Outlook credential (needs Mail.Send).
3. Save this workflow (it does not need to be published to work as an error workflow).
4. In the mailbox workflow: **⋯ → Settings → Error workflow** → pick this one, Save.

Runs only when the mailbox workflow fails on its schedule (not for manual test runs). At most one email per hour."""},
     "id": nid('n'), "name": "Notes", "type": "n8n-nodes-base.stickyNote", "typeVersion": 1, "position": [0, -60]},
]
order = ["When a workflow fails", "Alert settings", "Once an hour", "Email me"]
conn = {a: {"main": [[{"node": b, "type": "main", "index": 0}]]} for a, b in zip(order, order[1:])}
wf = {"name": "Legal tracker · error alert", "nodes": nodes, "connections": conn, "settings": {"executionOrder": "v1"}, "pinData": {}}
pathlib.Path(__file__).resolve().parent.parent.joinpath('error-alert.workflow.json').write_text(json.dumps(wf, ensure_ascii=False, indent=2) + '\n')
print('ok')
