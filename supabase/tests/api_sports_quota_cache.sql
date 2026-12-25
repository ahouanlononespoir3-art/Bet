-- Run in Supabase SQL Editor. The transaction is rolled back: no quota/cache rows persist.
begin;
do $$
declare
  r record;
begin
  select * into r from money_internal.reserve_api_sports_request('quota-smoke-test.invalid', 2);
  if not r.allowed or r.requests_used <> 1 or r.requests_remaining <> 1 then
    raise exception 'First quota reservation failed';
  end if;

  select * into r from money_internal.reserve_api_sports_request('quota-smoke-test.invalid', 2);
  if not r.allowed or r.requests_used <> 2 or r.requests_remaining <> 0 then
    raise exception 'Second quota reservation failed';
  end if;

  select * into r from money_internal.reserve_api_sports_request('quota-smoke-test.invalid', 2);
  if r.allowed or r.requests_used <> 2 or r.requests_remaining <> 0 then
    raise exception 'Quota limit was not enforced';
  end if;

  perform money_internal.save_api_sports_cached_response(repeat('b', 64), '{"ok":true}'::jsonb);
  if money_internal.get_api_sports_cached_response(repeat('b', 64)) <> '{"ok":true}'::jsonb then
    raise exception 'Response cache roundtrip failed';
  end if;
end $$;
rollback;
