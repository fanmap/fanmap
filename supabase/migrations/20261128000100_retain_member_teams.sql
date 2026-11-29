-- Preserve confirmed selections during full-state saves, including concurrent writes.
create or replace function public.fanmap_retain_member_teams() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not (coalesce(new.state->'myTeams','{}'::jsonb) @> coalesce(old.state->'myTeams','{}'::jsonb)) then
    raise exception 'Team selections have changed. Reload before saving.';
  end if;
  return new;
end;
$$;
create trigger retain_member_teams before update on public.fanmap_member_state
for each row execute function public.fanmap_retain_member_teams();
