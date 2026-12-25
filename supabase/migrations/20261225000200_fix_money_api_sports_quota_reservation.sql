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
