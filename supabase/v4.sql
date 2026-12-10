-- وين مقطوعة؟ – تحديث 4: زحمة السير (نوع بلاغ جديد، بيختفي بعد ساعتين)
alter table reports add column if not exists kind text not null default 'closure'
  check (kind in ('closure','jam'));

drop view if exists live_reports;
create view live_reports with (security_invoker = false) as
select
  r.id, r.lat, r.lng, r.place, r.note, r.source, r.direction, r.cause, r.kind, r.created_at,
  coalesce(sum(case when v.value = 'closed' then 1 else 0 end), 0)::int as closed_count,
  coalesce(sum(case when v.value = 'open'   then 1 else 0 end), 0)::int as open_count,
  (select v2.value from votes v2 where v2.report_id = r.id order by v2.created_at desc limit 1) as last_value,
  greatest(r.created_at, max(v.created_at)) as last_activity
from reports r
left join votes v on v.report_id = r.id
where not r.hidden and r.created_at > now() - interval '12 hours'
group by r.id;
grant select on live_reports to anon, authenticated;

drop view if exists road_news;
create view road_news with (security_invoker = false) as
select
  r.id, r.lat, r.lng, r.place, r.note, r.source, r.direction, r.cause, r.kind, r.created_at,
  (select v2.value from votes v2 where v2.report_id = r.id order by v2.created_at desc limit 1) as last_value,
  greatest(r.created_at, (select max(v3.created_at) from votes v3 where v3.report_id = r.id)) as last_activity
from reports r
where not r.hidden and r.created_at > now() - interval '48 hours';
grant select on road_news to anon, authenticated;

drop function if exists create_report(double precision, double precision, text, text, text, text, text);
create or replace function create_report(p_lat double precision, p_lng double precision,
                                         p_place text, p_note text, p_device text, p_direction text default null, p_cause text default null,
                                         p_kind text default 'closure')
returns uuid language plpgsql security definer set search_path = public, extensions as $$
declare new_id uuid; recent int; near_id uuid; k text := case when p_kind = 'jam' then 'jam' else 'closure' end;
begin
  if p_device is null or char_length(p_device) < 8 then raise exception 'bad device'; end if;
  if exists (select 1 from banned_devices where device_id = p_device) then raise exception 'banned'; end if;
  select count(*) into recent from reports where device_id = p_device and created_at > now() - interval '1 hour';
  if recent >= 5 then raise exception 'rate_limited'; end if;
  select id into near_id from reports
   where not hidden and kind = k
     and created_at > now() - (case when k = 'jam' then interval '2 hours' else interval '6 hours' end)
     and abs(lat - p_lat) < 0.003 and abs(lng - p_lng) < 0.0035
   order by created_at desc limit 1;
  if near_id is not null then
    insert into votes(report_id, device_id, value) values (near_id, p_device, 'closed')
      on conflict (report_id, device_id) do update set value = 'closed', created_at = now();
    if p_direction is not null then update reports set direction = coalesce(direction, nullif(trim(p_direction), '')) where id = near_id; end if;
    if k = 'closure' and p_cause is not null and trim(p_cause) <> '' then update reports set cause = coalesce(cause, trim(p_cause)) where id = near_id; end if;
    insert into events(device_id, kind) values (p_device, 'report');
    return near_id;
  end if;
  insert into reports(lat, lng, place, note, source, device_id, direction, cause, kind)
  values (p_lat, p_lng, nullif(trim(p_place), ''), nullif(trim(p_note), ''), 'user', p_device, nullif(trim(p_direction), ''),
          case when k = 'closure' then nullif(trim(p_cause), '') else null end, k)
  returning id into new_id;
  insert into votes(report_id, device_id, value) values (new_id, p_device, 'closed');
  insert into events(device_id, kind) values (p_device, 'report');
  return new_id;
end $$;
grant execute on function create_report(double precision, double precision, text, text, text, text, text, text) to anon, authenticated;
