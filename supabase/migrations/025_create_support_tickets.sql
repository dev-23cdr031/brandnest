-- =============================================
-- BrandNest: Support / Bug Tickets (Backend Work)
-- Run this ENTIRE file in Supabase Dashboard -> SQL Editor
-- =============================================
-- Lets full stack developers raise tickets (bugs, backend work, feature requests,
-- etc.) that appear in the Admin Dashboard tickets page. Both admins and
-- developers can view tickets; only the raiser can create a ticket and only an
-- admin can update the status / assign / add a response.
-- =============================================

-- =============================================
-- 1. SUPPORT TICKETS TABLE
-- =============================================
create table if not exists public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text not null,
  category text not null default 'Backend Work'
    check (category in ('Backend Work', 'Bug', 'Feature Request', 'Other')),
  priority text not null default 'Medium'
    check (priority in ('Low', 'Medium', 'High', 'Urgent')),
  status text not null default 'Open'
    check (status in ('Open', 'In Progress', 'Resolved', 'Closed')),
  raised_by_email text not null,
  raised_by_name text not null default '',
  assigned_to text,
  admin_response text,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.support_tickets is 'Tickets raised by developers, viewed and resolved by admins';

-- Indexes for fast lookups
create index if not exists support_tickets_raised_by_idx on public.support_tickets (lower(raised_by_email));
create index if not exists support_tickets_status_idx on public.support_tickets (status);
create index if not exists support_tickets_created_idx on public.support_tickets (created_at desc);

-- =============================================
-- 2. CURRENT USER EMAIL HELPER (idempotent)
-- =============================================
create or replace function public.current_user_email()
returns text
language sql
security definer
set search_path = public
as $$
  select coalesce(
    (select email from auth.users where id = auth.uid()),
    ''
  );
$$;

grant execute on function public.current_user_email() to authenticated, anon;

-- =============================================
-- 3. ROW LEVEL SECURITY
-- =============================================
alter table public.support_tickets enable row level security;

-- SELECT: any authenticated user (admin or developer) can view all tickets
drop policy if exists "allow_select_support_tickets" on public.support_tickets;
create policy "allow_select_support_tickets"
  on public.support_tickets for select
  to authenticated
  using (true);

-- INSERT: only the signed-in user can raise a ticket as themselves
drop policy if exists "allow_insert_support_tickets" on public.support_tickets;
create policy "allow_insert_support_tickets"
  on public.support_tickets for insert
  to authenticated
  with check (lower(raised_by_email) = lower(public.current_user_email()));

-- UPDATE: only an admin can change status, assignment, response, resolution
drop policy if exists "allow_admin_update_support_tickets" on public.support_tickets;
create policy "allow_admin_update_support_tickets"
  on public.support_tickets for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- DELETE: admin only
drop policy if exists "allow_admin_delete_support_tickets" on public.support_tickets;
create policy "allow_admin_delete_support_tickets"
  on public.support_tickets for delete
  to authenticated
  using (public.is_admin());

-- =============================================
-- 4. GRANTS
-- =============================================
grant select, insert on public.support_tickets to authenticated;
grant select, insert, update, delete on public.support_tickets to service_role;

-- =============================================
-- 5. REALTIME (instant ticket updates across dashboards)
-- =============================================
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      alter publication supabase_realtime add table public.support_tickets;
    exception
      when duplicate_object then null;
    end;
  end if;
end $$;
