-- Public 14-day in-plant training enrollment submissions
create table if not exists public.training_enrollments (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  full_name text not null check (char_length(full_name) between 1 and 120),
  email text not null check (char_length(email) between 3 and 254),
  phone text not null check (char_length(phone) between 1 and 50),
  college_institute text not null check (char_length(college_institute) between 1 and 200),
  education_area text not null check (char_length(education_area) between 1 and 200),
  training_focus text not null check (
    training_focus in ('Web Development', 'UI/UX Design', 'Digital Marketing', 'AI & Automation', 'Other')
  ),
  attendance_mode text not null check (attendance_mode in ('Online', 'Offline')),
  preferred_city text not null check (char_length(preferred_city) between 1 and 100),
  goals_notes text not null default '' check (char_length(goals_notes) <= 2000),

  status text not null default 'New'
    check (status in ('New', 'Reviewed', 'Contacted', 'Closed'))
);

create index if not exists training_enrollments_created_at_idx
  on public.training_enrollments (created_at desc);
create index if not exists training_enrollments_status_idx
  on public.training_enrollments (status, created_at desc);

alter table public.training_enrollments enable row level security;

revoke all on public.training_enrollments from public, anon, authenticated;
grant select, insert, update on public.training_enrollments to service_role;
