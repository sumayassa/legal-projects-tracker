-- Stops with a clear message when this database misses the latest upgrade (instead of a "column does not exist" error later).
DO $$
DECLARE missing text;
BEGIN
  SELECT string_agg(x, ', ') INTO missing FROM (
    SELECT format('%s.%s', t, c) AS x FROM (VALUES ('InboundEmail', 'recipients'), ('InboundEmail', 'webLink'), ('InboundEmail', 'attachments'),
      ('InboundEmail', 'chain'), ('InboundEmail', 'readCheck'), ('InboundEmail', 'attachmentText'), ('InboundEmail', 'pdfReview'), ('TeamMember', 'aliases')) v(t, c)
    WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = t AND column_name = c)
    UNION ALL
    SELECT f || '()' FROM unnest(ARRAY['tracker_full_read_requests', 'tracker_merge_rounds', 'tracker_pdf_decision', 'tracker_set_project_status']) f
    WHERE NOT EXISTS (SELECT 1 FROM pg_proc WHERE proname = f)) m;
  IF missing IS NOT NULL THEN
    RAISE EXCEPTION 'The tracker database "%" needs the 24 Nov 2026 upgrade (missing: %). Run upgrade-2026-11-24-email-reading.workflow.json with this same Postgres credential, then run this workflow again. / قاعدة البيانات تحتاج ترقية 24 نوفمبر.', current_database(), missing;
  END IF;
END $$;
