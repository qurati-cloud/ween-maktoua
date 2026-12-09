-- سجل المنشورات يلي انبعتت عالتلغرام والفيسبوك (لحتى ما يتكرر)
create table if not exists social_sent (
  key     text primary key,      -- c-<report id> للقطع، o-<report id> للفتح
  sent_at timestamptz not null default now()
);
alter table social_sent enable row level security;
