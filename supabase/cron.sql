-- تشغيل جامع الأخبار كل دقيقة من قلب Supabase (pg_cron + pg_net)
create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.unschedule('ween-collect') where exists (select 1 from cron.job where jobname = 'ween-collect');
select cron.schedule('ween-collect', '* * * * *', $$
  select net.http_post(
    url := 'https://dpvzzkhbsicbkjaazjjd.supabase.co/functions/v1/collect',
    headers := '{"Content-Type": "application/json"}'::jsonb,
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
$$);
