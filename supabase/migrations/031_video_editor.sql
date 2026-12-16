-- ============================================
-- Video Editor tables (role-scoped RLS by email)
-- ============================================

create table public.video_editor_projects (
  id uuid primary key default gen_random_uuid(),
  editor_email text not null,
  project_title text not null,
  client_name text not null,
  project_type text not null default 'YouTube',
  status text not null default 'Assigned' check (status in ('Assigned', 'In Progress', 'Review', 'Completed', 'On Hold')),
  deadline timestamptz,
  video_duration text,
  format text,
  amount text,
  notes text,
  created_at timestamptz not null default now()
);
create index video_editor_projects_editor_email on public.video_editor_projects(editor_email);
create index video_editor_projects_status on public.video_editor_projects(status);
alter table public.video_editor_projects enable row level security;

-- Video editors can see/manage their own projects
create policy video_editor_projects_own on public.video_editor_projects
  for all
  using (auth.jwt() ->> 'email' = editor_email)
  with check (auth.jwt() ->> 'email' = editor_email);

-- Admins can see all
create policy video_editor_projects_admin on public.video_editor_projects
  for all
  using (exists (select 1 from auth.users where auth.users.id = auth.uid() and auth.users.raw_user_meta_data ->> 'role' = 'admin'));

create table public.video_editor_earnings (
  id uuid primary key default gen_random_uuid(),
  editor_email text not null,
  project_title text not null,
  amount_earned text not null,
  source text,
  paid boolean not null default false,
  paid_at timestamptz,
  description text,
  created_at timestamptz not null default now()
);
create index video_editor_earnings_editor_email on public.video_editor_earnings(editor_email);
alter table public.video_editor_earnings enable row level security;

create policy video_editor_earnings_own on public.video_editor_earnings
  for all
  using (auth.jwt() ->> 'email' = editor_email)
  with check (auth.jwt() ->> 'email' = editor_email);

create policy video_editor_earnings_admin on public.video_editor_earnings
  for all
  using (exists (select 1 from auth.users where auth.users.id = auth.uid() and auth.users.raw_user_meta_data ->> 'role' = 'admin'));

create table public.video_editor_clients (
  id uuid primary key default gen_random_uuid(),
  client_name text not null,
  client_email text,
  company text,
  project_type text,
  assigned_to_email text not null,
  status text not null default 'Assigned' check (status in ('Assigned', 'In Progress', 'Completed', 'On Hold')),
  notes text,
  created_at timestamptz not null default now()
);
create index video_editor_clients_assigned_to_email on public.video_editor_clients(assigned_to_email);
alter table public.video_editor_clients enable row level security;

create policy video_editor_clients_own on public.video_editor_clients
  for all
  using (auth.jwt() ->> 'email' = assigned_to_email)
  with check (auth.jwt() ->> 'email' = assigned_to_email);

create policy video_editor_clients_admin on public.video_editor_clients
  for all
  using (exists (select 1 from auth.users where auth.users.id = auth.uid() and auth.users.raw_user_meta_data ->> 'role' = 'admin'));

-- Grant service_role access for API routes
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;