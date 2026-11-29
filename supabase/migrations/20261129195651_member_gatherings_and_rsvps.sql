create table public.fanmap_gatherings (
 id uuid primary key,
 host_id uuid not null references public.fanmap_profiles(id) on delete cascade,
 team_key text not null,
 kind text not null check (kind in ('Watch party','Tailgate','Alumni gathering')),
 title text not null check (length(title) between 2 and 100),
 place text not null check (length(place) between 2 and 150),
 address text not null check (length(address) between 3 and 240),
 details text not null default '' check (length(details)<=1000),
 starts_at timestamptz not null,
 cancelled boolean not null default false,
 created_at timestamptz not null default now()
);
create index fanmap_gatherings_team_time on public.fanmap_gatherings(team_key,starts_at);
create table public.fanmap_gathering_rsvps (
 gathering_id uuid not null references public.fanmap_gatherings(id) on delete cascade,
 member_id uuid not null references public.fanmap_profiles(id) on delete cascade,
 response text not null check(response in ('Going','Interested','Not going')),
 primary key (gathering_id,member_id)
);
alter table public.fanmap_gatherings enable row level security;
alter table public.fanmap_gathering_rsvps enable row level security;
revoke all on public.fanmap_gatherings,public.fanmap_gathering_rsvps from public,anon,authenticated;
grant select,insert,update on public.fanmap_gatherings,public.fanmap_gathering_rsvps to service_role;
create function public.fanmap_list_gatherings(team text,viewer uuid) returns jsonb
language sql stable security invoker set search_path='' as $$
 select coalesce(jsonb_agg(to_jsonb(item) order by starts_at),'[]'::jsonb) from (
 select g.id,g.kind,g.title,g.place,g.address,g.details,g.starts_at,g.cancelled,g.host_id=viewer as hosting,
   (select count(*) from public.fanmap_gathering_rsvps r where r.gathering_id=g.id and r.response='Going') as going,
   (select response from public.fanmap_gathering_rsvps r where r.gathering_id=g.id and r.member_id=viewer) as response
 from public.fanmap_gatherings g where g.team_key=team and g.starts_at>=now()
 order by g.starts_at,g.id limit 100) item
$$;
create function public.fanmap_set_rsvp(gathering uuid, viewer uuid, choice text) returns boolean
language plpgsql security invoker set search_path='' as $$
begin
 perform 1 from public.fanmap_gatherings where id=gathering and starts_at>now() and not cancelled for share;
 if not found then return false; end if;
 insert into public.fanmap_gathering_rsvps(gathering_id,member_id,response) values(gathering,viewer,choice)
 on conflict(gathering_id,member_id) do update set response=excluded.response;
 return true;
end;
$$;
revoke all on function public.fanmap_list_gatherings(text,uuid),public.fanmap_set_rsvp(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.fanmap_list_gatherings(text,uuid),public.fanmap_set_rsvp(uuid,uuid,text) to service_role;
