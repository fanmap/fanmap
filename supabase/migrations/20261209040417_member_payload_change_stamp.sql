-- Stamp every directory import so the access function can tell when its cached copy is stale.
create function public.fanmap_touch_member_payload() returns trigger language plpgsql set search_path='' as $$
begin new.updated_at := clock_timestamp(); return new; end $$;
revoke all on function public.fanmap_touch_member_payload() from public, anon, authenticated;
create trigger touch_member_payload before update on public.fanmap_member_payload
for each row execute function public.fanmap_touch_member_payload();
