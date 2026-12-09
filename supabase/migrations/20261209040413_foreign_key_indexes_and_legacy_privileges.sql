-- Cover every foreign key the advisor reported.
create index if not exists fanmap_gathering_rsvps_member_idx on public.fanmap_gathering_rsvps(member_id);
create index if not exists fanmap_gatherings_host_idx on public.fanmap_gatherings(host_id);
create index if not exists fanmap_gatherings_network_city_idx on public.fanmap_gatherings(network_city);
create index if not exists fanmap_introductions_sender_idx on public.fanmap_introductions(sender);
create index if not exists fanmap_introductions_recipient_idx on public.fanmap_introductions(recipient);
create index if not exists fanmap_introductions_sender_event_idx on public.fanmap_introductions(sender_event);
create index if not exists fanmap_introductions_recipient_event_idx on public.fanmap_introductions(recipient_event);
create index if not exists fanmap_local_fans_city_idx on public.fanmap_local_fans(city);
create index if not exists idx_events_organization on public.events(organization_id);
create index if not exists idx_events_venue on public.events(venue_id);
-- The original directory tables stay for the planned normalized schema. The app does not
-- use them yet, so browser roles keep read access only.
revoke insert, update, delete, truncate, references, trigger on public.leagues, public.teams, public.organizations, public.venues, public.events from anon, authenticated;
alter function public.set_updated_at() set search_path = '';
