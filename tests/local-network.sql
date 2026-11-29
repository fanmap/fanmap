-- Integration test. All fixtures and requests roll back.
begin;
insert into public.fanmap_cities values
 (-100,'Charlotte test','Charlotte test','NC','US',35.227,-80.843,0),
 (-101,'Nearby test','Nearby test','NC','US',35.238,-80.8,0),
 (-102,'Distant test','Distant test','WY','US',41.311,-105.591,0);
do $$
declare member uuid; viewer uuid; outing uuid:=gen_random_uuid(); result jsonb; team text:='college-mountain-west-wyoming';
begin
 for i in 1..16 loop
   member:=gen_random_uuid();
   insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values(member,member::text||'@example.invalid',now(),'{"display_name":"Test fan"}');
   insert into public.fanmap_profiles(id,display_name) values(member,'Test fan') on conflict do nothing;
   insert into public.fanmap_member_state(user_id,state) values(member,jsonb_build_object('myTeams',jsonb_build_object('College',team)));
   perform set_config('request.jwt.claim.sub',member::text,true);
   result:=public.fanmap_local_network(team,'join',case when i=16 then -102 when i=1 then -100 else -101 end);
   if i<=9 and result->>'members' is not null then raise exception 'Small count exposed'; end if;
   if i=10 and (result->>'members')::integer is distinct from 10 then raise exception 'Threshold failed'; end if;
   if i=16 and result->>'members' is not null then raise exception 'Distance filter failed'; end if;
   perform public.fanmap_local_network(team,'interest',null,'Watch party');
   if i=1 then viewer:=member; end if;
 end loop;
 perform set_config('request.jwt.claim.sub',viewer::text,true);
 result:=public.fanmap_local_network(team);
 if (result->>'members')::integer is distinct from 15 or (result->>'watch')::integer is distinct from 15 then raise exception 'Nearby Wyoming result incorrect: %',result; end if;
 insert into public.fanmap_gatherings(id,host_id,team_key,kind,title,place,address,starts_at) values(outing,viewer,team,'Watch party','Test game','Test venue','Test address',now()+interval '2 days');
 result:=public.fanmap_local_invitations(team,outing);
 if result->0->>'id' is distinct from outing::text then raise exception 'Local invitation missing'; end if;
 perform public.fanmap_local_network(team,'leave');
 if (public.fanmap_local_network(team)->>'joined')::boolean then raise exception 'Opt-out failed'; end if;
 perform set_config('request.jwt.claim.sub',member::text,true);
 if public.fanmap_local_invitations(team)<>'[]'::jsonb then raise exception 'Distant event visible'; end if;
end $$;
select 'Passed: threshold, nearby and distant areas, interest, host invitation, opt-out' as result;
rollback;
