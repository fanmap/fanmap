-- A public milestone in hundreds, with no response value before the first hundred.
create function public.fanmap_member_milestone() returns bigint
language sql stable security definer set search_path='' as $$
 select nullif((count(*)/100)*100,0) from public.fanmap_profiles p join auth.users u on u.id=p.id
 where u.email_confirmed_at is not null and not coalesce(u.is_anonymous,false) and u.deleted_at is null
$$;
revoke all on function public.fanmap_member_milestone() from public;
grant execute on function public.fanmap_member_milestone() to anon,authenticated;
