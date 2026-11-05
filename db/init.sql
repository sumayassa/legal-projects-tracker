-- Creates the tracker's database and its own login on an existing PostgreSQL server
-- (for example the one n8n already uses). Run once as a superuser:
--   psql -h <host> -U postgres -v app_password='<strong password>' -f db/init.sql
-- Then set DATABASE_URL=postgresql://legal_tracker:<password>@<host>:5432/legal_tracker
-- and run `npm run db:migrate && npm run db:seed` from backend/ (the Docker image does this on start).

CREATE ROLE legal_tracker LOGIN PASSWORD :'app_password';
CREATE DATABASE legal_tracker OWNER legal_tracker ENCODING 'UTF8' TEMPLATE template0;
REVOKE ALL ON DATABASE legal_tracker FROM PUBLIC;

-- Optional read-only login for n8n's chat tools and reporting (grant after the first migration):
--   CREATE ROLE legal_tracker_read LOGIN PASSWORD '<password>';
--   \c legal_tracker
--   GRANT CONNECT ON DATABASE legal_tracker TO legal_tracker_read;
--   GRANT USAGE ON SCHEMA public TO legal_tracker_read;
--   GRANT SELECT ON ALL TABLES IN SCHEMA public TO legal_tracker_read;
-- Note: confidential filtering is enforced by the API, not the database. n8n should read through
-- the API's signed endpoints (phase 3) rather than this login wherever confidential data matters.
