-- Safe transactional smoke test. The ROLLBACK ensures no quota/cache test data persists.
begin;
select * from money_internal.reserve_api_sports_request('quota-smoke-test.invalid', 2);
select * from money_internal.reserve_api_sports_request('quota-smoke-test.invalid', 2);
select * from money_internal.reserve_api_sports_request('quota-smoke-test.invalid', 2);
select money_internal.save_api_sports_cached_response(repeat('a',64), '{"ok":true,"source":"smoke-test"}'::jsonb);
select money_internal.get_api_sports_cached_response(repeat('a',64));
rollback;
