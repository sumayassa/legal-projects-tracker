# n8n workflows

## mailbox-ingestion.workflow.json · قراءة البريد وتحديث المشاريع

Built and tested on n8n 2.27.5. To change it, edit `tools/build-mailbox-workflow.py` and run `python3 n8n/tools/build-mailbox-workflow.py`.

```
Every 10 minutes → Config → sign → Get prompt and lists (tracker)
  → Read unread emails (Graph) → One item per email → Build model request
  → Ask DeepSeek (SGLang) → Prepare tracker update → sign → Send to tracker → Mark email as read
```

### Import

In n8n: **Workflows → Create workflow**, then paste the file's contents onto the canvas (Ctrl+V), or use **⋯ → Import from file**.

### Set up

1. **Tracker**: set `AGENT_WEBHOOK_SECRET` in the backend `.env` to a long random value (`openssl rand -hex 32`) and restart the API.
2. **Config** node:
   - `backendUrl`: the tracker API address, for example `https://legal-tracker.example.gov.ae` (no trailing slash; n8n must reach it).
   - `agentSecret`: the same value as `AGENT_WEBHOOK_SECRET`.
   - `mailbox`: `me` when the Outlook credential is signed in as the tracker mailbox; `users/legal-tracker@yourdomain.gov.ae` for a shared mailbox.
   - `folder`: `inbox`, or a folder id.
   - `llmUrl`: your SGLang address ending in `/v1/chat/completions`.
   - `llmModel`: `deepseek-ai/DeepSeek-V4.1-Flash-101`.
   - `batchSize`: emails per run (default 10).
3. **Read unread emails** and **Mark email as read**: choose a *Microsoft Outlook OAuth2 API* credential. It needs `Mail.ReadWrite` (and `Mail.ReadWrite.Shared` for a shared mailbox).
4. **Ask DeepSeek**: choose a *Header Auth* credential with name `Authorization` and value `Bearer <key>`, or set Authentication to *None* if SGLang has no key.
5. Click **Execute workflow** once and check the tracker (`/api/review`, the project list), then **Activate**.

### Behaviour

- Failed steps leave the email unread, so the next run retries it. The tracker records each message id once, so a retry never creates a duplicate.
- The tracker decides what to apply. Low confidence, an unknown entity or type, a reference that does not exist, or a possibly confidential new project all go to the review queue.
- If the model's answer is not valid JSON, the email is still sent with the error and appears in the review queue as FAILED.
- The secret sits in the Config node. Restrict who can open this workflow in n8n.
