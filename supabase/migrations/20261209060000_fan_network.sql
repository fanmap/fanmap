-- Fan networking: wider matching, readable place names, messages between connected fans, reports.
--
-- What members can see about each other does not widen without consent:
--   * A fan is listed to other fans only after choosing a first name ("introducing" themselves).
--   * Listed fans show that first name, their chosen city and what they would join. Nothing else.
--   * Totals that include unlisted fans are still shown only from ten fans upward.
-- Every function keeps its existing name, arguments and existing result fields, so the current
-- website and phone app keep working while the new screens roll out.

-- ---------- Place names people recognise ----------
create table public.fanmap_countries (code text primary key, name text not null);
alter table public.fanmap_countries enable row level security;
revoke all on public.fanmap_countries from public,anon,authenticated;
insert into public.fanmap_countries(code,name) values
 ('AD','Andorra'),('AE','United Arab Emirates'),('AF','Afghanistan'),('AG','Antigua & Barbuda'),('AI','Anguilla'),('AL','Albania'),
 ('AM','Armenia'),('AO','Angola'),('AR','Argentina'),('AS','American Samoa'),('AT','Austria'),('AU','Australia'),
 ('AW','Aruba'),('AX','Åland Islands'),('AZ','Azerbaijan'),('BA','Bosnia & Herzegovina'),('BB','Barbados'),('BD','Bangladesh'),
 ('BE','Belgium'),('BF','Burkina Faso'),('BG','Bulgaria'),('BH','Bahrain'),('BI','Burundi'),('BJ','Benin'),
 ('BL','St. Barthélemy'),('BM','Bermuda'),('BN','Brunei'),('BO','Bolivia'),('BQ','Caribbean Netherlands'),('BR','Brazil'),
 ('BS','Bahamas'),('BT','Bhutan'),('BW','Botswana'),('BY','Belarus'),('BZ','Belize'),('CA','Canada'),
 ('CC','Cocos (Keeling) Islands'),('CD','Congo - Kinshasa'),('CF','Central African Republic'),('CG','Congo - Brazzaville'),('CH','Switzerland'),('CI','Côte d’Ivoire'),
 ('CK','Cook Islands'),('CL','Chile'),('CM','Cameroon'),('CN','China'),('CO','Colombia'),('CR','Costa Rica'),
 ('CU','Cuba'),('CV','Cape Verde'),('CW','Curaçao'),('CX','Christmas Island'),('CY','Cyprus'),('CZ','Czechia'),
 ('DE','Germany'),('DJ','Djibouti'),('DK','Denmark'),('DM','Dominica'),('DO','Dominican Republic'),('DZ','Algeria'),
 ('EC','Ecuador'),('EE','Estonia'),('EG','Egypt'),('EH','Western Sahara'),('ER','Eritrea'),('ES','Spain'),
 ('ET','Ethiopia'),('FI','Finland'),('FJ','Fiji'),('FK','Falkland Islands'),('FM','Micronesia'),('FO','Faroe Islands'),
 ('FR','France'),('GA','Gabon'),('GB','United Kingdom'),('GD','Grenada'),('GE','Georgia'),('GF','French Guiana'),
 ('GG','Guernsey'),('GH','Ghana'),('GI','Gibraltar'),('GL','Greenland'),('GM','Gambia'),('GN','Guinea'),
 ('GP','Guadeloupe'),('GQ','Equatorial Guinea'),('GR','Greece'),('GS','South Georgia & South Sandwich Islands'),('GT','Guatemala'),('GU','Guam'),
 ('GW','Guinea-Bissau'),('GY','Guyana'),('HK','Hong Kong'),('HN','Honduras'),('HR','Croatia'),('HT','Haiti'),
 ('HU','Hungary'),('ID','Indonesia'),('IE','Ireland'),('IL','Israel'),('IM','Isle of Man'),('IN','India'),
 ('IQ','Iraq'),('IR','Iran'),('IS','Iceland'),('IT','Italy'),('JE','Jersey'),('JM','Jamaica'),
 ('JO','Jordan'),('JP','Japan'),('KE','Kenya'),('KG','Kyrgyzstan'),('KH','Cambodia'),('KI','Kiribati'),
 ('KM','Comoros'),('KN','St. Kitts & Nevis'),('KP','North Korea'),('KR','South Korea'),('KW','Kuwait'),('KY','Cayman Islands'),
 ('KZ','Kazakhstan'),('LA','Laos'),('LB','Lebanon'),('LC','St. Lucia'),('LI','Liechtenstein'),('LK','Sri Lanka'),
 ('LR','Liberia'),('LS','Lesotho'),('LT','Lithuania'),('LU','Luxembourg'),('LV','Latvia'),('LY','Libya'),
 ('MA','Morocco'),('MC','Monaco'),('MD','Moldova'),('ME','Montenegro'),('MF','St. Martin'),('MG','Madagascar'),
 ('MH','Marshall Islands'),('MK','North Macedonia'),('ML','Mali'),('MM','Myanmar (Burma)'),('MN','Mongolia'),('MO','Macao'),
 ('MP','Northern Mariana Islands'),('MQ','Martinique'),('MR','Mauritania'),('MS','Montserrat'),('MT','Malta'),('MU','Mauritius'),
 ('MV','Maldives'),('MW','Malawi'),('MX','Mexico'),('MY','Malaysia'),('MZ','Mozambique'),('NA','Namibia'),
 ('NC','New Caledonia'),('NE','Niger'),('NF','Norfolk Island'),('NG','Nigeria'),('NI','Nicaragua'),('NL','Netherlands'),
 ('NO','Norway'),('NP','Nepal'),('NR','Nauru'),('NU','Niue'),('NZ','New Zealand'),('OM','Oman'),
 ('PA','Panama'),('PE','Peru'),('PF','French Polynesia'),('PG','Papua New Guinea'),('PH','Philippines'),('PK','Pakistan'),
 ('PL','Poland'),('PM','St. Pierre & Miquelon'),('PN','Pitcairn Islands'),('PR','Puerto Rico'),('PS','Palestinian Territories'),('PT','Portugal'),
 ('PW','Palau'),('PY','Paraguay'),('QA','Qatar'),('RE','Réunion'),('RO','Romania'),('RS','Serbia'),
 ('RU','Russia'),('RW','Rwanda'),('SA','Saudi Arabia'),('SB','Solomon Islands'),('SC','Seychelles'),('SD','Sudan'),
 ('SE','Sweden'),('SG','Singapore'),('SH','St. Helena'),('SI','Slovenia'),('SJ','Svalbard & Jan Mayen'),('SK','Slovakia'),
 ('SL','Sierra Leone'),('SM','San Marino'),('SN','Senegal'),('SO','Somalia'),('SR','Suriname'),('SS','South Sudan'),
 ('ST','São Tomé & Príncipe'),('SV','El Salvador'),('SX','Sint Maarten'),('SY','Syria'),('SZ','Eswatini'),('TC','Turks & Caicos Islands'),
 ('TD','Chad'),('TF','French Southern Territories'),('TG','Togo'),('TH','Thailand'),('TJ','Tajikistan'),('TL','Timor-Leste'),
 ('TM','Turkmenistan'),('TN','Tunisia'),('TO','Tonga'),('TR','Türkiye'),('TT','Trinidad & Tobago'),('TV','Tuvalu'),
 ('TW','Taiwan'),('TZ','Tanzania'),('UA','Ukraine'),('UG','Uganda'),('US','United States'),('UY','Uruguay'),
 ('UZ','Uzbekistan'),('VA','Vatican City'),('VC','St. Vincent & Grenadines'),('VE','Venezuela'),('VG','British Virgin Islands'),('VI','U.S. Virgin Islands'),
 ('VN','Vietnam'),('VU','Vanuatu'),('WF','Wallis & Futuna'),('WS','Samoa'),('XK','Kosovo'),('YE','Yemen'),
 ('YT','Mayotte'),('ZA','South Africa'),('ZM','Zambia'),('ZW','Zimbabwe');
create index fanmap_city_names on public.fanmap_cities(country,lower(name));

-- "Charlotte, NC" at home, "Munich, Germany" abroad. A region code is added only where two
-- cities in one country share a name.
create function public.fanmap_place_name(place public.fanmap_cities) returns text
language sql stable set search_path='' as $$
 select case when place.country='US' then concat_ws(', ',place.name,nullif(place.region,''))
  else concat_ws(', ',
    place.name||case when place.region<>'' and exists(select 1 from public.fanmap_cities twin
      where twin.country=place.country and lower(twin.name)=lower(place.name) and twin.id<>place.id) then ' ('||place.region||')' else '' end,
    coalesce((select n.name from public.fanmap_countries n where n.code=place.country),place.country)) end
$$;
revoke all on function public.fanmap_place_name(public.fanmap_cities) from public,anon,authenticated;

-- City search accepts "Munich", "Munich, Germany" or "Fayetteville, AR".
create or replace function public.fanmap_city_search(q text default '',lat_hint float8 default null,lon_hint float8 default null)
returns table(id integer,label text) language sql stable security definer set search_path='' as $$
 select c.id,public.fanmap_place_name(c)
 from public.fanmap_cities c left join public.fanmap_countries n on n.code=c.country
 cross join (select lower(btrim(split_part(q,',',1))) as town,lower(btrim(split_part(q,',',2))) as area) want
 where (lat_hint is null and length(btrim(q)) between 2 and 100 and length(want.town)>=2
   and (starts_with(lower(c.name),want.town) or starts_with(lower(c.ascii_name),want.town))
   and (want.area='' or starts_with(lower(c.region),want.area) or starts_with(lower(c.country),want.area) or starts_with(lower(coalesce(n.name,'')),want.area)))
 or (lat_hint between -90 and 90 and lon_hint between -180 and 180 and c.lat between lat_hint-0.8 and lat_hint+0.8
   and public.fanmap_city_distance(lat_hint,lon_hint,c.lat,c.lon)<50)
 order by case when lat_hint is not null then public.fanmap_city_distance(lat_hint,lon_hint,c.lat,c.lon) end,
 case when lower(c.name)=want.town or lower(c.ascii_name)=want.town then 0 else 1 end,c.population desc,c.id limit 8
$$;

-- ---------- Messages and reports ----------
alter table public.fanmap_introductions add column sender_seen timestamptz, add column recipient_seen timestamptz;
create table public.fanmap_messages (
 id bigint generated always as identity primary key,
 intro bigint not null references public.fanmap_introductions(id) on delete cascade,
 author uuid not null references auth.users(id) on delete cascade,
 body text not null check(char_length(body) between 1 and 1000),
 sent_at timestamptz not null default clock_timestamp()
);
create index fanmap_messages_thread on public.fanmap_messages(intro,id);
create index fanmap_messages_author on public.fanmap_messages(author,sent_at);
-- Reports outlive the conversation and the accounts involved, so they can still be reviewed.
create table public.fanmap_reports (
 id bigint generated always as identity primary key,
 created_at timestamptz not null default now(),
 team text not null,
 reporter uuid references auth.users(id) on delete set null,
 reported uuid references auth.users(id) on delete set null,
 reason text not null check(reason in ('Harassment or threats','Spam or selling','Fake or misleading profile','Something else')),
 note text check(char_length(note)<=500),
 evidence jsonb not null default '{}'::jsonb,
 status text not null default 'open' check(status in ('open','reviewed','actioned')),
 review_note text
);
create index fanmap_reports_reporter on public.fanmap_reports(reporter,created_at);
create index fanmap_reports_reported on public.fanmap_reports(reported);
alter table public.fanmap_messages enable row level security;
alter table public.fanmap_reports enable row level security;
revoke all on public.fanmap_messages,public.fanmap_reports from public,anon,authenticated;

-- Changing city used to end every connection. It now withdraws pending requests only, so a
-- conversation survives a correction or a move. Pausing introductions or leaving still ends them.
create or replace function public.fanmap_close_introductions() returns trigger language plpgsql security definer set search_path='' as $$
declare keep_connections boolean:=false;
begin
 if tg_op='UPDATE' then keep_connections:=new.intro_alias is not null; end if;
 delete from public.fanmap_introductions i
 where i.team=old.team and old.member_id in(i.sender,i.recipient) and i.status<>'closed'
  and (not keep_connections or i.status='pending');
 return null;
end $$;

-- ---------- Your local network ----------
-- Unchanged rules, plus: suspended accounts are refused, and the reply carries the chosen city's
-- centre (to find listed places near it), its country and the member's introduction name.
create or replace function public.fanmap_local_network(team_key text,operation text default 'read',city_id integer default null,preference text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); mine public.fanmap_local_fans; place public.fanmap_cities; members integer; watch integer; gates integer;
begin
 if not exists(select 1 from auth.users u join public.fanmap_profiles p on p.id=u.id where u.id=uid and u.email_confirmed_at is not null and not coalesce(u.is_anonymous,false)
   and u.deleted_at is null and (u.banned_until is null or u.banned_until<=now())) then raise exception 'Sign in with a verified account.'; end if;
 if not public.fanmap_take_request(uid) then raise exception 'Please try again shortly.'; end if;
 if operation='leave' then delete from public.fanmap_local_fans where member_id=uid and team=team_key; return '{"joined":false}'; end if;
 if not exists(select 1 from public.fanmap_member_state s where s.user_id=uid and (s.state->'myTeams') @> '{}'::jsonb and team_key in(select value from jsonb_each_text(s.state->'myTeams'))) then return '{"joined":false,"follow":true}'; end if;
 if operation='join' then
   insert into public.fanmap_local_fans(member_id,team,city) values(uid,team_key,city_id) on conflict(member_id,team) do update set city=excluded.city,interest=case when fanmap_local_fans.city=excluded.city then fanmap_local_fans.interest end;
 elsif operation='interest' then update public.fanmap_local_fans set interest=preference where member_id=uid and team=team_key;
 elsif operation<>'read' then raise exception 'Unknown network action.'; end if;
 select * into mine from public.fanmap_local_fans where member_id=uid and team=team_key;
 if not found then return '{"joined":false}'; end if;
 select * into strict place from public.fanmap_cities where id=mine.city;
 select count(*),count(*) filter(where m.interest='Watch party'),count(*) filter(where m.interest='Tailgate')
 into members,watch,gates from public.fanmap_local_fans m join public.fanmap_cities c on c.id=m.city
 join public.fanmap_member_state s on s.user_id=m.member_id
 where m.team=team_key and team_key in(select value from jsonb_each_text(s.state->'myTeams'))
 and c.lat between place.lat-0.37 and place.lat+0.37 and public.fanmap_city_distance(place.lat,place.lon,c.lat,c.lon)<=25;
 return jsonb_build_object('joined',true,'city',public.fanmap_place_name(place),'country',place.country,
 'at',jsonb_build_array(round(place.lat::numeric,3),round(place.lon::numeric,3)),
 'members',case when members>=10 then members end,'watch',case when watch>=10 then watch end,
 'tailgate',case when gates>=10 then gates end,'interest',mine.interest,'nickname',mine.intro_alias);
end $$;

-- ---------- Introductions ----------
-- Fans who introduced themselves are listed nearest first. The search starts at 25 miles and
-- widens to 100 miles, 250 miles and then the member's country until it finds five fans, so a
-- fan in a busy city sees neighbours and a fan abroad still sees the nearest ones.
create or replace function public.fanmap_intros(team_key text,action text default 'read',nickname text default null,peer uuid default null,event_id uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); mine public.fanmap_local_fans; other public.fanmap_local_fans; home public.fanmap_cities; away public.fanmap_cities;
 pair public.fanmap_introductions; cards jsonb; reach integer;
begin
 if not coalesce((public.fanmap_local_network(team_key)->>'joined')::boolean,false) then raise exception 'Join your local fan network first.'; end if;
 select * into strict mine from public.fanmap_local_fans where member_id=uid and team=team_key for share;
 select * into strict home from public.fanmap_cities where id=mine.city;
 if action='enable' then
   if nickname is null or length(btrim(nickname)) not between 2 and 30 or btrim(nickname) !~ '^[[:alnum:] .''_-]+$' then raise exception 'Use a first name or nickname of 2–30 letters, numbers or spaces.'; end if;
   update public.fanmap_local_fans set intro_alias=btrim(nickname) where member_id=uid and team=team_key returning * into mine;
 elsif action='pause' then
   update public.fanmap_local_fans set intro_alias=null where member_id=uid and team=team_key returning * into mine;
 elsif action<>'read' then
   select m.* into other from public.fanmap_local_fans m where m.team=$1 and m.intro_id=peer and m.intro_alias is not null and m.member_id<>uid;
   if mine.intro_alias is null or other.member_id is null then raise exception 'This introduction is unavailable.'; end if;
   select * into strict away from public.fanmap_cities where id=other.city;
   select * into pair from public.fanmap_introductions p where p.team=$1
     and least(p.sender,p.recipient)=least(uid,other.member_id) and greatest(p.sender,p.recipient)=greatest(uid,other.member_id);
   -- A new introduction needs the two fans to be within reach of each other. One that already
   -- exists can always be answered or ended, even after a move.
   if pair.id is null and away.country<>home.country and public.fanmap_city_distance(home.lat,home.lon,away.lat,away.lon)>250 then
     raise exception 'This introduction is unavailable.';
   end if;
   if action='request' then
     insert into public.fanmap_introductions(team,sender,recipient,status) values(team_key,uid,other.member_id,'pending') on conflict do nothing;
   elsif action='accept' then
     update public.fanmap_introductions set status='accepted' where team=team_key and sender=other.member_id and recipient=uid and status='pending';
   elsif action='close' then
     -- Taking back your own pending request removes it. Hide, Decline and Remove keep the pair hidden
     -- and delete their conversation.
     delete from public.fanmap_introductions where team=team_key and sender=uid and recipient=other.member_id and status='pending';
     if not found then
       insert into public.fanmap_introductions(team,sender,recipient,status) values(team_key,uid,other.member_id,'closed')
         on conflict(team,(least(sender,recipient)),(greatest(sender,recipient))) do update set status='closed',sender_event=null,recipient_event=null;
       delete from public.fanmap_messages where intro=pair.id;
     end if;
   elsif action='invite' then
     if not exists(select 1 from public.fanmap_gatherings g where g.id=event_id and g.team_key=$1 and g.host_id=uid and not g.cancelled and g.starts_at>now()) then raise exception 'Choose an upcoming event you host.'; end if;
     update public.fanmap_introductions set sender_event=case when sender=uid then event_id else sender_event end,
       recipient_event=case when recipient=uid then event_id else recipient_event end
       where team=team_key and status='accepted' and uid in(sender,recipient) and other.member_id in(sender,recipient);
     if not found then raise exception 'Accept the introduction before sending an invitation.'; end if;
   else raise exception 'Unknown introduction action.'; end if;
 end if;
 if mine.intro_alias is null then return '{"enabled":false}'; end if;
 with fans as (
   select m.intro_id,m.intro_alias,m.interest,c as place,m.city=mine.city as same_city,
    public.fanmap_city_distance(home.lat,home.lon,c.lat,c.lon) as miles,
    p.id as pair_id,p.status,p.sender,p.recipient,p.sender_event,p.recipient_event,p.sender_seen,p.recipient_seen
   from public.fanmap_local_fans m join public.fanmap_cities c on c.id=m.city
   join auth.users u on u.id=m.member_id and u.deleted_at is null and (u.banned_until is null or u.banned_until<=now())
   left join public.fanmap_introductions p on p.team=m.team and least(uid,m.member_id)=least(p.sender,p.recipient) and greatest(uid,m.member_id)=greatest(p.sender,p.recipient)
   where m.team=$1 and m.member_id<>uid and m.intro_alias is not null and p.status is distinct from 'closed'
 ), ranked as (
   select f.*,case when f.miles<=25 then 0 when f.miles<=100 then 1 when f.miles<=250 then 2 when (f.place).country=home.country then 3 end as band from fans f
 ), ring as (
   select coalesce((select min(t.band) from (select r.band,count(*) over(order by r.band) as running from ranked r where r.band is not null) t where t.running>=5),3) as widest
 )
 select coalesce(jsonb_agg(to_jsonb(item)-'widest' order by item.priority,item.miles,item.name,item.id),'[]'),max(item.widest) into cards,reach from (
   select r.intro_id as id,r.intro_alias as name,r.interest,
    case when r.status='accepted' then 'connected' when r.sender=uid then 'sent' when r.recipient=uid then 'received' else 'available' end as state,
    case when r.recipient=uid and r.status='pending' then 0 when r.status='accepted' then 1 when r.sender=uid then 2 else 3 end as priority,
    g.id as invite,g.title as event_title,
    public.fanmap_place_name(r.place) as city,r.band,
    case when r.same_city then 0 when r.miles<50 then greatest(5,round(r.miles/5)*5) when r.miles<250 then round(r.miles/10)*10 else round(r.miles/50)*50 end::integer as miles,
    case when r.status='accepted' then (select count(*) from public.fanmap_messages x where x.intro=r.pair_id and x.author<>uid
      and x.sent_at>coalesce(case when r.sender=uid then r.sender_seen else r.recipient_seen end,'-infinity'))::integer else 0 end as unread,
    ring.widest
   from ranked r cross join ring
   left join public.fanmap_gatherings g on r.status='accepted' and g.id=case when r.sender=uid then r.recipient_event else r.sender_event end and not g.cancelled and g.starts_at>now()
   where r.status is not null or r.band<=ring.widest
   order by priority,r.miles,r.intro_alias,r.intro_id limit 100
 ) item;
 return jsonb_build_object('enabled',true,'nickname',mine.intro_alias,'fans',cards,'reach',coalesce(reach,3),
  'city',public.fanmap_place_name(home),'country',home.country,
  'country_name',coalesce((select n.name from public.fanmap_countries n where n.code=home.country),home.country));
end $$;

-- ---------- Conversations ----------
-- Two fans can write to each other only after one said hello and the other accepted.
create function public.fanmap_thread(team_key text,peer uuid,message text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); other public.fanmap_local_fans; pair public.fanmap_introductions; words text; lately integer; today integer;
begin
 if not coalesce((public.fanmap_local_network(team_key)->>'joined')::boolean,false) then raise exception 'Join your local fan network first.'; end if;
 select m.* into other from public.fanmap_local_fans m where m.team=$1 and m.intro_id=peer and m.member_id<>uid;
 if other.member_id is not null then
   select * into pair from public.fanmap_introductions p where p.team=$1 and p.status='accepted'
     and least(p.sender,p.recipient)=least(uid,other.member_id) and greatest(p.sender,p.recipient)=greatest(uid,other.member_id) for update;
 end if;
 if pair.id is null then raise exception 'Connect with this fan before sending a message.'; end if;
 if message is not null then
   -- Tabs become spaces, other control characters go, and long runs of blank lines are trimmed.
   words:=btrim(regexp_replace(regexp_replace(replace(message,E'\t',' '),'[\x01-\x09\x0B-\x1F\x7F]','','g'),'\n{3,}',E'\n\n','g'));
   if char_length(words) not between 1 and 1000 then raise exception 'Write a message of up to 1,000 characters.'; end if;
   select count(*) filter(where x.sent_at>now()-interval '1 minute'),count(*) into lately,today
     from public.fanmap_messages x where x.author=uid and x.sent_at>now()-interval '1 day';
   if lately>=10 or today>=300 then raise exception 'You are sending messages very quickly. Try again in a minute.'; end if;
   insert into public.fanmap_messages(intro,author,body) values(pair.id,uid,words);
 end if;
 update public.fanmap_introductions set sender_seen=case when sender=uid then clock_timestamp() else sender_seen end,
   recipient_seen=case when recipient=uid then clock_timestamp() else recipient_seen end where id=pair.id;
 return jsonb_build_object('name',other.intro_alias,
   'city',(select public.fanmap_place_name(c) from public.fanmap_cities c where c.id=other.city),
   'messages',(select coalesce(jsonb_agg(jsonb_build_object('id',x.id,'mine',x.author=uid,'body',x.body,'at',x.sent_at) order by x.id),'[]')
     from (select * from public.fanmap_messages y where y.intro=pair.id order by y.id desc limit 200) x));
end $$;

-- A report records what was said, hides the two fans from each other and deletes the conversation.
create function public.fanmap_report(team_key text,peer uuid,why text,details text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); mine public.fanmap_local_fans; other public.fanmap_local_fans; pair public.fanmap_introductions;
begin
 if not coalesce((public.fanmap_local_network(team_key)->>'joined')::boolean,false) then raise exception 'Join your local fan network first.'; end if;
 select * into strict mine from public.fanmap_local_fans where member_id=uid and team=team_key;
 select m.* into other from public.fanmap_local_fans m where m.team=$1 and m.intro_id=peer and m.member_id<>uid;
 if other.member_id is null then raise exception 'This fan is no longer listed.'; end if;
 if why is null or why not in ('Harassment or threats','Spam or selling','Fake or misleading profile','Something else') then raise exception 'Choose a reason for the report.'; end if;
 if (select count(*) from public.fanmap_reports r where r.reporter=uid and r.created_at>now()-interval '1 day')>=10 then
   raise exception 'You have sent several reports today. Email Fan Map if you need more help.';
 end if;
 select * into pair from public.fanmap_introductions p where p.team=$1
   and least(p.sender,p.recipient)=least(uid,other.member_id) and greatest(p.sender,p.recipient)=greatest(uid,other.member_id);
 insert into public.fanmap_reports(team,reporter,reported,reason,note,evidence)
 values(team_key,uid,other.member_id,why,nullif(btrim(left(coalesce(details,''),500)),''),jsonb_build_object(
   'reporter_name',mine.intro_alias,'reported_name',other.intro_alias,
   'reported_city',(select public.fanmap_place_name(c) from public.fanmap_cities c where c.id=other.city),
   'connection',coalesce(pair.status,'none'),
   'messages',(select coalesce(jsonb_agg(jsonb_build_object('from',case when x.author=uid then 'reporter' else 'reported' end,'body',x.body,'at',x.sent_at) order by x.id),'[]')
     from (select * from public.fanmap_messages y where y.intro=pair.id order by y.id desc limit 50) x)));
 insert into public.fanmap_introductions(team,sender,recipient,status) values(team_key,uid,other.member_id,'closed')
   on conflict(team,(least(sender,recipient)),(greatest(sender,recipient))) do update set status='closed',sender_event=null,recipient_event=null;
 delete from public.fanmap_messages where intro=pair.id;
 return '{"reported":true}';
end $$;

-- What is waiting for the signed-in member, by team: hellos to answer and unread messages.
-- Fans whose accounts are suspended are left out, as they are in the list, so nothing is counted
-- that the member cannot open.
create function public.fanmap_network_summary() returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_object_agg(t.team,jsonb_build_object('hello',t.hello,'unread',t.unread)) filter(where t.hello>0 or t.unread>0),'{}'::jsonb) from (
   select p.team,
    count(*) filter(where p.status='pending' and p.recipient=auth.uid())::integer as hello,
    coalesce(sum((select count(*) from public.fanmap_messages x where x.intro=p.id and x.author<>auth.uid()
      and x.sent_at>coalesce(case when p.sender=auth.uid() then p.sender_seen else p.recipient_seen end,'-infinity'))) filter(where p.status='accepted'),0)::integer as unread
   from public.fanmap_introductions p
   join auth.users u on u.id=case when p.sender=auth.uid() then p.recipient else p.sender end
     and u.deleted_at is null and (u.banned_until is null or u.banned_until<=now())
   where auth.uid() in(p.sender,p.recipient) and p.status<>'closed' group by p.team) t
$$;
revoke all on function public.fanmap_thread(text,uuid,text),public.fanmap_report(text,uuid,text,text),public.fanmap_network_summary() from public,anon,authenticated;
grant execute on function public.fanmap_thread(text,uuid,text),public.fanmap_report(text,uuid,text,text),public.fanmap_network_summary() to authenticated;
