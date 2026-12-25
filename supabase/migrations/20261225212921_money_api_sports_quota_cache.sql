create schema if not exists money_internal;
revoke all on schema money_internal from public, anon, authenticated;
grant usage on schema money_internal to service_role;

create table if not exists money_internal.api_sports_daily_quota (
  quota_date date not null,
  api_host text not null check (length(api_host) between 1 and 255),
  requests_used integer not null default 0 check (requests_used >= 0),
  daily_limit integer not null default 90 check (daily_limit between 1 and 95),
  updated_at timestamptz not null default now(),
  primary key (quota_date, api_host),
  check (requests_used <= daily_limit)
);

create table if not exists money_internal.api_sports_response_cache (
  cache_date date not null,
  request_key text not null check (request_key ~ '^[a-f0-9]{64}$'),
  response jsonb not null,
  cached_at timestamptz not null default now(),
  primary key (cache_date, request_key)
);

revoke all on all tables in schema money_internal from public, anon, authenticated;
grant select, insert, update, delete on all tables in schema money_internal to service_role;

create or replace function money_internal.reserve_api_sports_request(
  p_api_host text,
  p_daily_limit integer default 90
)
returns table(allowed boolean, requests_used integer, requests_remaining integer, quota_date date)
language plpgsql
security definer
set search_path = pg_catalog, money_internal
as $$
declare
  v_date date := (now() at time zone 'utc')::date;
  v_limit integer := greatest(1, least(coalesce(p_daily_limit, 90), 95));
  v_used integer;
begin
  if p_api_host is null or length(trim(p_api_host)) = 0 or length(p_api_host) > 255 then
    raise exception 'Invalid API host';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(v_date::text || ':' || lower(trim(p_api_host)), 0));
  insert into money_internal.api_sports_daily_quota as q
    (quota_date, api_host, requests_used, daily_limit)
  values (v_date, lower(trim(p_api_host)), 0, v_limit)
  on conflict on constraint api_sports_daily_quota_pkey do update
    set daily_limit = least(q.daily_limit, excluded.daily_limit), updated_at = now();
  select q.requests_used, q.daily_limit into v_used, v_limit
  from money_internal.api_sports_daily_quota q
  where q.quota_date = v_date and q.api_host = lower(trim(p_api_host)) for update;
  if v_used >= v_limit then
    return query select false, v_used, 0, v_date;
    return;
  end if;
  update money_internal.api_sports_daily_quota q
    set requests_used = q.requests_used + 1, updated_at = now()
  where q.quota_date = v_date and q.api_host = lower(trim(p_api_host))
  returning q.requests_used into v_used;
  return query select true, v_used, greatest(0, v_limit - v_used), v_date;
end;
$$;

create or replace function money_internal.get_api_sports_cached_response(p_request_key text)
returns jsonb language sql security definer
set search_path = pg_catalog, money_internal
as $$
  select c.response from money_internal.api_sports_response_cache c
  where c.cache_date = (now() at time zone 'utc')::date and c.request_key = p_request_key limit 1;
$$;

create or replace function money_internal.save_api_sports_cached_response(p_request_key text, p_response jsonb)
returns void language plpgsql security definer
set search_path = pg_catalog, money_internal
as $$
begin
  if p_request_key is null or p_request_key !~ '^[a-f0-9]{64}$' then raise exception 'Invalid request key'; end if;
  if p_response is null or jsonb_typeof(p_response) <> 'object' then raise exception 'Invalid API response'; end if;
  insert into money_internal.api_sports_response_cache(cache_date, request_key, response, cached_at)
  values ((now() at time zone 'utc')::date, p_request_key, p_response, now())
  on conflict (cache_date, request_key) do update set response = excluded.response, cached_at = excluded.cached_at;
end;
$$;

revoke all on function money_internal.reserve_api_sports_request(text, integer) from public, anon, authenticated;
revoke all on function money_internal.get_api_sports_cached_response(text) from public, anon, authenticated;
revoke all on function money_internal.save_api_sports_cached_response(text, jsonb) from public, anon, authenticated;
grant execute on function money_internal.reserve_api_sports_request(text, integer) to service_role;
grant execute on function money_internal.get_api_sports_cached_response(text) to service_role;
grant execute on function money_internal.save_api_sports_cached_response(text, jsonb) to service_role;
