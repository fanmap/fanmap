-- City centroids only. Personal GPS coordinates are never persisted.
create table public.fanmap_cities (
  id integer primary key, name text not null, ascii_name text not null,
  region text not null, country text not null, lat real not null, lon real not null, population bigint not null
);
create index fanmap_city_lat on public.fanmap_cities(lat);
create table public.fanmap_local_fans (
  member_id uuid references auth.users(id) on delete cascade,
  team text not null, city integer not null references public.fanmap_cities,
  interest text check (interest in ('Watch party','Tailgate')),
  primary key(member_id, team)
);
create index fanmap_local_team_city on public.fanmap_local_fans(team,city);
alter table public.fanmap_cities enable row level security;
alter table public.fanmap_local_fans enable row level security;
revoke all on public.fanmap_cities,public.fanmap_local_fans from public,anon,authenticated;
create function public.fanmap_city_distance(a float8,b float8,c float8,d float8) returns float8
language sql immutable strict set search_path='' as $$
 select 7917.52*asin(sqrt(least(1.0,power(sin(radians(c-a)/2),2)+cos(radians(a))*cos(radians(c))*power(sin(radians(d-b)/2),2))))
$$;
create function public.fanmap_city_search(q text default '',lat_hint float8 default null,lon_hint float8 default null)
returns table(id integer,label text) language sql stable security definer set search_path='' as $$
 select c.id,concat_ws(', ',c.name,nullif(c.region,''),c.country)
 from public.fanmap_cities c
 where (lat_hint is null and length(btrim(q)) between 2 and 100 and
   (starts_with(lower(concat_ws(', ',c.name,c.region,c.country)),lower(btrim(q))) or starts_with(lower(c.ascii_name),lower(btrim(q)))))
 or (lat_hint between -90 and 90 and lon_hint between -180 and 180 and c.lat between lat_hint-0.8 and lat_hint+0.8
   and public.fanmap_city_distance(lat_hint,lon_hint,c.lat,c.lon)<50)
 order by case when lat_hint is not null then public.fanmap_city_distance(lat_hint,lon_hint,c.lat,c.lon) end,
 case when lower(c.name)=lower(btrim(q)) then 0 else 1 end,c.population desc,c.id limit 8
$$;
create function public.fanmap_local_network(team_key text,operation text default 'read',city_id integer default null,preference text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); mine public.fanmap_local_fans; place public.fanmap_cities; members integer; watch integer; gates integer;
begin
 if not exists(select 1 from auth.users u join public.fanmap_profiles p on p.id=u.id where u.id=uid and u.email_confirmed_at is not null and not coalesce(u.is_anonymous,false)) then raise exception 'Sign in with a verified account.'; end if;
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
 return jsonb_build_object('joined',true,'city',concat_ws(', ',place.name,nullif(place.region,''),place.country),
 'members',case when members>=10 then members end,'watch',case when watch>=10 then watch end,
 'tailgate',case when gates>=10 then gates end,'interest',mine.interest);
end $$;
revoke all on function public.fanmap_city_search(text,float8,float8),public.fanmap_city_distance(float8,float8,float8,float8),public.fanmap_local_network(text,text,integer,text) from public,anon,authenticated;
grant execute on function public.fanmap_city_search(text,float8,float8),public.fanmap_local_network(text,text,integer,text) to authenticated;
