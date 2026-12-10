-- =============================================
-- BrandNest Admin "Our Projects" Schema
-- Monthly payment tracking from companies
-- Run in Supabase Dashboard -> SQL Editor
-- =============================================

-- 1. admin_projects — companies/projects with recurring monthly amounts
create table if not exists public.admin_projects (
  id uuid primary key default gen_random_uuid(),
  company_name text not null,
  project_title text not null default '',
  description text not null default '',
  monthly_amount text not null default '0',
  due_day integer not null default 1 check (due_day >= 1 and due_day <= 28),
  status text not null default 'Active'
    check (status in ('Active', 'Completed', 'On Hold', 'Cancelled')),
  priority text not null default 'Medium'
    check (priority in ('Low', 'Medium', 'High', 'Urgent')),
  contact_email text not null default '',
  contact_phone text not null default '',
  created_at timestamptz not null default now()
);

alter table public.admin_projects enable row level security;

-- Admin can insert projects
drop policy if exists "allow_admin_insert_admin_projects" on public.admin_projects;
create policy "allow_admin_insert_admin_projects"
  on public.admin_projects for insert
  to authenticated
  with check (public.is_admin());

-- Admin can update projects
drop policy if exists "allow_admin_update_admin_projects" on public.admin_projects;
create policy "allow_admin_update_admin_projects"
  on public.admin_projects for update
  to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Admin can delete projects
drop policy if exists "allow_admin_delete_admin_projects" on public.admin_projects;
create policy "allow_admin_delete_admin_projects"
  on public.admin_projects for delete
  to authenticated
  using (public.is_admin());

-- Admin can select all projects
drop policy if exists "allow_admin_select_all_admin_projects" on public.admin_projects;
create policy "allow_admin_select_all_admin_projects"
  on public.admin_projects for select
  to authenticated
  using (public.is_admin());

-- Authenticated users can view projects (read-only)
drop policy if exists "allow_auth_select_admin_projects" on public.admin_projects;
create policy "allow_auth_select_admin_projects"
  on public.admin_projects for select
  to authenticated
  using (true);

-- =============================================
-- 2. admin_project_payments — monthly payment records
-- =============================================
create table if not exists public.admin_project_payments (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.admin_projects(id) on delete cascade,
  month text not null, -- format: YYYY-MM
  amount_due text not null default '0',
  amount_paid text not null default '0',
  status text not null default 'Pending'
    check (status in ('Pending', 'Paid', 'Partial', 'Overdue')),
  paid_date date,
  notes text not null default '',
  created_at timestamptz not null default now(),
  unique(project_id, month)
);

alter table public.admin_project_payments enable row level security;

-- Admin can insert payments
drop policy if exists "allow_admin_insert_admin_project_payments" on public.admin_project_payments;
create policy "allow_admin_insert_admin_project_payments"
  on public.admin_project_payments for insert
  to authenticated
  with check (public.is_admin());

-- Admin can update payments
drop policy if exists "allow_admin_update_admin_project_payments" on public.admin_project_payments;
create policy "allow_admin_update_admin_project_payments"
  on public.admin_project_payments for update
  to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Admin can delete payments
drop policy if exists "allow_admin_delete_admin_project_payments" on public.admin_project_payments;
create policy "allow_admin_delete_admin_project_payments"
  on public.admin_project_payments for delete
  to authenticated
  using (public.is_admin());

-- Admin can select all payments
drop policy if exists "allow_admin_select_all_admin_project_payments" on public.admin_project_payments;
create policy "allow_admin_select_all_admin_project_payments"
  on public.admin_project_payments for select
  to authenticated
  using (public.is_admin());

-- Authenticated users can view payments (read-only)
drop policy if exists "allow_auth_select_admin_project_payments" on public.admin_project_payments;
create policy "allow_auth_select_admin_project_payments"
  on public.admin_project_payments for select
  to authenticated
  using (true);

-- Index for faster lookups by project and month
create index if not exists idx_admin_project_payments_project_month
  on public.admin_project_payments(project_id, month);
