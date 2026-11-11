-- Read-only diagnostic for the tracker database. Changes nothing. Returns one row of JSON.
SELECT jsonb_build_object(
  'database', current_database(),
  'user', current_user,
  'server_version', current_setting('server_version'),
  'encoding', pg_encoding_to_char((SELECT encoding FROM pg_database WHERE datname = current_database())),
  'timezone', current_setting('TimeZone'),
  'is_superuser', (SELECT rolsuper FROM pg_roles WHERE rolname = current_user),
  'can_create_db', (SELECT rolcreatedb FROM pg_roles WHERE rolname = current_user),
  'schemas', (SELECT jsonb_agg(nspname ORDER BY nspname) FROM pg_namespace WHERE nspname NOT LIKE 'pg\_%' AND nspname <> 'information_schema'),
  'looks_like_n8n_own_db', to_regclass('public.workflow_entity') IS NOT NULL OR to_regclass('public.execution_entity') IS NOT NULL,
  'tracker_tables_present', to_regclass('public."Project"') IS NOT NULL,
  'tracker_functions', (SELECT jsonb_agg(proname ORDER BY proname) FROM pg_proc WHERE proname IN ('tracker_agent_context', 'tracker_ingest_email')),
  'migrations', CASE WHEN to_regclass('public._prisma_migrations') IS NULL THEN NULL ELSE
    (xpath('/row/m/text()', query_to_xml('SELECT string_agg(migration_name, '','' ORDER BY migration_name) AS m FROM _prisma_migrations WHERE finished_at IS NOT NULL', false, true, '')))[1]::text END,
  'public_tables', COALESCE((SELECT jsonb_object_agg(t.tablename,
      (xpath('/row/c/text()', query_to_xml(format('SELECT count(*) AS c FROM %I.%I', t.schemaname, t.tablename), false, true, '')))[1]::text::bigint)
    FROM (SELECT schemaname, tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename LIMIT 120) t), '{}'::jsonb),
  'agent_user', CASE WHEN to_regclass('public."User"') IS NULL THEN NULL ELSE
    (xpath('/row/n/text()', query_to_xml('SELECT count(*) AS n FROM "User" WHERE email = ''agent@system.local''', false, true, '')))[1]::text::int END,
  'checked_at', now()
) AS diagnostic;
