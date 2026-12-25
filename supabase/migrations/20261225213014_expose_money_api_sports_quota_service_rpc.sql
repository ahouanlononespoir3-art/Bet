
create or replace function public.money_reserve_api_sports_request(p_api_host text, p_daily_limit integer default 90)
returns table(allowed boolean, requests_used integer, requests_remaining integer, quota_date date)
language sql security definer
set search_path = pg_catalog, money_internal
as $$ select * from money_internal.reserve_api_sports_request(p_api_host, p_daily_limit); $$;

create or replace function public.money_get_api_sports_cached_response(p_request_key text)
returns jsonb
language sql security definer
set search_path = pg_catalog, money_internal
as $$ select money_internal.get_api_sports_cached_response(p_request_key); $$;

create or replace function public.money_save_api_sports_cached_response(p_request_key text, p_response jsonb)
returns void
language sql security definer
set search_path = pg_catalog, money_internal
as $$ select money_internal.save_api_sports_cached_response(p_request_key, p_response); $$;

revoke all on function public.money_reserve_api_sports_request(text, integer) from public, anon, authenticated;
revoke all on function public.money_get_api_sports_cached_response(text) from public, anon, authenticated;
revoke all on function public.money_save_api_sports_cached_response(text, jsonb) from public, anon, authenticated;
grant execute on function public.money_reserve_api_sports_request(text, integer) to service_role;
grant execute on function public.money_get_api_sports_cached_response(text) to service_role;
grant execute on function public.money_save_api_sports_cached_response(text, jsonb) to service_role;
