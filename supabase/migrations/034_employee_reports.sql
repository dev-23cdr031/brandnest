create table public.employee_directory (
  employee_id text primary key check (employee_id ~ '^BN-[A-Z]{2,3}-[0-9]{3}$'),
  display_order smallint not null unique check (display_order between 1 and 999),
  display_name text not null check (char_length(btrim(display_name)) between 1 and 120),
  position text not null check (char_length(btrim(position)) between 1 and 160),
  department text not null check (char_length(btrim(department)) between 1 and 100),
  reportable boolean not null default true,
  created_at timestamptz not null default now(),
  constraint employee_directory_exclusions check (
    reportable = (employee_id not in ('BN-CEO-001', 'BN-CCO-002', 'BN-CMO-003', 'BN-CAO-004', 'BN-CFO-005'))
  )
);

insert into public.employee_directory
  (employee_id, display_order, display_name, position, department, reportable)
values
  ('BN-CEO-001', 1, 'Dev Dharrshan', 'Founder & CEO & Director', 'Leadership', false),
  ('BN-CCO-002', 2, 'Ranjani', 'CCO & Director', 'Leadership', false),
  ('BN-CMO-003', 3, 'Ridhesha', 'CMO', 'Leadership', false),
  ('BN-CAO-004', 4, 'Priyanka', 'CAO', 'Leadership', false),
  ('BN-CFO-005', 5, 'Manju Sri', 'CFO', 'Leadership', false),
  ('BN-FSD-006', 6, 'Ranjith', 'Full Stack Developer', 'Development', true),
  ('BN-FSD-007', 7, 'Roshini', 'Full Stack Developer', 'Development', true),
  ('BN-FSD-008', 8, 'Prakalya', 'Full Stack Developer', 'Development', true),
  ('BN-HR-009', 9, 'Rhea', 'Full Stack Developer & HR Manager', 'Development & HR', true),
  ('BN-FSD-010', 10, 'Devv Sharann', 'Full Stack Developer', 'Development', true),
  ('BN-CRM-011', 11, 'Gokul Shankar', 'CRM', 'Client Relationship', true),
  ('BN-CRM-012', 12, 'Divya J', 'CRM', 'Client Relationship', true),
  ('BN-HR-013', 13, 'Dhavanithi', 'HR', 'Human Resources', true),
  ('BN-CRM-014', 14, 'Pushparajan', 'CRM', 'Client Relationship', true),
  ('BN-CRM-015', 15, 'Nadhin', 'CRM', 'Client Relationship', true),
  ('BN-CRM-016', 16, 'Keerthi', 'CRM', 'Client Relationship', true),
  ('BN-VE-017', 17, 'Priyadharshini', 'Video Editor', 'Video Editing', true),
  ('BN-VE-018', 18, 'Hariharan', 'Video Editor', 'Video Editing', true),
  ('BN-VE-019', 19, 'Supriya', 'Video Editor', 'Video Editing', true),
  ('BN-CRM-020', 20, 'Gokula Varshini', 'CRM', 'Client Relationship', true),
  ('BN-CRM-021', 21, 'Dhanusha', 'CRM', 'Client Relationship', true),
  ('BN-IR-022', 22, 'Varsha', 'Insta Influencer', 'Instagram Influencer', true),
  ('BN-IR-023', 23, 'Nithya Sri', 'Insta Influencer', 'Instagram Influencer', true),
  ('BN-VE-024', 24, 'Sajjan Rathin', 'Video Editor', 'Video Editing', true),
  ('BN-VE-025', 25, 'Ruthraeshwaran', 'Video Editor', 'Video Editing', true)
on conflict (employee_id) do update set
  display_order = excluded.display_order,
  display_name = excluded.display_name,
  position = excluded.position,
  department = excluded.department,
  reportable = excluded.reportable;

create function public.employee_reports_categories_valid(p_categories text[])
returns boolean
language sql
immutable
strict
set search_path = pg_catalog
as $$
  select cardinality(p_categories) between 1 and 3
    and p_categories <@ array['Abuse', 'Disturbing Behaviour', 'Unprofessional Behaviour']::text[]
    and cardinality(p_categories) = (
      select count(distinct category_value)::integer from unnest(p_categories) as item(category_value)
    );
$$;
revoke all on function public.employee_reports_categories_valid(text[]) from public, anon, authenticated;
grant execute on function public.employee_reports_categories_valid(text[]) to service_role;

create table public.employee_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references auth.users(id) on delete restrict,
  reporter_email text not null check (char_length(reporter_email) between 3 and 254 and reporter_email = lower(btrim(reporter_email))),
  target_employee_id text not null constraint employee_reports_target_employee_id_fkey
    references public.employee_directory(employee_id) on delete restrict,
  categories text[] not null constraint employee_reports_categories_check
    check (public.employee_reports_categories_valid(categories)),
  reason text not null check (char_length(btrim(reason)) between 1 and 200 and reason !~ '[[:cntrl:]]'),
  description text not null check (char_length(btrim(description)) between 10 and 5000),
  incident_date date not null,
  status text not null default 'Pending'
    check (status in ('Pending', 'Under Review', 'Resolved', 'Rejected')),
  idempotency_key uuid not null,
  request_hash text not null check (request_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint employee_reports_reportable_target check (
    target_employee_id not in ('BN-CEO-001', 'BN-CCO-002', 'BN-CMO-003', 'BN-CAO-004', 'BN-CFO-005')
  ),
  constraint employee_reports_idempotency_unique unique (reporter_id, idempotency_key)
);

create index employee_reports_created_at_idx on public.employee_reports (created_at desc, id desc);
create index employee_reports_target_created_idx on public.employee_reports (target_employee_id, created_at desc);
create index employee_reports_status_created_idx on public.employee_reports (status, created_at desc);
create index employee_reports_categories_gin_idx on public.employee_reports using gin (categories);

alter table public.employee_directory enable row level security;
alter table public.employee_reports enable row level security;
revoke all on table public.employee_directory from public, anon, authenticated;
revoke all on table public.employee_reports from public, anon, authenticated;
grant select on table public.employee_directory to service_role;
grant select, insert, update on table public.employee_reports to service_role;

create function public.employee_reports_immutable_guard()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Employee reports cannot be deleted' using errcode = '42501';
  end if;

  if (to_jsonb(new) - 'status') is distinct from (to_jsonb(old) - 'status') then
    raise exception 'Only report status may be changed' using errcode = '42501';
  end if;

  new.updated_at := clock_timestamp();
  return new;
end;
$$;
revoke all on function public.employee_reports_immutable_guard() from public, anon, authenticated;

create trigger employee_reports_immutable_guard
before update or delete on public.employee_reports
for each row execute function public.employee_reports_immutable_guard();

create function public.employee_reports_require_reportable_target()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  if not exists (
    select 1 from public.employee_directory
    where employee_id = new.target_employee_id and reportable = true
  ) then
    raise exception 'Employee is not reportable' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function public.employee_reports_require_reportable_target() from public, anon, authenticated;

create trigger employee_reports_require_reportable_target
before insert or update of target_employee_id on public.employee_reports
for each row execute function public.employee_reports_require_reportable_target();
