-- v5: إعدادات الموقع القابلة للتعديل من لوحة الأدمن (روابط التواصل، الإعلان، العبارات)
create table if not exists site_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);
alter table site_settings enable row level security;
drop policy if exists site_settings_read on site_settings;
create policy site_settings_read on site_settings for select to anon, authenticated using (true);
grant select on site_settings to anon, authenticated;

create or replace function admin_set_setting(p_secret text, p_key text, p_value jsonb)
returns void language plpgsql security definer set search_path = public, extensions as $$
begin
  if not is_admin(p_secret) then raise exception 'unauthorized'; end if;
  if p_key not in ('social', 'ad', 'texts', 'ads_whatsapp') then raise exception 'bad key'; end if;
  insert into site_settings(key, value, updated_at) values (p_key, p_value, now())
  on conflict (key) do update set value = excluded.value, updated_at = now();
end $$;
grant execute on function admin_set_setting(text, text, jsonb) to anon, authenticated;
