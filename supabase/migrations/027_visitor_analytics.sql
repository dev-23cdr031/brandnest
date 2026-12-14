-- Consent-first analytics. Apply using Supabase SQL Editor or your migration pipeline.
begin;
create table public.analytics_settings (
  id boolean primary key default true check(id),
  enabled boolean not null default true,
  sample_rate double precision not null default 1 check(sample_rate between 0 and 1),
  heartbeat_seconds integer not null default 30 check(heartbeat_seconds between 15 and 120),
  retention_days integer not null default 90 check(retention_days between 1 and 90),
  track_clicks boolean not null default true,
  track_scroll boolean not null default true,
  track_performance boolean not null default true,
  conversions text[] not null default array['contact_submitted','application_submitted','order_submitted','service_enquiry','signup_success','login_success','whatsapp_click','phone_click','email_click'],
  updated_at timestamptz not null default now()
);
insert into public.analytics_settings(id) values(true);
create table public.analytics_visitors (
  id uuid primary key default gen_random_uuid(), first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now(), consented boolean not null default false,
  token_hash text not null unique
);
create table public.analytics_consent (
  id uuid primary key default gen_random_uuid(), visitor_id uuid not null references public.analytics_visitors on delete cascade,
  granted boolean not null, version text not null default '2026-12-13', created_at timestamptz not null default now()
);
create table public.analytics_sessions (
  id uuid primary key default gen_random_uuid(), visitor_id uuid not null references public.analytics_visitors on delete cascade,
  token_hash text not null unique,
  started_at timestamptz not null default now(), last_active_at timestamptz not null default now(), ended_at timestamptz,
  entry_page text not null, current_page text not null, source text not null default 'Direct',
  referrer text not null default '', campaign jsonb not null default '{}', device jsonb not null default '{}',
  authenticated boolean, "returning" boolean not null default false,
  duration_seconds double precision not null default 0, active_seconds double precision not null default 0,
  page_count integer not null default 0, converted boolean not null default false,
  score integer not null default 0, status text not null default 'active',
  country text not null default 'Unknown', region text not null default 'Unknown', city text not null default 'Unknown'
);
create table public.analytics_page_views (
  id uuid primary key, session_id uuid not null references public.analytics_sessions on delete cascade,
  path text not null, entered_at timestamptz not null, exited_at timestamptz,
  duration_seconds double precision not null default 0, active_seconds double precision not null default 0,
  max_scroll double precision not null default 0
);
create table public.analytics_events (
  id uuid primary key, session_id uuid not null references public.analytics_sessions on delete cascade,
  page_id uuid not null, type text not null, path text not null, at timestamptz not null,
  received_at timestamptz not null default now(), data jsonb not null default '{}'
);
-- Specialized event stores share the deduplicated event key. No user input values are stored.
create table public.analytics_scroll_events (id uuid primary key references public.analytics_events on delete cascade, session_id uuid not null references public.analytics_sessions on delete cascade, page_id uuid not null, depth double precision not null default 0, milestone integer, section text, visible_seconds double precision not null default 0);
create table public.analytics_click_events (id uuid primary key references public.analytics_events on delete cascade, session_id uuid not null references public.analytics_sessions on delete cascade, page_id uuid not null, element text, kind text, x double precision, y double precision);
create table public.analytics_conversions (id uuid primary key references public.analytics_events on delete cascade, session_id uuid not null references public.analytics_sessions on delete cascade, name text not null, confirmed boolean not null default false);
create table public.analytics_form_events (id uuid primary key references public.analytics_events on delete cascade, session_id uuid not null references public.analytics_sessions on delete cascade, form text not null, stage text not null, category text);
create table public.analytics_performance (id uuid primary key references public.analytics_events on delete cascade, session_id uuid not null references public.analytics_sessions on delete cascade, lcp double precision, inp double precision, cls double precision, load_ms double precision, category text);
create table public.analytics_daily_summary (day date primary key, sessions bigint not null, visitors bigint not null, page_views bigint not null, conversions bigint not null, active_seconds double precision not null, updated_at timestamptz not null default now());
create table public.analytics_rate_limits (key text primary key, window_at timestamptz not null default now(), hits integer not null default 1);
create index analytics_sessions_date_idx on public.analytics_sessions(started_at desc);
create index analytics_sessions_visitor_idx on public.analytics_sessions(visitor_id, started_at desc);
create index analytics_sessions_live_idx on public.analytics_sessions(last_active_at desc);
create index analytics_sessions_source_idx on public.analytics_sessions(source);
create index analytics_pages_session_idx on public.analytics_page_views(session_id, entered_at);
create index analytics_events_session_idx on public.analytics_events(session_id, at);
create index analytics_events_date_idx on public.analytics_events(received_at);
create index analytics_consent_visitor_idx on public.analytics_consent(visitor_id);
create index analytics_scroll_session_idx on public.analytics_scroll_events(session_id);
create index analytics_click_session_idx on public.analytics_click_events(session_id);
create index analytics_conversion_session_idx on public.analytics_conversions(session_id);
create index analytics_form_session_idx on public.analytics_form_events(session_id);
create index analytics_performance_session_idx on public.analytics_performance(session_id);

create function public.analytics_is_admin() returns boolean language sql stable security definer set search_path = public as $$
  select exists(select 1 from auth.users where id=auth.uid() and lower(email)=any(array[
    'devdharrshans.23csd@kongu.edu','divyadharshinis.23csd@kongu.edu','anusreed.23csd@kongu.edu',
    'arvind.23cse@kongu.edu','avaneeshr.23csd@kongu.edu','ishhhu.10@gmail.com']));
$$;
revoke all on function public.analytics_is_admin() from public, anon;
grant execute on function public.analytics_is_admin() to authenticated, service_role;
do $$ declare t text; begin
  foreach t in array array['analytics_settings','analytics_visitors','analytics_sessions','analytics_page_views','analytics_events','analytics_scroll_events','analytics_click_events','analytics_conversions','analytics_form_events','analytics_performance','analytics_daily_summary','analytics_consent','analytics_rate_limits'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('revoke all on public.%I from anon, authenticated',t);
    execute format('grant all on public.%I to service_role',t);
    if t <> 'analytics_rate_limits' then
      execute format('grant select on public.%I to authenticated',t);
      execute format('create policy admin_read on public.%I for select to authenticated using (public.analytics_is_admin())',t);
    end if;
  end loop;
end $$;

-- Atomic shared rate limit, including across serverless instances. Hash keys only, never IP addresses.
create function public.analytics_rate_limit(p_key text, p_limit integer) returns boolean language plpgsql security definer set search_path=public as $$
declare n integer; begin
  insert into analytics_rate_limits(key) values(p_key) on conflict(key) do update set
    hits=case when analytics_rate_limits.window_at < now()-interval '1 minute' then 1 else analytics_rate_limits.hits+1 end,
    window_at=case when analytics_rate_limits.window_at < now()-interval '1 minute' then now() else analytics_rate_limits.window_at end returning hits into n;
  return n <= p_limit;
end $$;

-- One transactional write per batch. Only trusted server code can execute this function.
create function public.analytics_ingest(p_visitor uuid, p_session uuid, p_events jsonb, p_confirmed boolean default false)
returns integer language plpgsql security definer set search_path=public as $$
declare e jsonb; d jsonb; eid uuid; pid uuid; et text; stamp timestamptz; inserted integer; accepted integer:=0; dur double precision; act double precision; conf boolean;
begin
  perform 1 from analytics_sessions s join analytics_visitors v on v.id=s.visitor_id
    where s.id=p_session and v.id=p_visitor and v.consented and s.ended_at is null and s.last_active_at > now()-interval '31 minutes' for update of s;
  if not found then raise exception 'Invalid or expired analytics session'; end if;
  if not (select enabled from analytics_settings where id) then return 0; end if;
  if jsonb_array_length(p_events)>40 then raise exception 'Batch too large'; end if;
  for e in select value from jsonb_array_elements(p_events) loop
    eid:=(e->>'id')::uuid; pid:=(e->>'page_id')::uuid; et:=e->>'type'; d:=e->'data'; stamp:=(e->>'at')::timestamptz;
    if not (select enabled and
      (track_clicks or et <> 'click') and
      (track_scroll or et not in ('scroll','section')) and
      (track_performance or et not in ('performance','error'))
      from analytics_settings where id) then continue; end if;
    conf:=p_confirmed and et in ('conversion','form_success');
    if et in ('conversion','form_success') then d:=d || jsonb_build_object('confirmed',conf); end if;
    insert into analytics_events(id,session_id,page_id,type,path,at,data) values(eid,p_session,pid,et,e->>'path',stamp,d) on conflict do nothing;
    get diagnostics inserted=row_count;
    if inserted=0 then continue; end if;
    accepted:=accepted+1;
    dur:=least(300,greatest(0,coalesce((d->>'duration_seconds')::double precision,0)));
    act:=least(dur,greatest(0,coalesce((d->>'active_seconds')::double precision,0)));
    if et='page_view' then
      insert into analytics_page_views(id,session_id,path,entered_at) values(pid,p_session,e->>'path',stamp) on conflict do nothing;
      get diagnostics inserted=row_count;
      update analytics_sessions set page_count=page_count+inserted where id=p_session;
    end if;
    if et in ('heartbeat','page_exit','session_end') then
      update analytics_page_views set duration_seconds=duration_seconds+dur,active_seconds=active_seconds+act,
        exited_at=case when et='page_exit' then stamp else exited_at end where id=pid and session_id=p_session;
      update analytics_sessions set duration_seconds=duration_seconds+dur,active_seconds=active_seconds+act where id=p_session;
    end if;
    if et in ('scroll','section') then
      insert into analytics_scroll_events values(eid,p_session,pid,coalesce((d->>'depth')::double precision,0),(d->>'milestone')::integer,d->>'section',coalesce((d->>'visible_seconds')::double precision,0));
      update analytics_page_views set max_scroll=greatest(max_scroll,coalesce((d->>'depth')::double precision,0)) where id=pid and session_id=p_session;
    elsif et='click' then
      insert into analytics_click_events values(eid,p_session,pid,d->>'element',d->>'kind',(d->>'x')::double precision,(d->>'y')::double precision);
    elsif et='conversion' then
      if (d->>'name')=any((select conversions from analytics_settings where id)::text[]) then
        insert into analytics_conversions values(eid,p_session,d->>'name',conf);
        if conf then update analytics_sessions set converted=true where id=p_session; end if;
      end if;
    elsif et like 'form_%' then
      insert into analytics_form_events values(eid,p_session,coalesce(d->>'form','unknown'),et,d->>'category');
    elsif et in ('performance','error') then
      insert into analytics_performance values(eid,p_session,(d->>'lcp')::double precision,(d->>'inp')::double precision,(d->>'cls')::double precision,(d->>'load_ms')::double precision,d->>'category');
    end if;
    update analytics_sessions set last_active_at=now(), current_page=e->>'path',
      ended_at=case when et='session_end' then now() else ended_at end,
      status=case when et='session_end' then 'offline' else coalesce(d->>'status','active') end where id=p_session;
  end loop;
  update analytics_sessions set score=least(100,floor(active_seconds/6+page_count*5+case when converted then 40 else 0 end)) where id=p_session;
  update analytics_visitors set last_seen=now() where id=p_visitor;
  return accepted;
end $$;

create function public.analytics_maintenance() returns jsonb language plpgsql security definer set search_path=public as $$
declare days integer; removed integer; begin
  select retention_days into days from analytics_settings where id;
  insert into analytics_daily_summary(day,sessions,visitors,page_views,conversions,active_seconds)
    select (started_at at time zone 'UTC')::date,count(*),count(distinct visitor_id),sum(page_count),count(*) filter(where converted),sum(active_seconds)
    from analytics_sessions where started_at>=current_date-2 group by 1
    on conflict(day) do update set sessions=excluded.sessions,visitors=excluded.visitors,page_views=excluded.page_views,conversions=excluded.conversions,active_seconds=excluded.active_seconds,updated_at=now();
  delete from analytics_sessions where started_at < now()-make_interval(days=>days);
  get diagnostics removed=row_count;
  delete from analytics_visitors v where last_seen < now()-make_interval(days=>days) and not exists(select 1 from analytics_sessions s where s.visitor_id=v.id);
  delete from analytics_daily_summary where day < current_date-days;
  delete from analytics_rate_limits where window_at < now()-interval '1 day';
  return jsonb_build_object('removed_sessions',removed,'retention_days',days);
end $$;
revoke all on function public.analytics_ingest(uuid,uuid,jsonb,boolean), public.analytics_rate_limit(text,integer), public.analytics_maintenance() from public,anon,authenticated;
grant execute on function public.analytics_ingest(uuid,uuid,jsonb,boolean), public.analytics_rate_limit(text,integer), public.analytics_maintenance() to service_role;
-- Fail migration if scheduling cannot be installed: retention must not silently stop.
create extension if not exists pg_cron;
select cron.schedule('brandnest-analytics-maintenance','17 * * * *','select public.analytics_maintenance()');
commit;
