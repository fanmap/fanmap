'use strict';
// Applies every migration to an in-process Postgres (PGlite) and runs the SQL integration tests,
// so database changes can be checked before they reach the live project.
// The scaffold stands in for what Supabase provides: the API roles, the auth schema and the five
// original directory tables that were created before the first migration.
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {PGlite}=require('@electric-sql/pglite');
const root=path.resolve(__dirname,'..'),read=file=>fs.readFileSync(path.join(root,file),'utf8');
const scaffold=`
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create schema auth; create schema extensions;
grant usage on schema public, auth to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
create table auth.users (id uuid primary key default gen_random_uuid(), instance_id uuid, aud text, role text, email text, email_confirmed_at timestamptz,
  confirmation_sent_at timestamptz, last_sign_in_at timestamptz, raw_user_meta_data jsonb, raw_app_meta_data jsonb,
  is_anonymous boolean not null default false, banned_until timestamptz, deleted_at timestamptz, created_at timestamptz default now());
create table auth.sessions (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade, not_after timestamptz);
create function auth.uid() returns uuid language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''), (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'))::uuid $$;
grant select on auth.users, auth.sessions to service_role;
-- Legacy five-table directory schema as it exists in production (empty, public read).
create table public.leagues (id bigint generated always as identity primary key, name text not null unique, sport text not null, created_at timestamptz not null default now());
create table public.teams (id bigint generated always as identity primary key, league_id bigint not null references public.leagues(id), name text not null, official_website text, created_at timestamptz not null default now());
create table public.organizations (id bigint generated always as identity primary key, team_id bigint not null references public.teams(id), org_name text not null,
  org_type text not null default 'fan_club', website text, contact_name text, contact_email text, contact_phone text, social_links jsonb, city text, region text, country text default 'USA',
  lat double precision, lng double precision, source text, source_url text, source_year integer, verification_status text not null default 'unverified', verified_date date, notes text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table public.venues (id bigint generated always as identity primary key, name text not null, address text, city text, region text, country text default 'USA', lat double precision, lng double precision, website text, phone text, status text not null default 'open', created_at timestamptz not null default now());
create table public.events (id bigint generated always as identity primary key, organization_id bigint references public.organizations(id), team_id bigint not null references public.teams(id), venue_id bigint references public.venues(id),
  event_type text not null default 'watch_party', location_name text, location_address text, lat double precision, lng double precision, starts_at timestamptz, recurring_note text, notes text, created_at timestamptz not null default now());
create index idx_events_geo on public.events(lat,lng); create index idx_events_team on public.events(team_id);
create index idx_orgs_city on public.organizations(city); create index idx_orgs_geo on public.organizations(lat,lng); create index idx_orgs_team on public.organizations(team_id);
create index idx_teams_league on public.teams(league_id); create index idx_venues_geo on public.venues(lat,lng);
alter table public.leagues enable row level security; alter table public.teams enable row level security; alter table public.organizations enable row level security;
alter table public.venues enable row level security; alter table public.events enable row level security;
create policy "public read leagues" on public.leagues for select using (true); create policy "public read teams" on public.teams for select using (true);
create policy "public read orgs" on public.organizations for select using (true); create policy "public read venues" on public.venues for select using (true);
create policy "public read events" on public.events for select using (true);
create function public.set_updated_at() returns trigger language plpgsql as $$ begin new.updated_at = now(); return new; end $$;
create trigger trg_orgs_updated before update on public.organizations for each row execute function public.set_updated_at();
`;
const suites=['tests/local-network.sql','supabase/tests/session-security.sql','supabase/tests/profiles-and-introductions.sql','supabase/tests/fan-network.sql'];

test('every migration applies in order and the SQL integration tests pass',async()=>{
  const db=new PGlite();
  await db.exec(scaffold);
  const migrations=fs.readdirSync(path.join(root,'supabase/migrations')).filter(name=>name.endsWith('.sql')).sort();
  assert.ok(migrations.length>=15);
  for(const name of migrations){
    try{await db.exec(read('supabase/migrations/'+name));}
    catch(error){assert.fail('Migration '+name+' failed: '+error.message);}
  }
  for(const file of suites){
    let rows;
    try{rows=(await db.exec(read(file))).flatMap(result=>result.rows||[]);}
    catch(error){assert.fail(file+' failed: '+error.message);}
    assert.match(String(rows.at(-1)?.result),/^pass/i,file);
  }
  await db.close();
});
