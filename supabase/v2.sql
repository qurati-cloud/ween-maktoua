-- وين مقطوعة؟ – تحديث 2: الاتجاه، حظر المخرّبين، أرقام عامة للمعلنين
alter table reports add column if not exists direction text check (char_length(direction) <= 60);

create table if not exists banned_devices (
  device_id  text primary key,
  banned_at  timestamptz not null default now()
);
alter table banned_devices enable row level security;

-- الـ view مع الاتجاه
drop view if exists live_reports;
create view live_reports with (security_invoker = false) as
select
  r.id, r.lat, r.lng, r.place, r.note, r.source, r.direction, r.created_at,
  coalesce(sum(case when v.value = 'closed' then 1 else 0 end), 0)::int as closed_count,
  coalesce(sum(case when v.value = 'open'   then 1 else 0 end), 0)::int as open_count,
  (select v2.value from votes v2 where v2.report_id = r.id order by v2.created_at desc limit 1) as last_value,
  greatest(r.created_at, max(v.created_at)) as last_activity
from reports r
left join votes v on v.report_id = r.id
where not r.hidden and r.created_at > now() - interval '12 hours'
group by r.id;
grant select on live_reports to anon, authenticated;

-- بلاغ جديد (مع الاتجاه + منع المحظورين)
drop function if exists create_report(double precision, double precision, text, text, text);
create or replace function create_report(p_lat double precision, p_lng double precision,
                                         p_place text, p_note text, p_device text, p_direction text default null)
returns uuid language plpgsql security definer set search_path = public, extensions as $$
declare new_id uuid; recent int; near_id uuid;
begin
  if p_device is null or char_length(p_device) < 8 then raise exception 'bad device'; end if;
  if exists (select 1 from banned_devices where device_id = p_device) then raise exception 'banned'; end if;
  select count(*) into recent from reports where device_id = p_device and created_at > now() - interval '1 hour';
  if recent >= 5 then raise exception 'rate_limited'; end if;
  select id into near_id from reports
   where not hidden and created_at > now() - interval '6 hours'
     and abs(lat - p_lat) < 0.003 and abs(lng - p_lng) < 0.0035
   order by created_at desc limit 1;
  if near_id is not null then
    insert into votes(report_id, device_id, value) values (near_id, p_device, 'closed')
      on conflict (report_id, device_id) do update set value = 'closed', created_at = now();
    if p_direction is not null then update reports set direction = coalesce(direction, nullif(trim(p_direction), '')) where id = near_id; end if;
    insert into events(device_id, kind) values (p_device, 'report');
    return near_id;
  end if;
  insert into reports(lat, lng, place, note, source, device_id, direction)
  values (p_lat, p_lng, nullif(trim(p_place), ''), nullif(trim(p_note), ''), 'user', p_device, nullif(trim(p_direction), ''))
  returning id into new_id;
  insert into votes(report_id, device_id, value) values (new_id, p_device, 'closed');
  insert into events(device_id, kind) values (p_device, 'report');
  return new_id;
end $$;

create or replace function cast_vote(p_report uuid, p_value text, p_device text)
returns void language plpgsql security definer set search_path = public, extensions as $$
begin
  if p_value not in ('closed','open') then raise exception 'bad value'; end if;
  if p_device is null or char_length(p_device) < 8 then raise exception 'bad device'; end if;
  if exists (select 1 from banned_devices where device_id = p_device) then raise exception 'banned'; end if;
  insert into votes(report_id, device_id, value) values (p_report, p_device, p_value)
    on conflict (report_id, device_id) do update set value = excluded.value, created_at = now();
  insert into events(device_id, kind) values (p_device, 'vote');
end $$;

-- حظر جهاز: بيخفي كل بلاغاتو وبيمحي أصواتو
create or replace function admin_ban(p_secret text, p_device text, p_ban boolean default true)
returns void language plpgsql security definer set search_path = public, extensions as $$
begin
  if not is_admin(p_secret) then raise exception 'unauthorized'; end if;
  if p_ban then
    insert into banned_devices(device_id) values (p_device) on conflict do nothing;
    update reports set hidden = true where device_id = p_device;
    delete from votes where device_id = p_device;
  else
    delete from banned_devices where device_id = p_device;
  end if;
end $$;

create or replace function admin_banned(p_secret text)
returns setof banned_devices language plpgsql security definer set search_path = public, extensions as $$
begin
  if not is_admin(p_secret) then raise exception 'unauthorized'; end if;
  return query select * from banned_devices order by banned_at desc;
end $$;

-- أرقام عامة لصفحة "أعلن معنا" (بلا أي تفاصيل شخصية)
create or replace function public_stats()
returns json language sql security definer set search_path = public as $$
  select json_build_object(
    'users_month', (select count(distinct device_id) from events where created_at > now() - interval '30 days'),
    'users_week',  (select count(distinct device_id) from events where created_at > now() - interval '7 days'),
    'installs',    (select count(distinct device_id) from events where kind = 'install'),
    'push_subs',   (select count(*) from push_subs),
    'reports_month', (select count(*) from reports where created_at > now() - interval '30 days')
  );
$$;

grant execute on function create_report(double precision, double precision, text, text, text, text), cast_vote, admin_ban, admin_banned, public_stats to anon, authenticated;

-- حد لعدد المناطق/الأماكن بكل اشتراك
create or replace function save_push(p_endpoint text, p_p256dh text, p_auth text, p_regions text[])
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_endpoint is null or p_endpoint !~ '^https://' or char_length(p_endpoint) > 1000 then raise exception 'bad endpoint'; end if;
  if coalesce(array_length(p_regions, 1), 0) > 20 then raise exception 'too_many'; end if;
  insert into push_subs(endpoint, p256dh, auth, regions)
  values (p_endpoint, p_p256dh, p_auth, coalesce(nullif(p_regions, '{}'), '{all}'))
  on conflict (endpoint) do update set p256dh = excluded.p256dh, auth = excluded.auth, regions = excluded.regions;
end $$;

-- صفحة "آخر أخبار الطرقات": آخر ٤٨ ساعة
drop view if exists road_news;
create view road_news with (security_invoker = false) as
select
  r.id, r.lat, r.lng, r.place, r.source, r.direction, r.created_at,
  (select v2.value from votes v2 where v2.report_id = r.id order by v2.created_at desc limit 1) as last_value,
  greatest(r.created_at, (select max(v3.created_at) from votes v3 where v3.report_id = r.id)) as last_activity
from reports r
where not r.hidden and r.created_at > now() - interval '48 hours';
grant select on road_news to anon, authenticated;
