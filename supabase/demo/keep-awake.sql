-- Keeps the free demo server awake. Not a migration: run it once by hand on
-- the demo project, and never on a paid one.
--
-- Render's free server sleeps after 15 quiet minutes and takes about a minute
-- to wake. This calls the health check every 10 minutes from 5:30 am to
-- 11:30 pm in India (pg_cron counts in UTC). That is at most 558 of the 750
-- free hours a month. The address is public and no secret is sent.
--
-- To stop: select cron.unschedule('keep-demo-awake'), cron.unschedule('tidy-cron-history');

create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule('keep-demo-awake', '*/10 0-17 * * *',
  $$select net.http_get('https://edunova-api-5sio.onrender.com/health', timeout_milliseconds := 60000)$$);

-- pg_cron keeps a line for every run, for ever.
select cron.schedule('tidy-cron-history', '5 18 * * 0',
  $$delete from cron.job_run_details where end_time < now() - interval '7 days'$$);
