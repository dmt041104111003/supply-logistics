\set ON_ERROR_STOP on
\getenv app_password SPRING_DATASOURCE_PASSWORD

BEGIN;
SELECT format('CREATE ROLE inatrace LOGIN PASSWORD %L', :'app_password')
WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'inatrace')
\gexec
ALTER DATABASE inatrace OWNER TO inatrace;
ALTER SCHEMA public OWNER TO pg_database_owner;
CREATE EXTENSION IF NOT EXISTS unaccent;
CREATE EXTENSION IF NOT EXISTS pgcrypto;
COMMIT;
