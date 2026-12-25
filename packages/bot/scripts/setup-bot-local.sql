-- Local development only. Run once with psql -X -d postgres -f setup-bot-local.sql
-- Use a PostgreSQL administrator and leave autocommit enabled.
\set ON_ERROR_STOP on
DO $$
BEGIN
  IF current_database() <> 'postgres' OR inet_server_addr() IS NOT NULL
     AND NOT (inet_server_addr() <<= '127.0.0.0/8' OR inet_server_addr() = '::1') THEN
    RAISE EXCEPTION 'Connect to the local postgres maintenance database';
  END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'dinorpg_bot')
     OR EXISTS (SELECT FROM pg_database WHERE datname IN ('dinorpg_bot', 'dinorpg_bot_shadow')) THEN
    RAISE EXCEPTION 'Bot role or database already exists. Inspect before continuing.';
  END IF;
END $$;

CREATE ROLE dinorpg_bot NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE DATABASE dinorpg_bot OWNER dinorpg_bot TEMPLATE template0 ENCODING 'UTF8';
REVOKE ALL ON DATABASE dinorpg_bot FROM PUBLIC;
CREATE DATABASE dinorpg_bot_shadow OWNER dinorpg_bot TEMPLATE template0 ENCODING 'UTF8';
REVOKE ALL ON DATABASE dinorpg_bot_shadow FROM PUBLIC;

SET password_encryption = 'scram-sha-256';
\password dinorpg_bot
ALTER ROLE dinorpg_bot LOGIN;

SELECT datname, pg_get_userbyid(datdba) AS owner,
       has_database_privilege('dinorpg_bot', datname, 'CONNECT') AS bot_connect_acl
FROM pg_database WHERE datname IN ('dinorpg_bot', 'dinorpg_bot_shadow') ORDER BY datname;
