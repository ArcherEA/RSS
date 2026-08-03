-- Schedule refresh-feeds every 30 minutes via pg_cron + pg_net.
-- __CRON_SECRET__ is substituted by scripts/migrate.mjs from the repo .env.

create extension if not exists pg_cron;
create extension if not exists pg_net;

do $$
begin
  perform cron.unschedule('refresh-feeds');
exception when others then
  null; -- job didn't exist yet
end $$;

select cron.schedule(
  'refresh-feeds',
  '*/30 * * * *',
  $cron$
  select net.http_post(
    url := 'http://kong:8000/functions/v1/refresh-feeds',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', '__CRON_SECRET__'
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
  $cron$
);
