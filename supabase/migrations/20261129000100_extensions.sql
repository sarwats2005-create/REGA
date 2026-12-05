-- Rêga Bus · 0001 · extensions
-- PostGIS stores home and bus locations. pg_cron (clean-up jobs) is added in Phase 6.
create extension if not exists postgis with schema extensions;
create extension if not exists pgcrypto with schema extensions;
