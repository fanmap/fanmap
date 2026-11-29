-- Integration test. All fixtures and requests roll back.
begin;
insert into public.fanmap_cities values
 (-100,'Charlotte test','Charlotte test','NC','US',35.227,-80.843,0),
 (-101,'Nearby test','Nearby test','NC','US',35.238,-80.8,0),
 (-102,'Distant test','Distant test','WY','US',41.311,-105.591,0);
do $$
declare peer_a uuid; peer_b uuid; attendees uuid[]:=array[]::uuid[]; outsider uuid:=gen_random_uuid(); member uuid; viewer uuid; outing uuid:=gen_random_uuid(); result jsonb; team text:='wyoming-quorum-test-'||gen_random_uuid()::text;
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
   attendees:=attendees||member;
   if i=1 then viewer:=member; end if;
 end loop;
 perform set_config('request.jwt.claim.sub',viewer::text,true);
 result:=public.fanmap_local_network(team);
 if (result->>'members')::integer is distinct from 15 or (result->>'watch')::integer is distinct from 15 then raise exception 'Nearby Wyoming result incorrect: %',result; end if;
 insert into public.fanmap_gatherings(id,host_id,team_key,kind,title,place,address,starts_at) values(outing,viewer,team,'Watch party','Test game','Test venue','Test address',now()+interval '2 days');
 -- Introductions require a separate opt-in from each fan.
 if public.fanmap_intros(team)->>'enabled' <> 'false' then raise exception 'Introductions defaulted on'; end if;
 perform public.fanmap_intros(team,'enable','Rodeo');
 select intro_id into peer_a from public.fanmap_local_fans where member_id=viewer;
 perform set_config('request.jwt.claim.sub',attendees[2]::text,true);
 result:=public.fanmap_intros(team,'enable','Gold Fan');
 if jsonb_array_length(result->'fans')<>1 then raise exception 'Unconsented fan card'; end if;
 select intro_id into peer_b from public.fanmap_local_fans where member_id=attendees[2];
 result:=public.fanmap_intros(team,'request',null,peer_a);
 if result->'fans'->0->>'state' is distinct from 'sent' then raise exception 'Request missing'; end if;
 perform set_config('request.jwt.claim.sub',viewer::text,true);
 result:=public.fanmap_intros(team);
 if result->'fans'->0->>'state' is distinct from 'received' then raise exception 'Inbox missing'; end if;
 perform public.fanmap_intros(team,'accept',null,peer_b);
 perform public.fanmap_intros(team,'invite',null,peer_b,outing);
 perform set_config('request.jwt.claim.sub',attendees[2]::text,true);
 result:=public.fanmap_intros(team);
 if result->'fans'->0->>'invite' is distinct from outing::text then raise exception 'Invite missing'; end if;
 perform public.fanmap_intros(team,'close',null,peer_a);
 perform set_config('request.jwt.claim.sub',viewer::text,true);
 if jsonb_array_length(public.fanmap_intros(team,'request',null,peer_b)->'fans')<>0 then raise exception 'Closed connection returned'; end if;
 result:=public.fanmap_local_invitations(team,outing);
 if result<>'[]' then raise exception 'Pending local invitation leaked'; end if;
 if public.fanmap_list_gatherings(team,outsider)<>'[]' then raise exception 'Pending directory event leaked'; end if;
 if public.fanmap_visible_gatherings(team,outsider,outing)->0->>'id' is distinct from outing::text then raise exception 'Private invite unavailable'; end if;
 perform public.fanmap_set_rsvp(outing,viewer,'Going');
 perform public.fanmap_set_rsvp(outing,viewer,'Going');
 perform public.fanmap_set_rsvp(outing,attendees[2],'Going');
 perform public.fanmap_set_rsvp(outing,attendees[3],'Interested');
 if public.fanmap_list_gatherings(team,outsider)<>'[]' then raise exception 'Duplicate or Interested counted'; end if;
 perform public.fanmap_set_rsvp(outing,attendees[3],'Going');
 if public.fanmap_local_invitations(team)->0->>'id' is distinct from outing::text or public.fanmap_list_gatherings(team,outsider)->0->>'going' is distinct from '3' then raise exception 'Third RSVP did not list event'; end if;
 perform public.fanmap_set_rsvp(outing,attendees[2],'Not going');
 if public.fanmap_list_gatherings(team,outsider)<>'[]' then raise exception 'Withdrawal did not unlist event'; end if;
 perform public.fanmap_set_rsvp(outing,attendees[2],'Going');
 update public.fanmap_gatherings set address='New Test Location' where id=outing;
 if public.fanmap_list_gatherings(team,outsider)<>'[]' then raise exception 'Changed location failed to reset confirmation'; end if;
 update public.fanmap_member_state set state='{"myTeams":{}}' where user_id=attendees[2];
 if exists(select 1 from public.fanmap_local_fans where member_id=attendees[2]) then raise exception 'Removed membership survived'; end if;
 perform public.fanmap_local_network(team,'leave');
 if (public.fanmap_local_network(team)->>'joined')::boolean then raise exception 'Opt-out failed'; end if;
 perform set_config('request.jwt.claim.sub',member::text,true);
 if public.fanmap_local_invitations(team)<>'[]'::jsonb then raise exception 'Distant event visible'; end if;
end $$;
select 'Passed: threshold, nearby and distant areas, interest, host invitation, opt-out' as result;
rollback;
