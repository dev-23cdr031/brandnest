create table if not exists public.internship_applications (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  full_name text not null check (char_length(full_name) between 1 and 120),
  email text not null check (char_length(email) between 3 and 254),
  phone text not null check (char_length(phone) between 1 and 50),
  college_institute text not null check (char_length(college_institute) between 1 and 200),
  education_area text not null check (char_length(education_area) between 1 and 200),
  city text null check (city is null or char_length(city) between 1 and 100),
  goals_notes text not null default '' check (char_length(goals_notes) <= 2000),

  status text not null default 'New'
    check (status in ('New', 'Reviewed', 'Contacted', 'Closed'))
);

create index if not exists internship_applications_created_at_idx
  on public.internship_applications (created_at desc);
create index if not exists internship_applications_status_idx
  on public.internship_applications (status, created_at desc);

alter table public.internship_applications enable row level security;

revoke all on public.internship_applications from public, anon, authenticated;
grant select, insert, update on public.internship_applications to service_role;
