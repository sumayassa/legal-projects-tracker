// Reads the email's files. Word, PowerPoint, Excel and text files are read here; PDFs go on to «Read PDF text»
// (first pages only, unless a full read was asked for). Each file becomes one item with its read status.
const cfg = $('Config').first().json;
const m = $('Loop over emails').first().json;
const previewPages = Math.max(1, Number(cfg.pdfPreviewPages) || 2);
const maxBytes = (Number(cfg.maxAttachmentMB) || 25) * 1048576;
const list = $('Read attachment files').first().json.value ?? [];
const out = [];
for (const a of list) {
  const odata = String(a['@odata.type'] ?? '#microsoft.graph.fileAttachment');
  if (a.isInline || /itemAttachment/i.test(odata)) continue; // signature images; attached emails are read separately
  const name = String(a.name ?? 'ملف'), contentType = String(a.contentType ?? ''), size = Number(a.size) || 0;
  const kind = /referenceAttachment/i.test(odata) ? 'link' : fileKind(name, contentType);
  const j = { name, contentType, size, kind, read: null, text: '', letterhead: '', pages: null, pagesRead: null, note: '' };
  if (kind === 'link') { j.read = 'UNSUPPORTED'; j.note = 'رابط لملف سحابي، لا يُنزَّل'; out.push({ json: j }); continue; }
  if (size > maxBytes) { j.read = 'TOO_LARGE'; out.push({ json: j }); continue; }
  if (['image', 'doc', 'other'].includes(kind)) { j.read = kind === 'image' ? 'IMAGE' : 'UNSUPPORTED'; out.push({ json: j }); continue; }
  if (!a.contentBytes) { j.read = 'FAILED'; j.note = 'لم يُنزَّل محتوى الملف من Outlook'; out.push({ json: j }); continue; }
  if (kind === 'pdf') {
    j.pageLimit = m._fullRead ? 100000 : previewPages;
    out.push({ json: j, binary: { data: { data: a.contentBytes, mimeType: 'application/pdf', fileName: name } } });
    continue;
  }
  try {
    const bytes = b64bytes(a.contentBytes);
    if (kind === 'text') j.text = cleanText(utf8(bytes));
    else if (kind === 'html') j.text = cleanText(utf8(bytes).replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' '));
    else { const r = officeText(bytes, kind); j.text = r.text; j.letterhead = r.letterhead || r.text.slice(0, 400); }
    j.read = j.text.trim() ? 'FULL' : 'EMPTY';
    if (!j.letterhead) j.letterhead = j.text.slice(0, 400);
  } catch (e) { j.read = 'FAILED'; j.note = String(e.message ?? e).slice(0, 200); }
  out.push({ json: j });
}
return out.length ? out : [{ json: { none: true } }];
