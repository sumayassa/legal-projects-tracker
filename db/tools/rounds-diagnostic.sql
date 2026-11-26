-- Read-only: how each email's chain was read into rounds (one row per message of each chain), newest emails first.
-- Shows the date and role the reader gave every message, the rounds read from that email, and the project's saved rounds.
SELECT COALESCE(p.ref, '—') AS project, e.id AS email, left(e.subject, 70) AS subject, e.status::text AS status,
       (m->>'n')::int AS msg, jsonb_array_length(e.chain) AS of_msgs, m->>'date' AS date, m->>'role' AS role,
       (SELECT string_agg(COALESCE(NULLIF(x->>'address', ''), x->>'name'), ', ') FROM jsonb_array_elements(m->'from') x) AS "from",
       left((SELECT string_agg(COALESCE(NULLIF(x->>'address', ''), x->>'name'), ', ') FROM jsonb_array_elements(m->'to') x), 80) AS "to",
       CASE WHEN (m->>'n')::int = 1 THEN (SELECT string_agg(format('%s→%s', r->>'receivedAt', COALESCE(r->>'repliedAt', '…')), ' ; ')
                                         FROM jsonb_array_elements(COALESCE(e.extraction->'update'->'rounds', '[]')) r) END AS rounds_read_from_email,
       CASE WHEN (m->>'n')::int = 1 THEN (SELECT string_agg(format('%s: %s→%s', r.number, r."receivedAt", COALESCE(r."repliedAt"::text, '…')), ' ; ' ORDER BY r.number)
                                         FROM "Round" r WHERE r."projectId" = e."projectId") END AS project_rounds_saved
FROM "InboundEmail" e
LEFT JOIN "Project" p ON p.id = e."projectId"
CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(e.chain) = 'array' THEN e.chain ELSE '[]'::jsonb END) m
ORDER BY e."receivedAt" DESC, e.id, (m->>'n')::int
LIMIT 300;
