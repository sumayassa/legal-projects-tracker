-- Saves a decision from the review page. 'restore' undoes a dismissal made in the last 15 minutes
-- (a dismissal changes only the email row); 'none' is a form that was not complete, so nothing changes.
WITH restored AS (
  UPDATE "InboundEmail" SET status = 'PENDING_REVIEW', "reviewedAt" = NULL, "finalExtraction" = NULL,
    reason = 'أُعيدت إلى المراجعة بعد التراجع عن الرفض'
  WHERE $2::text = 'restore' AND id = $1::int AND status = 'DISMISSED' AND "reviewedAt" > now() - interval '15 minutes'
  RETURNING id
)
SELECT CASE
  WHEN $2::text = 'restore' THEN CASE WHEN EXISTS (SELECT 1 FROM restored) THEN jsonb_build_object('id', $1::int, 'status', 'RESTORED')
                                 ELSE jsonb_build_object('id', $1::int, 'status', 'INVALID', 'reason', 'انتهت مدة التراجع أو عولجت الرسالة') END
  WHEN $2::text = 'none' THEN jsonb_build_object('id', $1::int, 'status', 'INVALID', 'reason', COALESCE(NULLIF($6::text, ''), 'لم يُحدَّد الإجراء'))
  ELSE tracker_review_email($1::int, $2::text, $3::jsonb, $4::boolean, $5::text)
END AS result;
