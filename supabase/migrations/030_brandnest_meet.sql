-- Service-role-only storage: no browser or authenticated direct table access.
create table public.bnm_meetings (
  id text primary key check (id ~ '^[a-f0-9]{48}$'),
  host_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  description text not null default '',
  starts_at timestamptz not null,
  duration_minutes integer not null check (duration_minutes between 1 and 1440),
  status text not null default 'scheduled' check (status in ('scheduled', 'cancelled')),
  password_hash text,
  idempotency_key uuid not null,
  request_hash text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(host_id, idempotency_key)
);
create index bnm_meetings_host_time on public.bnm_meetings(host_id, starts_at desc);
alter table public.bnm_meetings enable row level security;
revoke all on public.bnm_meetings from public, anon, authenticated;
grant select, insert, update on public.bnm_meetings to service_role;

create table public.bnm_rate_limits (
  bucket text primary key,
  window_start timestamptz not null,
  attempts integer not null
);
alter table public.bnm_rate_limits enable row level security;
revoke all on public.bnm_rate_limits from public, anon, authenticated;
grant select, insert, update on public.bnm_rate_limits to service_role;

create function public.bnm_allow_request(p_bucket text, p_limit integer, p_window_seconds integer)
returns boolean language plpgsql security definer set search_path = pg_catalog, public as $$
declare n integer;
begin
  if length(p_bucket) > 100 or p_limit < 1 or p_window_seconds < 1 then return false; end if;
  insert into public.bnm_rate_limits(bucket, window_start, attempts)
  values (p_bucket, clock_timestamp(), 1)
  on conflict (bucket) do update set
    window_start = case when bnm_rate_limits.window_start <= clock_timestamp() - make_interval(secs => p_window_seconds) then clock_timestamp() else bnm_rate_limits.window_start end,
    attempts = case when bnm_rate_limits.window_start <= clock_timestamp() - make_interval(secs => p_window_seconds) then 1 else bnm_rate_limits.attempts + 1 end
  returning attempts into n;
  return n <= p_limit;
end $$;
revoke all on function public.bnm_allow_request(text, integer, integer) from public, anon, authenticated;
grant execute on function public.bnm_allow_request(text, integer, integer) to service_role;
