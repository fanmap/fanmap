-- Google, Facebook and Apple sign-ins do not send display_name, so those members got no
-- profile and the access function refused them. Use the provider's name when there is one
-- and a neutral default otherwise. Anonymous sessions still get no profile.
create or replace function fanmap_private.fanmap_create_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
declare display_value text;
begin
  if coalesce(new.is_anonymous,false) then return new; end if;
  display_value := btrim(left(btrim(coalesce(
    nullif(btrim(new.raw_user_meta_data->>'display_name'),''),
    nullif(btrim(new.raw_user_meta_data->>'full_name'),''),
    nullif(btrim(new.raw_user_meta_data->>'name'),''),
    '')),60));
  if char_length(display_value) < 2 then display_value := 'Fan Map member'; end if;
  insert into public.fanmap_profiles(id,display_name) values(new.id,display_value) on conflict(id) do nothing;
  return new;
end;
$$;
revoke all on function fanmap_private.fanmap_create_profile() from public, anon, authenticated;
