-- Integration test for profiles, introductions, the directory stamp and legacy table access.
-- All fixtures and requests roll back.
begin;
insert into public.fanmap_cities values
 (-200,'Review test one','Review test one','NC','US',35.227,-80.843,0),
 (-201,'Review test two','Review test two','NC','US',35.238,-80.8,0);
create function pg_temp.card_state(result jsonb, card uuid) returns text language sql as
 $$ select f->>'state' from jsonb_array_elements(result->'fans') f where f->>'id'=card::text $$;
do $$
declare a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); m uuid;
 card_a uuid; card_b uuid; card_c uuid; result jsonb; squad text:='review-test-'||gen_random_uuid()::text; stamp timestamptz;
begin
 -- 1. Every registered member gets a profile, whatever the sign-in method sends.
 m:=gen_random_uuid(); insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values(m,m::text||'@example.invalid',now(),'{"display_name":"  Email Fan  "}');
 if (select display_name from public.fanmap_profiles where id=m) is distinct from 'Email Fan' then raise exception 'Email sign-up name not kept'; end if;
 m:=gen_random_uuid(); insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values(m,m::text||'@example.invalid',now(),'{"full_name":"Google Fan","name":"G. Fan","avatar_url":"https://example.invalid/a.png"}');
 if (select display_name from public.fanmap_profiles where id=m) is distinct from 'Google Fan' then raise exception 'Provider full_name not used'; end if;
 m:=gen_random_uuid(); insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values(m,m::text||'@example.invalid',now(),'{"name":"Facebook Fan","display_name":"   "}');
 if (select display_name from public.fanmap_profiles where id=m) is distinct from 'Facebook Fan' then raise exception 'Provider name not used'; end if;
 m:=gen_random_uuid(); insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values(m,m::text||'@example.invalid',now(),'{}');
 if (select display_name from public.fanmap_profiles where id=m) is distinct from 'Fan Map member' then raise exception 'Nameless sign-in got no profile'; end if;
 m:=gen_random_uuid(); insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values(m,m::text||'@example.invalid',now(),null);
 if not exists(select 1 from public.fanmap_profiles where id=m) then raise exception 'Missing metadata got no profile'; end if;
 m:=gen_random_uuid(); insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values(m,m::text||'@example.invalid',now(),jsonb_build_object('full_name',repeat('Long Name ',12)));
 if (select char_length(display_name) from public.fanmap_profiles where id=m) not between 2 and 60 then raise exception 'Long name not shortened'; end if;
 m:=gen_random_uuid(); insert into auth.users(id,is_anonymous,raw_user_meta_data) values(m,true,'{"display_name":"Guest"}');
 if exists(select 1 from public.fanmap_profiles where id=m) then raise exception 'Anonymous session got a profile'; end if;

 -- 2. Introductions: taking back a request, pausing, moving and leaving no longer hide fans for good.
 foreach m in array array[a,b,c] loop
   insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values(m,m::text||'@example.invalid',now(),'{"display_name":"Test fan"}');
   insert into public.fanmap_member_state(user_id,state) values(m,jsonb_build_object('myTeams',jsonb_build_object('College',squad)));
   perform set_config('request.jwt.claim.sub',m::text,true);
   perform public.fanmap_local_network(squad,'join',-200);
   perform public.fanmap_intros(squad,'enable','Fan '||left(m::text,4));
 end loop;
 select intro_id into card_a from public.fanmap_local_fans where member_id=a;
 select intro_id into card_b from public.fanmap_local_fans where member_id=b;
 select intro_id into card_c from public.fanmap_local_fans where member_id=c;
 -- A asks B, then takes it back: both are simply available again and A may ask later.
 perform set_config('request.jwt.claim.sub',a::text,true);
 result:=public.fanmap_intros(squad,'request',null,card_b);
 if pg_temp.card_state(result,card_b) is distinct from 'sent' then raise exception 'Request not sent'; end if;
 result:=public.fanmap_intros(squad,'close',null,card_b);
 if pg_temp.card_state(result,card_b) is distinct from 'available' then raise exception 'Withdrawn request hid the fan: %',result; end if;
 if exists(select 1 from public.fanmap_introductions where team=squad) then raise exception 'Withdrawn request left a row'; end if;
 result:=public.fanmap_intros(squad,'request',null,card_b);
 if pg_temp.card_state(result,card_b) is distinct from 'sent' then raise exception 'Could not ask again'; end if;
 -- B declines: that choice keeps the two hidden from each other.
 perform set_config('request.jwt.claim.sub',b::text,true);
 result:=public.fanmap_intros(squad,'close',null,card_a);
 if pg_temp.card_state(result,card_a) is not null then raise exception 'Declined fan still listed'; end if;
 perform set_config('request.jwt.claim.sub',a::text,true);
 result:=public.fanmap_intros(squad,'request',null,card_b);
 if pg_temp.card_state(result,card_b) is not null then raise exception 'Declined request reopened'; end if;
 -- A and C connect.
 perform public.fanmap_intros(squad,'request',null,card_c);
 perform set_config('request.jwt.claim.sub',c::text,true);
 result:=public.fanmap_intros(squad,'accept',null,card_a);
 if pg_temp.card_state(result,card_a) is distinct from 'connected' then raise exception 'Connection missing'; end if;
 -- C pauses introductions and comes back: the connection is withdrawn, not blocked.
 perform public.fanmap_intros(squad,'pause');
 result:=public.fanmap_intros(squad,'enable','Back again');
 if pg_temp.card_state(result,card_a) is distinct from 'available' then raise exception 'Pause hid a fan for good: %',result; end if;
 if pg_temp.card_state(result,card_b) is distinct from 'available' then raise exception 'Unrelated fan missing after pause'; end if;
 -- C moves to a nearby city with a request pending: the request is withdrawn and both stay visible.
 perform public.fanmap_intros(squad,'request',null,card_a);
 perform public.fanmap_local_network(squad,'join',-201);
 result:=public.fanmap_intros(squad);
 if pg_temp.card_state(result,card_a) is distinct from 'available' then raise exception 'City change hid a fan for good: %',result; end if;
 -- C leaves the network and rejoins.
 perform public.fanmap_intros(squad,'request',null,card_a);
 perform public.fanmap_local_network(squad,'leave');
 perform public.fanmap_local_network(squad,'join',-200);
 result:=public.fanmap_intros(squad,'enable','Third time');
 if pg_temp.card_state(result,card_a) is distinct from 'available' then raise exception 'Leaving hid a fan for good: %',result; end if;
 -- The decline between A and B outlives B pausing and returning.
 perform set_config('request.jwt.claim.sub',b::text,true);
 perform public.fanmap_intros(squad,'pause');
 result:=public.fanmap_intros(squad,'enable','B again');
 if pg_temp.card_state(result,card_a) is not null then raise exception 'Pause reopened a declined introduction'; end if;
 if (select count(*) from public.fanmap_introductions where team=squad and status='closed')<>1 then raise exception 'Declined introduction not kept'; end if;
 if (select count(*) from information_schema.table_constraints where table_schema='public' and table_name='fanmap_introductions' and constraint_type='PRIMARY KEY')<>1 then raise exception 'Introductions have no primary key'; end if;

 -- 3. Every directory import is stamped, whether it upserts or updates. The directory content is left as it is.
 insert into public.fanmap_member_payload(id,payload) values('directory','{"teams":{}}') on conflict(id) do nothing;
 insert into public.fanmap_member_payload as p(id,payload) values('directory','{"teams":{}}') on conflict(id) do update set payload=p.payload;
 select updated_at into stamp from public.fanmap_member_payload where id='directory';
 if stamp<=now() then raise exception 'Directory upsert not stamped'; end if;
 update public.fanmap_member_payload set payload=payload where id='directory';
 if (select updated_at from public.fanmap_member_payload where id='directory')<stamp then raise exception 'Directory update moved the stamp backwards'; end if;

 -- 4. The original directory tables are read-only for browser roles and still accept owner writes.
 if has_table_privilege('anon','public.events','INSERT') or has_table_privilege('authenticated','public.organizations','TRUNCATE')
   or has_table_privilege('authenticated','public.venues','DELETE') or not has_table_privilege('anon','public.teams','SELECT') then raise exception 'Legacy table privileges are wrong'; end if;
 if not exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='set_updated_at' and p.proconfig::text like '%search_path=%') then raise exception 'set_updated_at search path not pinned'; end if;
 insert into public.leagues(name,sport) values(squad,'Test');
 insert into public.teams(league_id,name) select id,squad from public.leagues where name=squad;
 insert into public.organizations(team_id,org_name) select id,squad from public.teams where name=squad;
 update public.organizations set notes='checked' where org_name=squad;
 if (select count(*) from pg_indexes where schemaname='public' and indexname in ('fanmap_gathering_rsvps_member_idx','fanmap_gatherings_host_idx','fanmap_gatherings_network_city_idx','fanmap_introductions_sender_idx','fanmap_introductions_recipient_idx','fanmap_introductions_sender_event_idx','fanmap_introductions_recipient_event_idx','fanmap_local_fans_city_idx','idx_events_organization','idx_events_venue'))<>10 then raise exception 'Foreign key indexes missing'; end if;
end $$;
select 'Passed: profiles for every sign-in method; introductions withdraw, decline, pause, move and leave; directory stamp; legacy table access' as result;
rollback;
