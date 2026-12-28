create table if not exists public.money_push_subscriptions (
  endpoint text primary key check (char_length(endpoint) between 1 and 2048),
  p256dh text not null check (char_length(p256dh) between 40 and 200),
  auth text not null check (char_length(auth) between 16 and 200),
  reminder_minutes smallint not null default 10 check (reminder_minutes in (5, 10, 15, 30)),
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.money_push_subscriptions enable row level security;
revoke all on table public.money_push_subscriptions from anon, authenticated;
grant select, insert, update, delete on table public.money_push_subscriptions to service_role;

create table if not exists public.money_push_deliveries (
  endpoint text not null references public.money_push_subscriptions(endpoint) on delete cascade,
  event_id text not null,
  delivered_at timestamptz not null default now(),
  primary key (endpoint, event_id)
);

alter table public.money_push_deliveries enable row level security;
revoke all on table public.money_push_deliveries from anon, authenticated;
grant select, insert, update, delete on table public.money_push_deliveries to service_role;

comment on table public.money_push_subscriptions is
  'Browser Web Push endpoints; accessible only to the server service role.';
comment on table public.money_push_deliveries is
  'Idempotency ledger preventing duplicate push reminders per subscription and event.';