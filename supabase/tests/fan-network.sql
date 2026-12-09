-- Integration test for fan networking: place names, widening search, consent, conversations,
-- reports and suspended accounts. All fixtures and requests roll back.
begin;
insert into public.fanmap_cities values
 (-300,'Netz Hometown','Netz Hometown','NC','US',35.200,-80.800,0),
 (-301,'Netz Suburb','Netz Suburb','NC','US',35.250,-80.750,0),
 (-302,'Netz Hundred','Netz Hundred','NC','US',36.000,-80.400,0),
 (-303,'Netz Twofifty','Netz Twofifty','VA','US',37.900,-79.900,0),
 (-304,'Netz Coast','Netz Coast','WA','US',47.600,-122.300,0),
 (-305,'Netz Border','Netz Border','08','CA',35.300,-80.700,0),
 (-306,'Netz Overseas','Netz Overseas','ENG','GB',51.500,-0.120,0),
 (-307,'Netz Twin','Netz Twin','01','DE',48.100,11.500,0),
 (-308,'Netz Twin','Netz Twin','02','DE',50.100,8.600,0),
 (-309,'Netz Single','Netz Single','03','DE',52.500,13.400,9000000);
create function pg_temp.field(result jsonb, card uuid, name text) returns text language sql as
 $$ select f->>name from jsonb_array_elements(result->'fans') f where f->>'id'=card::text $$;
create function pg_temp.fan(squad text, city integer, alias text) returns uuid language plpgsql as $$
declare m uuid:=gen_random_uuid();
begin
 insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values(m,m::text||'@example.invalid',now(),'{"display_name":"Test fan"}');
 insert into public.fanmap_member_state(user_id,state) values(m,jsonb_build_object('myTeams',jsonb_build_object('College',squad)));
 perform set_config('request.jwt.claim.sub',m::text,true);
 perform public.fanmap_local_network(squad,'join',city);
 if alias is not null then perform public.fanmap_intros(squad,'enable',alias); end if;
 return m;
end $$;
create function pg_temp.card(m uuid) returns uuid language sql as $$ select intro_id from public.fanmap_local_fans where member_id=m $$;
create function pg_temp.become(m uuid) returns void language sql as $$ select set_config('request.jwt.claim.sub',m::text,true); delete from public.fanmap_access_limits; $$;
create function pg_temp.refused(statement text) returns boolean language plpgsql as $$
begin execute statement; return false; exception when raise_exception then return true; end $$;
do $$
declare squad text:='network-test-'||gen_random_uuid()::text; result jsonb; labels text; i integer;
 me uuid; near uuid; border uuid; hundred uuid; twofifty uuid; coast uuid; overseas uuid; quiet uuid; extra uuid; pal uuid;
begin
 -- 1. Place names: state at home, country abroad, a region code only for same-name cities.
 select string_agg(label,' | ' order by label) into labels from public.fanmap_city_search('Netz Twin');
 if labels is distinct from 'Netz Twin (01), Germany | Netz Twin (02), Germany' then raise exception 'Same-name cities not told apart: %',labels; end if;
 if (select label from public.fanmap_city_search('netz single, ger')) is distinct from 'Netz Single, Germany' then raise exception 'Country search or label failed'; end if;
 if (select label from public.fanmap_city_search('Netz Hometown, nc')) is distinct from 'Netz Hometown, NC' then raise exception 'State search or label failed'; end if;
 if (select count(*) from public.fanmap_city_search('Netz Hometown, zz'))<>0 then raise exception 'Wrong area matched'; end if;
 if (select label from public.fanmap_city_search('',35.21,-80.79) limit 1) is distinct from 'Netz Hometown, NC' then raise exception 'GPS suggestion failed'; end if;

 -- 2. Only fans who introduced themselves are listed, and the search widens until it finds five.
 me:=pg_temp.fan(squad,-300,'Viewer');
 result:=public.fanmap_local_network(squad);
 if result->>'city' is distinct from 'Netz Hometown, NC' or result->>'country' is distinct from 'US' or result->'at' is distinct from '[35.200, -80.800]'::jsonb
   or result->>'nickname' is distinct from 'Viewer' or result ? 'members' and result->>'members' is not null then raise exception 'Network reply wrong: %',result; end if;
 near:=pg_temp.fan(squad,-301,'Near'); border:=pg_temp.fan(squad,-305,'Border'); hundred:=pg_temp.fan(squad,-302,'Hundred');
 twofifty:=pg_temp.fan(squad,-303,'Twofifty'); coast:=pg_temp.fan(squad,-304,'Coast'); overseas:=pg_temp.fan(squad,-306,'Overseas');
 quiet:=pg_temp.fan(squad,-301,null);
 perform pg_temp.become(me); result:=public.fanmap_intros(squad);
 if jsonb_array_length(result->'fans')<>5 or (result->>'reach')::integer<>3 then raise exception 'Sparse area did not widen to the country: %',result; end if;
 if pg_temp.field(result,pg_temp.card(quiet),'name') is not null then raise exception 'Fan listed without introducing themselves'; end if;
 if pg_temp.field(result,pg_temp.card(overseas),'name') is not null then raise exception 'Fan in another country and out of range was listed'; end if;
 if pg_temp.field(result,pg_temp.card(near),'band')<>'0' or pg_temp.field(result,pg_temp.card(border),'band')<>'0' or pg_temp.field(result,pg_temp.card(hundred),'band')<>'1'
   or pg_temp.field(result,pg_temp.card(twofifty),'band')<>'2' or pg_temp.field(result,pg_temp.card(coast),'band')<>'3' then raise exception 'Distance bands wrong: %',result; end if;
 if pg_temp.field(result,pg_temp.card(near),'city')<>'Netz Suburb, NC' or pg_temp.field(result,pg_temp.card(border),'city')<>'Netz Border, Canada'
   or pg_temp.field(result,pg_temp.card(near),'miles')<>'5' or (pg_temp.field(result,pg_temp.card(hundred),'miles'))::integer not between 50 and 70
   or (pg_temp.field(result,pg_temp.card(coast),'miles'))::integer%50<>0 then raise exception 'City or distance wrong: %',result; end if;
 if result->'fans'->0->>'name'<>'Near' or result->>'country_name'<>'United States' then raise exception 'Nearest fan not first: %',result; end if;
 -- The website reads these fields by name.
 if not (result ?& array['enabled','nickname','fans','reach','city','country','country_name'])
   or not (result->'fans'->0 ?& array['id','name','interest','state','invite','event_title','city','band','miles','unread'])
   or not (public.fanmap_local_network(squad) ?& array['joined','city','country','at','members','watch','tailgate','interest','nickname']) then raise exception 'Reply fields changed: %',result; end if;
 -- Requests follow the same reach: same country or within 250 miles.
 if not pg_temp.refused(format('select public.fanmap_intros(%L,''request'',null,%L)',squad,pg_temp.card(overseas))) then raise exception 'Out-of-reach request allowed'; end if;
 result:=public.fanmap_intros(squad,'request',null,pg_temp.card(coast));
 if pg_temp.field(result,pg_temp.card(coast),'state')<>'sent' then raise exception 'Same-country request refused'; end if;
 result:=public.fanmap_intros(squad,'request',null,pg_temp.card(border));
 if pg_temp.field(result,pg_temp.card(border),'state')<>'sent' then raise exception 'Cross-border neighbour refused'; end if;
 -- With five fans close by, the list stays local. Requests already made stay listed.
 for i in 1..3 loop extra:=pg_temp.fan(squad,-301,'Extra '||i); end loop;
 perform pg_temp.become(me); result:=public.fanmap_intros(squad);
 if (result->>'reach')::integer<>0 or pg_temp.field(result,pg_temp.card(hundred),'name') is not null or pg_temp.field(result,pg_temp.card(extra),'state')<>'available'
   or pg_temp.field(result,pg_temp.card(coast),'state')<>'sent' then raise exception 'Busy area did not stay local: %',result; end if;

 -- 3. Conversations need an accepted introduction.
 if not pg_temp.refused(format('select public.fanmap_thread(%L,%L,''Hi'')',squad,pg_temp.card(near))) then raise exception 'Message without a connection'; end if;
 perform public.fanmap_intros(squad,'request',null,pg_temp.card(near));
 if not pg_temp.refused(format('select public.fanmap_thread(%L,%L,''Hi'')',squad,pg_temp.card(near))) then raise exception 'Message before acceptance'; end if;
 perform pg_temp.become(near);
 if public.fanmap_network_summary()->squad is distinct from '{"hello":1,"unread":0}'::jsonb then raise exception 'Waiting hello not counted: %',public.fanmap_network_summary(); end if;
 perform public.fanmap_intros(squad,'accept',null,pg_temp.card(me));
 result:=public.fanmap_thread(squad,pg_temp.card(me),E'  Hello\tthere\n\n\n\nSee you Saturday  ');
 if result->'messages'->0->>'body' is distinct from E'Hello there\n\nSee you Saturday' or (result->'messages'->0->>'mine')::boolean is not true or result->>'name'<>'Viewer' then raise exception 'Message not cleaned or returned: %',result; end if;
 if not pg_temp.refused(format('select public.fanmap_thread(%L,%L,%L)',squad,pg_temp.card(me),'   ')) then raise exception 'Empty message accepted'; end if;
 if not pg_temp.refused(format('select public.fanmap_thread(%L,%L,%L)',squad,pg_temp.card(me),repeat('x',1001))) then raise exception 'Overlong message accepted'; end if;
 perform pg_temp.become(me);
 if public.fanmap_network_summary()->squad is distinct from '{"hello":0,"unread":1}'::jsonb then raise exception 'Unread message not counted: %',public.fanmap_network_summary(); end if;
 if pg_temp.field(public.fanmap_intros(squad),pg_temp.card(near),'unread')<>'1' then raise exception 'Unread missing on the card'; end if;
 result:=public.fanmap_thread(squad,pg_temp.card(near));
 if jsonb_array_length(result->'messages')<>1 or (result->'messages'->0->>'mine')::boolean or result->>'city'<>'Netz Suburb, NC' then raise exception 'Thread read wrong: %',result; end if;
 if not (result ?& array['name','city','messages']) or not (result->'messages'->0 ?& array['id','mine','body','at']) then raise exception 'Thread fields changed: %',result; end if;
 if public.fanmap_network_summary()<>'{}'::jsonb or pg_temp.field(public.fanmap_intros(squad),pg_temp.card(near),'unread')<>'0' then raise exception 'Reading did not clear unread'; end if;
 for i in 1..10 loop perform public.fanmap_thread(squad,pg_temp.card(near),'Message '||i); end loop;
 if not pg_temp.refused(format('select public.fanmap_thread(%L,%L,''One too many'')',squad,pg_temp.card(near))) then raise exception 'Message flood not slowed'; end if;

 -- 4. A move keeps the conversation and withdraws only pending requests.
 perform pg_temp.become(near); perform public.fanmap_intros(squad,'request',null,pg_temp.card(extra));
 perform public.fanmap_local_network(squad,'join',-302);
 result:=public.fanmap_intros(squad);
 if pg_temp.field(result,pg_temp.card(me),'state')<>'connected' or jsonb_array_length(public.fanmap_thread(squad,pg_temp.card(me))->'messages')<>11 then raise exception 'Move ended the conversation: %',result; end if;
 if exists(select 1 from public.fanmap_introductions where team=squad and near in(sender,recipient) and status='pending') then raise exception 'Move kept a pending request'; end if;

 -- 5. Removing a connection deletes the conversation and keeps the two apart.
 perform pg_temp.become(me); perform public.fanmap_intros(squad,'close',null,pg_temp.card(near));
 if exists(select 1 from public.fanmap_messages x join public.fanmap_introductions p on p.id=x.intro where p.team=squad) then raise exception 'Conversation kept after removal'; end if;
 if not pg_temp.refused(format('select public.fanmap_thread(%L,%L)',squad,pg_temp.card(near))) then raise exception 'Thread open after removal'; end if;
 if pg_temp.field(public.fanmap_intros(squad),pg_temp.card(near),'name') is not null then raise exception 'Removed fan still listed'; end if;

 -- 6. A report keeps what was said, then hides the pair from each other.
 pal:=pg_temp.fan(squad,-300,'Pal');
 perform public.fanmap_intros(squad,'request',null,pg_temp.card(me));
 perform pg_temp.become(me); perform public.fanmap_intros(squad,'accept',null,pg_temp.card(pal));
 perform pg_temp.become(pal); perform public.fanmap_thread(squad,pg_temp.card(me),'Buy my tickets');
 perform pg_temp.become(me);
 if not pg_temp.refused(format('select public.fanmap_report(%L,%L,''Rude'')',squad,pg_temp.card(pal))) then raise exception 'Unknown reason accepted'; end if;
 if public.fanmap_report(squad,pg_temp.card(pal),'Spam or selling','  Keeps selling tickets  ')<>'{"reported":true}'::jsonb then raise exception 'Report not confirmed'; end if;
 select to_jsonb(r) into result from public.fanmap_reports r where r.team=squad;
 if result->>'reporter'<>me::text or result->>'reported'<>pal::text or result->>'note'<>'Keeps selling tickets' or result->>'status'<>'open'
   or result->'evidence'->>'reported_name'<>'Pal' or result->'evidence'->>'connection'<>'accepted'
   or result->'evidence'->'messages'->0->>'body'<>'Buy my tickets' or result->'evidence'->'messages'->0->>'from'<>'reported' then raise exception 'Report record wrong: %',result; end if;
 if exists(select 1 from public.fanmap_messages x join public.fanmap_introductions p on p.id=x.intro where p.team=squad and pal in(p.sender,p.recipient)) then raise exception 'Reported conversation kept'; end if;
 if pg_temp.field(public.fanmap_intros(squad),pg_temp.card(pal),'name') is not null then raise exception 'Reported fan still listed'; end if;
 perform pg_temp.become(pal);
 if pg_temp.field(public.fanmap_intros(squad),pg_temp.card(me),'name') is not null then raise exception 'Reporter still listed to the reported fan'; end if;
 perform pg_temp.become(me);
 insert into public.fanmap_reports(team,reporter,reported,reason) select squad,me,pal,'Something else' from generate_series(1,9);
 if not pg_temp.refused(format('select public.fanmap_report(%L,%L,''Something else'')',squad,pg_temp.card(extra))) then raise exception 'Report flood not slowed'; end if;

 -- 7. A suspended account disappears from lists and counts, and is refused.
 perform pg_temp.become(extra); perform public.fanmap_intros(squad,'request',null,pg_temp.card(me));
 perform pg_temp.become(me);
 if public.fanmap_network_summary()->squad is distinct from '{"hello":1,"unread":0}'::jsonb then raise exception 'Hello not counted before suspension: %',public.fanmap_network_summary(); end if;
 update auth.users set banned_until=now()+interval '1 day' where id=extra;
 if pg_temp.field(public.fanmap_intros(squad),pg_temp.card(extra),'name') is not null then raise exception 'Suspended fan still listed'; end if;
 if public.fanmap_network_summary()<>'{}'::jsonb then raise exception 'Suspended fan still counted as waiting: %',public.fanmap_network_summary(); end if;
 perform pg_temp.become(extra);
 if not pg_temp.refused(format('select public.fanmap_local_network(%L)',squad)) then raise exception 'Suspended account not refused'; end if;

 -- 8. Pausing introductions ends connections and their conversations.
 perform pg_temp.become(coast); perform public.fanmap_intros(squad,'accept',null,pg_temp.card(me));
 perform public.fanmap_thread(squad,pg_temp.card(me),'Hello from the coast');
 perform public.fanmap_intros(squad,'pause');
 if exists(select 1 from public.fanmap_messages x where x.author=coast) then raise exception 'Pause kept a conversation'; end if;

 -- 9. Nothing here is reachable without signing in, and the tables are closed to browsers.
 if has_function_privilege('anon','public.fanmap_thread(text,uuid,text)','EXECUTE') or has_function_privilege('anon','public.fanmap_report(text,uuid,text,text)','EXECUTE')
   or has_function_privilege('anon','public.fanmap_network_summary()','EXECUTE') or has_function_privilege('authenticated','public.fanmap_place_name(public.fanmap_cities)','EXECUTE')
   or not has_function_privilege('authenticated','public.fanmap_thread(text,uuid,text)','EXECUTE') then raise exception 'Function access is wrong'; end if;
 if has_table_privilege('authenticated','public.fanmap_messages','SELECT') or has_table_privilege('authenticated','public.fanmap_reports','SELECT')
   or has_table_privilege('anon','public.fanmap_countries','SELECT') then raise exception 'Table access is wrong'; end if;
end $$;
select 'Passed: place names, widening search with consent, requests within reach, conversations, moves, removal, reports, suspended accounts, access' as result;
rollback;
