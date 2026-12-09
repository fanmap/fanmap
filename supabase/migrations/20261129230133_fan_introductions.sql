alter table public.fanmap_local_fans add column intro_alias text check(char_length(intro_alias) between 2 and 30),
 add column intro_id uuid not null default gen_random_uuid() unique;
create table public.fanmap_introductions (
 team text not null, sender uuid not null references auth.users on delete cascade,
 recipient uuid not null references auth.users on delete cascade, status text not null check(status in ('pending','accepted','closed')),
 sender_event uuid references public.fanmap_gatherings on delete set null, recipient_event uuid references public.fanmap_gatherings on delete set null,
 check(sender<>recipient)
);
create unique index fanmap_intro_pair on public.fanmap_introductions(team,least(sender,recipient),greatest(sender,recipient));
alter table public.fanmap_introductions enable row level security;
revoke all on public.fanmap_introductions from public,anon,authenticated;
create function public.fanmap_close_introductions() returns trigger language plpgsql security definer set search_path='' as $$
begin
 update public.fanmap_introductions set status='closed',sender_event=null,recipient_event=null
 where team=old.team and old.member_id in(sender,recipient);
 return null;
end $$;
create trigger local_intro_leave after delete on public.fanmap_local_fans for each row execute function public.fanmap_close_introductions();
create trigger local_intro_pause after update on public.fanmap_local_fans for each row
 when (old.city<>new.city or (old.intro_alias is not null and new.intro_alias is null)) execute function public.fanmap_close_introductions();
revoke all on function public.fanmap_close_introductions() from public,anon,authenticated;

create function public.fanmap_intros(team_key text,action text default 'read',nickname text default null,peer uuid default null,event_id uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); mine public.fanmap_local_fans; other_id uuid; home public.fanmap_cities; cards jsonb;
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
   select m.member_id into other_id from public.fanmap_local_fans m join public.fanmap_cities c on c.id=m.city
    where m.team=team_key and m.intro_id=peer and m.intro_alias is not null and m.member_id<>uid
    and public.fanmap_city_distance(home.lat,home.lon,c.lat,c.lon)<=25;
   if mine.intro_alias is null or other_id is null then raise exception 'This introduction is unavailable.'; end if;
   if action='request' then
     insert into public.fanmap_introductions(team,sender,recipient,status) values(team_key,uid,other_id,'pending') on conflict do nothing;
   elsif action='accept' then
     update public.fanmap_introductions set status='accepted' where team=team_key and sender=other_id and recipient=uid and status='pending';
   elsif action='close' then
     insert into public.fanmap_introductions(team,sender,recipient,status) values(team_key,uid,other_id,'closed')
       on conflict(team,(least(sender,recipient)),(greatest(sender,recipient))) do update set status='closed',sender_event=null,recipient_event=null;
   elsif action='invite' then
     if not exists(select 1 from public.fanmap_gatherings g where g.id=event_id and g.team_key=$1 and g.host_id=uid and not g.cancelled and g.starts_at>now()) then raise exception 'Choose an upcoming event you host.'; end if;
     update public.fanmap_introductions set sender_event=case when sender=uid then event_id else sender_event end,
       recipient_event=case when recipient=uid then event_id else recipient_event end
       where team=team_key and status='accepted' and uid in(sender,recipient) and other_id in(sender,recipient);
     if not found then raise exception 'Accept the introduction before sending an invitation.'; end if;
   else raise exception 'Unknown introduction action.'; end if;
 end if;
 if mine.intro_alias is null then return '{"enabled":false}'; end if;
 select coalesce(jsonb_agg(to_jsonb(item) order by priority,name),'[]') into cards from (
   select m.intro_id as id,m.intro_alias as name,m.interest,
    case when p.status='accepted' then 'connected' when p.sender=uid then 'sent' when p.recipient=uid then 'received' else 'available' end as state,
    case when p.recipient=uid and p.status='pending' then 0 when p.status='accepted' then 1 when p.sender=uid then 2 else 3 end as priority,
    g.id as invite,g.title as event_title
   from public.fanmap_local_fans m join public.fanmap_cities c on c.id=m.city
   left join public.fanmap_introductions p on p.team=m.team and least(uid,m.member_id)=least(p.sender,p.recipient) and greatest(uid,m.member_id)=greatest(p.sender,p.recipient)
   left join public.fanmap_gatherings g on p.status='accepted' and g.id=case when p.sender=uid then p.recipient_event else p.sender_event end and not g.cancelled and g.starts_at>now()
   where m.team=team_key and m.member_id<>uid and m.intro_alias is not null and p.status is distinct from 'closed'
    and c.lat between home.lat-0.37 and home.lat+0.37 and public.fanmap_city_distance(home.lat,home.lon,c.lat,c.lon)<=25
   order by priority,m.intro_alias,m.intro_id limit 100
 ) item;
 return jsonb_build_object('enabled',true,'nickname',mine.intro_alias,'fans',cards);
end $$;
revoke all on function public.fanmap_intros(text,text,text,uuid,uuid) from public,anon,authenticated;
grant execute on function public.fanmap_intros(text,text,text,uuid,uuid) to authenticated;
