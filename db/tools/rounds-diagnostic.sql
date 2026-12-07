-- Read-only and anonymous: how each email's chain was read into rounds, one row per message, newest emails first.
-- No subjects, names, email addresses or project references: projects and emails are numbered, and each sender or
-- recipient shows only its side: its mailbox role (OPERATIONS, DEPARTMENT_TEAM, DG_OFFICE, SECRETARIAT, ENTITY),
-- «office person» for a team member, «same domain» / «other domain» compared with LegalOperations, else «unknown».
WITH ops AS (SELECT split_part(lower(address), '@', 2) AS dom FROM "MailboxRole" WHERE role = 'OPERATIONS' LIMIT 1),
side AS (
  SELECT lower(m.address) AS a, m.role AS s FROM "MailboxRole" m
  UNION ALL SELECT lower(t.email), 'office person' FROM "TeamMember" t WHERE t.email IS NOT NULL AND lower(t.email) NOT IN (SELECT lower(address) FROM "MailboxRole")),
lbl AS (SELECT x, COALESCE((SELECT s FROM side WHERE a = lower(x->>'address') LIMIT 1),
                            CASE WHEN COALESCE(x->>'address', '') = '' THEN 'name only'
                                 WHEN split_part(lower(x->>'address'), '@', 2) = (SELECT dom FROM ops) THEN 'same domain'
                                 ELSE 'other domain' END) AS s
        FROM (SELECT DISTINCT x FROM "InboundEmail" e, jsonb_array_elements(CASE WHEN jsonb_typeof(e.chain) = 'array' THEN e.chain ELSE '[]' END) m,
                     jsonb_array_elements(COALESCE(m->'from', '[]') || COALESCE(m->'to', '[]')) x) d),
who AS (SELECT x, s FROM lbl)
SELECT CASE WHEN e."projectId" IS NULL THEN 'no project' ELSE 'P' || dense_rank() OVER (ORDER BY e."projectId" NULLS LAST) END AS project,
       'E' || dense_rank() OVER (ORDER BY e."receivedAt", e.id) AS email, e.status::text AS status,
       (m->>'n')::int AS msg, jsonb_array_length(e.chain) AS of_msgs, m->>'date' AS date, m->>'role' AS role,
       (SELECT string_agg(DISTINCT w.s, ', ') FROM jsonb_array_elements(COALESCE(m->'from', '[]')) f(v) JOIN who w ON w.x = f.v) AS from_side,
       (SELECT string_agg(DISTINCT w.s, ', ') FROM jsonb_array_elements(COALESCE(m->'to', '[]')) f(v) JOIN who w ON w.x = f.v) AS to_side,
       CASE WHEN (m->>'n')::int = 1 THEN (SELECT string_agg(format('%s→%s', r->>'receivedAt', COALESCE(r->>'repliedAt', '…')), ' ; ')
                                         FROM jsonb_array_elements(COALESCE(e.extraction->'update'->'rounds', '[]')) r) END AS rounds_read_from_email,
       CASE WHEN (m->>'n')::int = 1 THEN (SELECT string_agg(format('%s: %s→%s', r.number, r."receivedAt", COALESCE(r."repliedAt"::text, '…')), ' ; ' ORDER BY r.number)
                                         FROM "Round" r WHERE r."projectId" = e."projectId") END AS project_rounds_saved
FROM "InboundEmail" e
CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(e.chain) = 'array' THEN e.chain ELSE '[]'::jsonb END) m
ORDER BY e."receivedAt" DESC, e.id, (m->>'n')::int
LIMIT 300;
