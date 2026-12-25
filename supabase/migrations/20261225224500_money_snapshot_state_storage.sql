create table if not exists public.money_snapshot_state (
  singleton smallint primary key default 1 check (singleton = 1),
  schema_version integer not null default 1 check (schema_version > 0),
  payload jsonb not null,
  generated_at timestamptz not null,
  updated_at timestamptz not null default now(),
  constraint money_snapshot_state_payload_object check (jsonb_typeof(payload) = 'object')
);

alter table public.money_snapshot_state enable row level security;
revoke all on table public.money_snapshot_state from anon, authenticated;
grant select, insert, update, delete on table public.money_snapshot_state to service_role;

comment on table public.money_snapshot_state is
  'Canonical full MONEY snapshot during the staged migration from committed JSON to Supabase-backed runtime data. Service-role only.';
comment on column public.money_snapshot_state.payload is
  'Validated MONEY Snapshot JSON, preserving the current application contract until normalized ingestion is fully equivalent.';
