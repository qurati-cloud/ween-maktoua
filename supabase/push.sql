-- الإشعارات: اشتراكات الناس + سجل الإشعارات المبعوتة
create table if not exists push_subs (
  endpoint   text primary key,
  p256dh     text not null,
  auth       text not null,
  regions    text[] not null default '{all}',
  created_at timestamptz not null default now()
);
create table if not exists push_sent (
  report_id uuid primary key,
  sent_at   timestamptz not null default now()
);
alter table push_subs enable row level security;
alter table push_sent enable row level security;

create or replace function save_push(p_endpoint text, p_p256dh text, p_auth text, p_regions text[])
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_endpoint is null or p_endpoint !~ '^https://' or char_length(p_endpoint) > 1000 then raise exception 'bad endpoint'; end if;
  insert into push_subs(endpoint, p256dh, auth, regions)
  values (p_endpoint, p_p256dh, p_auth, coalesce(nullif(p_regions, '{}'), '{all}'))
  on conflict (endpoint) do update set p256dh = excluded.p256dh, auth = excluded.auth, regions = excluded.regions;
end $$;

create or replace function delete_push(p_endpoint text)
returns void language sql security definer set search_path = public as $$
  delete from push_subs where endpoint = p_endpoint;
$$;

grant execute on function save_push, delete_push to anon, authenticated;

-- تشغيل مرسل الإشعارات كل دقيقة
select cron.unschedule('ween-notify') where exists (select 1 from cron.job where jobname = 'ween-notify');
select cron.schedule('ween-notify', '* * * * *', $$
  select net.http_post(
    url := 'https://dpvzzkhbsicbkjaazjjd.supabase.co/functions/v1/notify',
    headers := '{"Content-Type": "application/json"}'::jsonb,
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
$$);
