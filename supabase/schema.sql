-- وين مقطوعة؟ — قاعدة البيانات (Supabase / Postgres)
-- انسخ هالملف كلّه والصقه بـ Supabase → SQL Editor → Run
-- بعدين غيّر كلمة سر الأدمن بآخر الملف.

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

-- ========== الجداول ==========

create table if not exists reports (
  id          uuid primary key default gen_random_uuid(),
  lat         double precision not null check (lat between 33.0 and 34.8),
  lng         double precision not null check (lng between 35.0 and 36.7),
  place       text check (char_length(place) <= 120),
  note        text check (char_length(note) <= 200),
  source      text not null default 'user' check (source in ('user','news','admin')),
  source_ref  text,               -- مصدر الخبر (للأدمن بس، ما بينعرض)
  device_id   text,
  hidden      boolean not null default false,
  created_at  timestamptz not null default now()
);
create index if not exists reports_created_idx on reports (created_at desc);
create unique index if not exists reports_source_ref_idx on reports (source_ref) where source_ref is not null;

create table if not exists votes (
  report_id   uuid not null references reports(id) on delete cascade,
  device_id   text not null,
  value       text not null check (value in ('closed','open')),
  created_at  timestamptz not null default now(),
  primary key (report_id, device_id)
);
create index if not exists votes_report_idx on votes (report_id, created_at desc);

create table if not exists events (
  id          bigserial primary key,
  device_id   text not null,
  kind        text not null check (kind in ('visit','install','ad_view','ad_click','report','vote')),
  region      text,
  created_at  timestamptz not null default now()
);
create index if not exists events_kind_time_idx on events (kind, created_at desc);

create table if not exists app_secrets (
  name  text primary key,
  value text not null
);

-- ========== الحماية (RLS) ==========
-- الزوار بيقروا بس عن طريق الـ view والدوال. ما في كتابة مباشرة.

alter table reports     enable row level security;
alter table votes       enable row level security;
alter table events      enable row level security;
alter table app_secrets enable row level security;

-- ========== العرض العام ==========
-- كل نقطة مع عدد "مقطوع" و"مفتوح" وآخر كبسة. بيرجع بس آخر 12 ساعة.

create or replace view live_reports
with (security_invoker = false) as
select
  r.id, r.lat, r.lng, r.place, r.note, r.source, r.created_at,
  coalesce(sum(case when v.value = 'closed' then 1 else 0 end), 0)::int as closed_count,
  coalesce(sum(case when v.value = 'open'   then 1 else 0 end), 0)::int as open_count,
  (select v2.value from votes v2 where v2.report_id = r.id order by v2.created_at desc limit 1) as last_value,
  greatest(r.created_at, max(v.created_at)) as last_activity
from reports r
left join votes v on v.report_id = r.id
where not r.hidden
  and r.created_at > now() - interval '12 hours'
group by r.id;

grant select on live_reports to anon, authenticated;

-- ========== الدوال ==========

-- بلاغ جديد من المستخدم (حد: 5 بلاغات بالساعة لكل جهاز)
create or replace function create_report(p_lat double precision, p_lng double precision,
                                         p_place text, p_note text, p_device text)
returns uuid language plpgsql security definer set search_path = public, extensions as $$
declare new_id uuid; recent int; near_id uuid;
begin
  if p_device is null or char_length(p_device) < 8 then raise exception 'bad device'; end if;
  select count(*) into recent from reports
   where device_id = p_device and created_at > now() - interval '1 hour';
  if recent >= 5 then raise exception 'rate_limited'; end if;

  -- إذا في نقطة قريبة (حوالي 300 متر) من آخر 6 ساعات، منعتبرها نفس القطع ومنزيد صوت
  select id into near_id from reports
   where not hidden and created_at > now() - interval '6 hours'
     and abs(lat - p_lat) < 0.003 and abs(lng - p_lng) < 0.0035
   order by created_at desc limit 1;

  if near_id is not null then
    insert into votes(report_id, device_id, value) values (near_id, p_device, 'closed')
      on conflict (report_id, device_id) do update set value = 'closed', created_at = now();
    insert into events(device_id, kind) values (p_device, 'report');
    return near_id;
  end if;

  insert into reports(lat, lng, place, note, source, device_id)
  values (p_lat, p_lng, nullif(trim(p_place), ''), nullif(trim(p_note), ''), 'user', p_device)
  returning id into new_id;
  insert into votes(report_id, device_id, value) values (new_id, p_device, 'closed');
  insert into events(device_id, kind) values (p_device, 'report');
  return new_id;
end $$;

-- كبسة "مقطوع" أو "مفتوح" (كبسة وحدة لكل جهاز، الجديدة بتلغي القديمة)
create or replace function cast_vote(p_report uuid, p_value text, p_device text)
returns void language plpgsql security definer set search_path = public, extensions as $$
begin
  if p_value not in ('closed','open') then raise exception 'bad value'; end if;
  if p_device is null or char_length(p_device) < 8 then raise exception 'bad device'; end if;
  insert into votes(report_id, device_id, value) values (p_report, p_device, p_value)
    on conflict (report_id, device_id) do update set value = excluded.value, created_at = now();
  insert into events(device_id, kind) values (p_device, 'vote');
end $$;

-- تسجيل زيارة / تثبيت / مشاهدة إعلان / كبسة إعلان
create or replace function log_event(p_kind text, p_device text, p_region text default null)
returns void language plpgsql security definer set search_path = public, extensions as $$
begin
  if p_kind not in ('visit','install','ad_view','ad_click') then return; end if;
  if p_device is null or char_length(p_device) < 8 then return; end if;
  -- زيارة وحدة بالساعة لكل جهاز بتكفي
  if p_kind = 'visit' and exists (select 1 from events where device_id = p_device and kind = 'visit'
                                  and created_at > now() - interval '1 hour') then return; end if;
  insert into events(device_id, kind, region) values (p_device, p_kind, left(p_region, 40));
end $$;

-- ========== دوال الأدمن (بكلمة سر) ==========

create or replace function is_admin(p_secret text) returns boolean
language sql security definer set search_path = public, extensions as $$
  select exists (select 1 from app_secrets where name = 'admin' and value = extensions.crypt(p_secret, value));
$$;

create or replace function admin_stats(p_secret text)
returns json language plpgsql security definer set search_path = public, extensions as $$
declare result json;
begin
  if not is_admin(p_secret) then raise exception 'unauthorized'; end if;
  select json_build_object(
    'users_today',   (select count(distinct device_id) from events where created_at > now() - interval '1 day'),
    'users_week',    (select count(distinct device_id) from events where created_at > now() - interval '7 days'),
    'users_month',   (select count(distinct device_id) from events where created_at > now() - interval '30 days'),
    'installs',      (select count(distinct device_id) from events where kind = 'install'),
    'reports_today', (select count(*) from events where kind = 'report' and created_at > now() - interval '1 day'),
    'votes_today',   (select count(*) from events where kind = 'vote' and created_at > now() - interval '1 day'),
    'ad_views_month',  (select count(*) from events where kind = 'ad_view'  and created_at > now() - interval '30 days'),
    'ad_clicks_month', (select count(*) from events where kind = 'ad_click' and created_at > now() - interval '30 days'),
    'daily', (select coalesce(json_agg(d order by d.day), '[]'::json) from (
                select to_char(date_trunc('day', created_at at time zone 'Asia/Beirut'), 'YYYY-MM-DD') as day,
                       count(distinct device_id) as users
                from events where created_at > now() - interval '30 days'
                group by 1) d),
    'top_regions', (select coalesce(json_agg(t), '[]'::json) from (
                select region, count(distinct device_id) as users from events
                where region is not null and created_at > now() - interval '30 days'
                group by region order by 2 desc limit 10) t)
  ) into result;
  return result;
end $$;

create or replace function admin_reports(p_secret text)
returns setof reports language plpgsql security definer set search_path = public, extensions as $$
begin
  if not is_admin(p_secret) then raise exception 'unauthorized'; end if;
  return query select * from reports where created_at > now() - interval '24 hours' order by created_at desc;
end $$;

create or replace function admin_set_hidden(p_secret text, p_report uuid, p_hidden boolean)
returns void language plpgsql security definer set search_path = public, extensions as $$
begin
  if not is_admin(p_secret) then raise exception 'unauthorized'; end if;
  update reports set hidden = p_hidden where id = p_report;
end $$;

create or replace function admin_add_report(p_secret text, p_lat double precision, p_lng double precision, p_place text)
returns uuid language plpgsql security definer set search_path = public, extensions as $$
declare new_id uuid;
begin
  if not is_admin(p_secret) then raise exception 'unauthorized'; end if;
  insert into reports(lat, lng, place, source) values (p_lat, p_lng, p_place, 'admin') returning id into new_id;
  insert into votes(report_id, device_id, value) values (new_id, 'admin-00000000', 'closed');
  return new_id;
end $$;

grant execute on function create_report, cast_vote, log_event, admin_stats, admin_reports,
                         admin_set_hidden, admin_add_report to anon, authenticated;
revoke execute on function is_admin from public, anon, authenticated;

-- ========== كلمة سر الأدمن ==========
-- غيّر 'CHANGE-ME' لكلمة سر قوية قبل ما تكبس Run
insert into app_secrets(name, value) values ('admin', extensions.crypt('CHANGE-ME', extensions.gen_salt('bf')))
on conflict (name) do update set value = excluded.value;
