-- The users table compares usernames and emails without caring about capitals.
-- That column type (citext) comes from this PostgreSQL extension. Supabase and PGlite both have it.
CREATE EXTENSION IF NOT EXISTS citext;
