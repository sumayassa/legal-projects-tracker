-- Saves a decision from the review page, or a team change («فريق العمل» page and the project page). 'restore' undoes a dismissal made in the last 15 minutes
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
  -- Team page: add or edit a member.
  WHEN $2::text = 'member' THEN tracker_save_team_member(NULLIF($3::jsonb->>'id', '')::int, $3::jsonb->>'name', $3::jsonb->>'email', $3::jsonb->>'unit',
                                  COALESCE(($3::jsonb->>'lead')::boolean, false), COALESCE(($3::jsonb->>'active')::boolean, true),
                                  ARRAY(SELECT jsonb_array_elements_text(COALESCE($3::jsonb->'aliases', '[]'::jsonb))))
  -- Project page: set the team. Confidential projects are not on this dashboard, so they cannot be changed here.
  WHEN $2::text = 'team' THEN CASE WHEN EXISTS (SELECT 1 FROM "Project" WHERE id = $1::int AND NOT confidential)
                                   THEN tracker_set_project_team($1::int, ARRAY(SELECT jsonb_array_elements_text(COALESCE($3::jsonb->'members', '[]'::jsonb))::int),
                                                                 NULLIF($3::jsonb->>'lead', '')::int, $5::text)
                                   ELSE jsonb_build_object('ok', false, 'error', 'المشروع غير موجود') END
  WHEN $2::text = 'none' THEN jsonb_build_object('id', $1::int, 'status', 'INVALID', 'reason', COALESCE(NULLIF($6::text, ''), 'لم يُحدَّد الإجراء'))
  ELSE tracker_review_email($1::int, $2::text, $3::jsonb, $4::boolean, $5::text)
END AS result;
