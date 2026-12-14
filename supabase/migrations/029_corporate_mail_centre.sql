create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

create table if not exists public.corporate_mail_templates (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 120),
  subject text not null check (char_length(subject) between 1 and 998),
  html text not null check (char_length(html) <= 100000),
  text_body text not null default '' check (char_length(text_body) <= 100000),
  sensitive boolean not null default true,
  archived boolean not null default false,
  template_key text,
  is_builtin boolean not null default false,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.corporate_mail_templates add column if not exists template_key text;
alter table public.corporate_mail_templates add column if not exists is_builtin boolean not null default false;
create unique index if not exists corporate_mail_templates_template_key_uidx
  on public.corporate_mail_templates(template_key);

create table if not exists public.corporate_mail_identities (
  id uuid primary key default gen_random_uuid(),
  email text not null unique check (char_length(email) between 3 and 254),
  name text not null default '' check (char_length(name) <= 120),
  verified_at timestamptz not null,
  created_by uuid,
  created_at timestamptz not null default now()
);

create table if not exists public.corporate_mail_signatures (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 120),
  html text not null check (char_length(html) <= 10000),
  text_body text not null default '' check (char_length(text_body) <= 10000),
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.corporate_mail_contacts (
  id uuid primary key default gen_random_uuid(),
  email text not null check (char_length(email) between 3 and 254),
  name text not null default '' check (char_length(name) <= 120),
  source text not null check (char_length(source) between 1 and 80),
  created_by uuid,
  created_at timestamptz not null default now(),
  unique (email, source)
);

create table if not exists public.corporate_mail_groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 120),
  recipients jsonb not null
    check (jsonb_typeof(recipients) = 'array' and jsonb_array_length(recipients) between 1 and 100),
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.corporate_mail_messages (
  id uuid primary key default gen_random_uuid(),
  subject text not null default '' check (char_length(subject) <= 998),
  html text not null default '' check (char_length(html) <= 100000),
  text_body text not null default '' check (char_length(text_body) <= 100000),
  to_recipients jsonb not null default '[]'::jsonb check (jsonb_typeof(to_recipients) = 'array' and jsonb_array_length(to_recipients) <= 1000),
  cc_recipients jsonb not null default '[]'::jsonb check (jsonb_typeof(cc_recipients) = 'array' and jsonb_array_length(cc_recipients) <= 100),
  bcc_recipients jsonb not null default '[]'::jsonb check (jsonb_typeof(bcc_recipients) = 'array' and jsonb_array_length(bcc_recipients) <= 100),
  delivery_mode text not null default 'standard' check (delivery_mode in ('standard','private_bulk')),
  from_identity_id uuid references public.corporate_mail_identities(id) on delete set null,
  signature_id uuid references public.corporate_mail_signatures(id) on delete set null,
  template_id uuid references public.corporate_mail_templates(id) on delete set null,
  template_version_id uuid,
  personalization jsonb not null default '[]'::jsonb check (jsonb_typeof(personalization) = 'array'),
  status text not null default 'draft' check (status in ('draft','scheduled','queued','sending','accepted','delivered','deferred','bounced','complained','failed','cancelled','unknown')),
  scheduled_at timestamptz,
  scheduled_confirmation_id uuid,
  scheduled_actor_id uuid,
  scheduled_content_hash text,
  execution_error_code text,
  created_by uuid,
  idempotency_key uuid not null default gen_random_uuid() unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
alter table public.corporate_mail_messages add column if not exists request_hash text;
alter table public.corporate_mail_messages add column if not exists delivery_mode text not null default 'standard';
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'corporate_mail_messages_delivery_mode_check'
      and conrelid = 'public.corporate_mail_messages'::regclass
  ) then
    alter table public.corporate_mail_messages
      add constraint corporate_mail_messages_delivery_mode_check check (delivery_mode in ('standard','private_bulk'));
  end if;
end $$;

create table if not exists public.corporate_mail_template_versions (
  id uuid primary key default gen_random_uuid(),
  template_id uuid not null,
  version integer not null check (version > 0),
  name text not null,
  subject text not null,
  html text not null,
  text_body text not null,
  sensitive boolean not null,
  content_hash text not null,
  created_by uuid,
  created_at timestamptz not null default now(),
  unique (template_id, version)
);

create table if not exists public.corporate_mail_confirmations (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.corporate_mail_messages(id) on delete cascade,
  actor_id uuid not null,
  snapshot_hash text not null,
  action text not null check (action in ('send','schedule','reschedule','retry')),
  action_data jsonb not null default '{}'::jsonb,
  decision_authorized boolean not null check (decision_authorized),
  content_accurate boolean not null check (content_accurate),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null check (expires_at > created_at)
);

create table if not exists public.corporate_mail_confirmation_uses (
  confirmation_id uuid primary key references public.corporate_mail_confirmations(id),
  actor_id uuid not null,
  message_id uuid not null,
  used_at timestamptz not null default now()
);
create index if not exists corporate_mail_messages_created_idx on public.corporate_mail_messages (created_at desc) where deleted_at is null;
create index if not exists corporate_mail_messages_schedule_idx on public.corporate_mail_messages (scheduled_at) where status = 'scheduled' and deleted_at is null;
create index if not exists corporate_mail_messages_status_idx on public.corporate_mail_messages (status, created_at desc) where deleted_at is null;

create table if not exists public.corporate_mail_deliveries (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.corporate_mail_messages(id) on delete cascade,
  recipient jsonb not null check (jsonb_typeof(recipient) = 'object'),
  status text not null default 'queued' check (status in ('queued','sending','accepted','delivered','deferred','bounced','complained','failed','cancelled','unknown')),
  provider_id text unique,
  idempotency_key uuid not null default gen_random_uuid() unique,
  attempt_count integer not null default 0 check (attempt_count between 0 and 5),
  last_attempt_at timestamptz,
  accepted_at timestamptz,
  delivered_at timestamptz,
  error_code text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists corporate_mail_deliveries_message_idx on public.corporate_mail_deliveries (message_id, created_at);
create index if not exists corporate_mail_deliveries_status_idx on public.corporate_mail_deliveries (status, created_at);
create unique index if not exists corporate_mail_deliveries_recipient_unique
  on public.corporate_mail_deliveries (message_id, (lower(recipient->>'email')));
create unique index if not exists corporate_mail_deliveries_group_unique
  on public.corporate_mail_deliveries (message_id) where recipient->>'kind' = 'group';

create table if not exists public.corporate_mail_automations (
  id uuid primary key default gen_random_uuid(),
  trigger_key text not null unique check (trigger_key = 'contact_submitted'),
  enabled boolean not null default false,
  template_id uuid references public.corporate_mail_templates(id) on delete restrict,
  from_identity_id uuid references public.corporate_mail_identities(id) on delete restrict,
  updated_by uuid,
  updated_at timestamptz not null default now()
);

create table if not exists public.corporate_mail_automation_runs (
  id uuid primary key default gen_random_uuid(),
  automation_id uuid not null references public.corporate_mail_automations(id) on delete restrict,
  source_message_id uuid not null references public.customer_messages(id) on delete cascade,
  message_id uuid unique references public.corporate_mail_messages(id) on delete set null,
  status text not null check (status in ('queued','accepted','delivered','failed','unknown','disabled','rate_limited','configuration_invalid')),
  error_code text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (automation_id, source_message_id)
);

alter table public.corporate_mail_messages
  add column if not exists scheduled_confirmation_id uuid,
  add column if not exists scheduled_actor_id uuid,
  add column if not exists scheduled_content_hash text,
  add column if not exists execution_error_code text;
alter table public.corporate_mail_messages
  add column if not exists automation_run_id uuid references public.corporate_mail_automation_runs(id) on delete set null;
create unique index if not exists corporate_mail_messages_automation_run_idx
  on public.corporate_mail_messages (automation_run_id) where automation_run_id is not null;
insert into public.corporate_mail_automations(trigger_key, enabled)
values ('contact_submitted', false)
on conflict (trigger_key) do nothing;

create table if not exists public.corporate_mail_attachments (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.corporate_mail_messages(id) on delete cascade,
  storage_path text not null unique,
  file_name text not null check (char_length(file_name) between 1 and 200),
  mime_type text not null check (char_length(mime_type) <= 120),
  file_size integer not null check (file_size between 1 and 10485760),
  created_by uuid,
  created_at timestamptz not null default now()
);

create table if not exists public.corporate_mail_audit (
  id bigint generated always as identity primary key,
  happened_at timestamptz not null default now(),
  actor_id uuid,
  action text not null,
  entity text not null,
  entity_id uuid,
  metadata jsonb not null default '{}'::jsonb
);
create index if not exists corporate_mail_audit_happened_idx on public.corporate_mail_audit (happened_at desc);

create table if not exists public.corporate_mail_rate_limits (
  bucket text primary key,
  window_started_at timestamptz not null,
  request_count integer not null
);
create table if not exists public.corporate_mail_webhook_events (
  event_id text primary key check (char_length(event_id) between 1 and 200),
  event_type text not null check (char_length(event_type) between 1 and 100),
  received_at timestamptz not null default now()
);

alter table public.corporate_mail_templates enable row level security;
alter table public.corporate_mail_identities enable row level security;
alter table public.corporate_mail_signatures enable row level security;
alter table public.corporate_mail_contacts enable row level security;
alter table public.corporate_mail_groups enable row level security;
alter table public.corporate_mail_messages enable row level security;
alter table public.corporate_mail_deliveries enable row level security;
alter table public.corporate_mail_automations enable row level security;
alter table public.corporate_mail_automation_runs enable row level security;
alter table public.corporate_mail_attachments enable row level security;
alter table public.corporate_mail_audit enable row level security;
alter table public.corporate_mail_rate_limits enable row level security;
alter table public.corporate_mail_template_versions enable row level security;
alter table public.corporate_mail_confirmations enable row level security;
alter table public.corporate_mail_confirmation_uses enable row level security;
alter table public.corporate_mail_webhook_events enable row level security;

do $$
declare t text;
begin
  foreach t in array array[
    'corporate_mail_templates','corporate_mail_identities','corporate_mail_signatures',
    'corporate_mail_contacts','corporate_mail_groups','corporate_mail_messages','corporate_mail_deliveries',
    'corporate_mail_automations','corporate_mail_automation_runs',
    'corporate_mail_attachments','corporate_mail_audit','corporate_mail_template_versions',
    'corporate_mail_confirmations'
  ] loop
    execute format('drop policy if exists corporate_mail_admin_read on public.%I', t);
    execute format('create policy corporate_mail_admin_read on public.%I for select to authenticated using (public.is_admin())', t);
  end loop;
end $$;

revoke all on public.corporate_mail_templates, public.corporate_mail_identities,
  public.corporate_mail_signatures, public.corporate_mail_contacts, public.corporate_mail_groups,
  public.corporate_mail_messages, public.corporate_mail_deliveries,
  public.corporate_mail_attachments, public.corporate_mail_audit,
  public.corporate_mail_automations, public.corporate_mail_automation_runs,
  public.corporate_mail_rate_limits, public.corporate_mail_template_versions,
  public.corporate_mail_confirmations, public.corporate_mail_confirmation_uses,
  public.corporate_mail_webhook_events from anon, authenticated;
grant select on public.corporate_mail_templates, public.corporate_mail_identities,
  public.corporate_mail_signatures, public.corporate_mail_contacts, public.corporate_mail_groups,
  public.corporate_mail_messages, public.corporate_mail_deliveries,
  public.corporate_mail_attachments, public.corporate_mail_audit to authenticated;
grant select on public.corporate_mail_automations, public.corporate_mail_automation_runs to authenticated;
grant select on public.corporate_mail_template_versions, public.corporate_mail_confirmations to authenticated;
revoke all on public.corporate_mail_templates, public.corporate_mail_identities,
  public.corporate_mail_signatures, public.corporate_mail_contacts, public.corporate_mail_groups,
  public.corporate_mail_messages, public.corporate_mail_deliveries,
  public.corporate_mail_attachments, public.corporate_mail_audit,
  public.corporate_mail_automations, public.corporate_mail_automation_runs,
  public.corporate_mail_rate_limits, public.corporate_mail_template_versions,
  public.corporate_mail_confirmations, public.corporate_mail_confirmation_uses,
  public.corporate_mail_webhook_events from service_role;
grant select, insert, update, delete on public.corporate_mail_templates,
  public.corporate_mail_identities, public.corporate_mail_signatures,
  public.corporate_mail_groups to service_role;
grant select, insert, update on public.corporate_mail_contacts,
  public.corporate_mail_messages, public.corporate_mail_deliveries to service_role;
grant select, insert, update, delete on public.corporate_mail_automations to service_role;
grant select, insert, update on public.corporate_mail_automation_runs to service_role;
grant select, insert, delete on public.corporate_mail_attachments to service_role;
grant select, insert, update, delete on public.corporate_mail_rate_limits to service_role;
grant select, insert on public.corporate_mail_audit to service_role;
grant select on public.corporate_mail_template_versions to service_role;
grant select, insert on public.corporate_mail_confirmations to service_role;
grant select, insert, delete on public.corporate_mail_webhook_events to service_role;
grant usage, select on sequence public.corporate_mail_audit_id_seq to service_role;

create or replace function public.corporate_mail_audit_row()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  row_id uuid;
  actor uuid;
begin
  row_id := coalesce((to_jsonb(new)->>'id')::uuid, (to_jsonb(old)->>'id')::uuid);
  begin
    actor := nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
  exception when invalid_text_representation then
    actor := null;
  end;
  insert into public.corporate_mail_audit(actor_id, action, entity, entity_id, metadata)
  values (
    actor,
    lower(tg_op), tg_table_name, row_id, '{}'::jsonb
  );
  return null;
end $$;
revoke all on function public.corporate_mail_audit_row() from public, anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array[
    'corporate_mail_templates','corporate_mail_identities','corporate_mail_signatures',
    'corporate_mail_contacts','corporate_mail_groups','corporate_mail_messages','corporate_mail_deliveries',
    'corporate_mail_automations','corporate_mail_automation_runs',
    'corporate_mail_attachments','corporate_mail_template_versions','corporate_mail_confirmations',
    'corporate_mail_confirmation_uses','corporate_mail_webhook_events'
  ] loop
    execute format('drop trigger if exists corporate_mail_audit_trigger on public.%I', t);
    execute format('create trigger corporate_mail_audit_trigger after insert or update or delete on public.%I for each row execute function public.corporate_mail_audit_row()', t);
  end loop;
end $$;

create or replace function public.corporate_mail_version_template()
returns trigger language plpgsql security definer set search_path = public as $$
declare next_version integer;
begin
  select coalesce(max(version), 0) + 1 into next_version
  from public.corporate_mail_template_versions where template_id = new.id;
  insert into public.corporate_mail_template_versions(
    template_id, version, name, subject, html, text_body, sensitive, content_hash, created_by
  ) values (
    new.id, next_version, new.name, new.subject, new.html, new.text_body, new.sensitive,
    encode(extensions.digest(convert_to(jsonb_build_object(
      'name',new.name,'subject',new.subject,'html',new.html,'text_body',new.text_body,'sensitive',new.sensitive
    )::text,'UTF8'),'sha256'),'hex'),
    nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  );
  return new;
end $$;
create trigger corporate_mail_template_version_trigger after insert or update on public.corporate_mail_templates
for each row execute function public.corporate_mail_version_template();
revoke all on function public.corporate_mail_version_template() from public, anon, authenticated;

insert into public.corporate_mail_templates
  (template_key, is_builtin, name, subject, html, text_body, sensitive)
values
  ('termination', true, 'Termination Mail', 'Employment status update for {{employee_name}}',
   '<p>Dear {{employee_name}},</p><p>This message concerns your employment with {{company_name}}. Please refer to the formal documentation and contact {{contact_name}} at {{contact_email}} with any questions.</p><p>{{additional_details}}</p><p>Sincerely,<br>{{sender_name}}</p>',
   'Dear {{employee_name}},\n\nThis message concerns your employment with {{company_name}}. Please refer to the formal documentation and contact {{contact_name}} at {{contact_email}} with any questions.\n\n{{additional_details}}\n\nSincerely,\n{{sender_name}}', true),
  ('company-relieving', true, 'Company Relieving Mail', 'Relieving confirmation for {{employee_name}}',
   '<p>Dear {{employee_name}},</p><p>This is to confirm that your employment with {{company_name}} concluded effective {{effective_date}}. Please contact {{contact_name}} at {{contact_email}} if you need further information.</p><p>We wish you well in your future endeavors.</p><p>Sincerely,<br>{{sender_name}}</p>',
   'Dear {{employee_name}},\n\nThis is to confirm that your employment with {{company_name}} concluded effective {{effective_date}}. Please contact {{contact_name}} at {{contact_email}} if you need further information.\n\nWe wish you well in your future endeavors.\n\nSincerely,\n{{sender_name}}', true),
  ('good-performance', true, 'Good Performance Mail', 'Recognition of your performance',
   '<p>Dear {{employee_name}},</p><p>We would like to recognize your contributions and performance during {{review_period}}. Your work on {{achievement}} is appreciated by the team.</p><p>Thank you for your continued commitment.</p><p>Regards,<br>{{sender_name}}</p>',
   'Dear {{employee_name}},\n\nWe would like to recognize your contributions and performance during {{review_period}}. Your work on {{achievement}} is appreciated by the team.\n\nThank you for your continued commitment.\n\nRegards,\n{{sender_name}}', true),
  ('weekly-winner', true, 'Weekly Winner Mail', 'Congratulations on this week’s recognition',
   '<p>Dear {{employee_name}},</p><p>Congratulations on being recognized as {{award_name}} for the week of {{week}}. Your contribution to {{achievement}} made a meaningful difference.</p><p>Thank you, and congratulations!</p><p>Regards,<br>{{sender_name}}</p>',
   'Dear {{employee_name}},\n\nCongratulations on being recognized as {{award_name}} for the week of {{week}}. Your contribution to {{achievement}} made a meaningful difference.\n\nThank you, and congratulations!\n\nRegards,\n{{sender_name}}', true),
  ('overall-winner', true, 'Overall Winner Mail', 'Congratulations on your achievement',
   '<p>Dear {{employee_name}},</p><p>Congratulations on being selected as {{award_name}} for {{period}}. This recognition reflects your contribution to {{achievement}}.</p><p>Thank you for your excellent work.</p><p>Regards,<br>{{sender_name}}</p>',
   'Dear {{employee_name}},\n\nCongratulations on being selected as {{award_name}} for {{period}}. This recognition reflects your contribution to {{achievement}}.\n\nThank you for your excellent work.\n\nRegards,\n{{sender_name}}', true),
  ('disciplinary-action', true, 'Disciplinary Action Mail', 'Confidential: Meeting request',
   '<p>Dear {{employee_name}},</p><p>We would like to meet with you on {{meeting_date}} at {{meeting_time}} to discuss a confidential workplace matter. Please contact {{contact_name}} at {{contact_email}} if you have questions about the meeting arrangements.</p><p>This communication is confidential. Please refer to the applicable company process for further information.</p><p>Sincerely,<br>{{sender_name}}</p>',
   'Dear {{employee_name}},\n\nWe would like to meet with you on {{meeting_date}} at {{meeting_time}} to discuss a confidential workplace matter. Please contact {{contact_name}} at {{contact_email}} if you have questions about the meeting arrangements.\n\nThis communication is confidential. Please refer to the applicable company process for further information.\n\nSincerely,\n{{sender_name}}', true),
  ('suspension', true, 'Suspension Mail', 'Confidential: Employment status update',
   '<p>Dear {{employee_name}},</p><p>Please contact {{contact_name}} at {{contact_email}} to discuss an employment status matter and the next steps under the applicable company process. The relevant dates and details are provided in the accompanying formal documentation.</p><p>This communication is confidential.</p><p>Sincerely,<br>{{sender_name}}</p>',
   'Dear {{employee_name}},\n\nPlease contact {{contact_name}} at {{contact_email}} to discuss an employment status matter and the next steps under the applicable company process. The relevant dates and details are provided in the accompanying formal documentation.\n\nThis communication is confidential.\n\nSincerely,\n{{sender_name}}', true),
  ('dismissal', true, 'Dismissal Mail', 'Confidential: Employment status update',
   '<p>Dear {{employee_name}},</p><p>This message concerns your employment with {{company_name}}. Please review the formal documentation provided to you and contact {{contact_name}} at {{contact_email}} with any questions about the process or next steps.</p><p>This communication is confidential.</p><p>Sincerely,<br>{{sender_name}}</p>',
   'Dear {{employee_name}},\n\nThis message concerns your employment with {{company_name}}. Please review the formal documentation provided to you and contact {{contact_name}} at {{contact_email}} with any questions about the process or next steps.\n\nThis communication is confidential.\n\nSincerely,\n{{sender_name}}', true),
  ('need-for-improvement', true, 'Need for Improvement Mail', 'Confidential: Performance discussion',
   '<p>Dear {{employee_name}},</p><p>We would like to discuss expectations and support for the coming {{review_period}}. Please review the points documented below and contact {{contact_name}} at {{contact_email}} to arrange a discussion.</p><p>{{improvement_points}}</p><p>We are committed to providing appropriate support and clear next steps.</p><p>Regards,<br>{{sender_name}}</p>',
   'Dear {{employee_name}},\n\nWe would like to discuss expectations and support for the coming {{review_period}}. Please review the points documented below and contact {{contact_name}} at {{contact_email}} to arrange a discussion.\n\n{{improvement_points}}\n\nWe are committed to providing appropriate support and clear next steps.\n\nRegards,\n{{sender_name}}', true),
  ('warning', true, 'Warning Mail', 'Confidential: Formal workplace communication',
   '<p>Dear {{employee_name}},</p><p>This is a confidential workplace communication regarding {{topic}}. Please review the details and any applicable next steps set out below.</p><p>{{additional_details}}</p><p>For questions, contact {{contact_name}} at {{contact_email}}.</p><p>Sincerely,<br>{{sender_name}}</p>',
   'Dear {{employee_name}},\n\nThis is a confidential workplace communication regarding {{topic}}. Please review the details and any applicable next steps set out below.\n\n{{additional_details}}\n\nFor questions, contact {{contact_name}} at {{contact_email}}.\n\nSincerely,\n{{sender_name}}', true),
  ('appreciation', true, 'Appreciation Mail', 'Thank you for your contribution',
   '<p>Dear {{employee_name}},</p><p>Thank you for your contribution to {{achievement}}. Your effort and collaboration are valued by {{company_name}}.</p><p>We appreciate your continued commitment.</p><p>Warm regards,<br>{{sender_name}}</p>',
   'Dear {{employee_name}},\n\nThank you for your contribution to {{achievement}}. Your effort and collaboration are valued by {{company_name}}.\n\nWe appreciate your continued commitment.\n\nWarm regards,\n{{sender_name}}', true),
  ('offer-letter', true, 'Offer Letter Mail', 'Employment offer from {{company_name}}',
   '<p>Dear {{candidate_name}},</p><p>We are pleased to offer you the position of {{job_title}} at {{company_name}}, with an anticipated start date of {{start_date}}.</p><p>Please review the formal offer document for the complete terms and contact {{contact_name}} at {{contact_email}} with any questions.</p><p>We look forward to hearing from you.</p><p>Sincerely,<br>{{sender_name}}</p>',
   'Dear {{candidate_name}},\n\nWe are pleased to offer you the position of {{job_title}} at {{company_name}}, with an anticipated start date of {{start_date}}.\n\nPlease review the formal offer document for the complete terms and contact {{contact_name}} at {{contact_email}} with any questions.\n\nWe look forward to hearing from you.\n\nSincerely,\n{{sender_name}}', true),
  ('internship-completion', true, 'Internship Completion Mail', 'Internship completion acknowledgement',
   '<p>Dear {{intern_name}},</p><p>This is to acknowledge the completion of your internship with {{company_name}} on {{completion_date}}. Thank you for your contributions during {{internship_period}}.</p><p>We wish you success in your future studies and career.</p><p>Regards,<br>{{sender_name}}</p>',
   'Dear {{intern_name}},\n\nThis is to acknowledge the completion of your internship with {{company_name}} on {{completion_date}}. Thank you for your contributions during {{internship_period}}.\n\nWe wish you success in your future studies and career.\n\nRegards,\n{{sender_name}}', true),
  ('company-announcement', true, 'Company Announcement Mail', '{{announcement_title}}',
   '<p>Hello everyone,</p><p>{{announcement_body}}</p><p>{{company_name}}</p>',
   'Hello everyone,\n\n{{announcement_body}}\n\n{{company_name}}', false)
on conflict (template_key) do nothing;

update public.corporate_mail_templates
set text_body = replace(text_body, chr(92) || 'n', chr(10)), updated_at = now()
where is_builtin and updated_at = created_at and position(chr(92) || 'n' in text_body) > 0;

create or replace function public.corporate_mail_protect_builtin_template()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.is_builtin and tg_op = 'DELETE' then
    raise exception 'built-in corporate mail templates cannot be deleted; archive them instead';
  end if;
  if old.is_builtin and (
    new.template_key is distinct from old.template_key or new.is_builtin is distinct from old.is_builtin
  ) then
    raise exception 'built-in corporate mail template identity is immutable';
  end if;
  return new;
end $$;
create trigger corporate_mail_builtin_template_guard
before update or delete on public.corporate_mail_templates
for each row execute function public.corporate_mail_protect_builtin_template();
revoke all on function public.corporate_mail_protect_builtin_template() from public, anon, authenticated;

create or replace function public.corporate_mail_immutable_record()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  raise exception 'corporate mail records are immutable';
end $$;
create trigger corporate_mail_template_version_immutable before update or delete on public.corporate_mail_template_versions
for each row execute function public.corporate_mail_immutable_record();
create trigger corporate_mail_confirmation_immutable before update or delete on public.corporate_mail_confirmations
for each row execute function public.corporate_mail_immutable_record();
create trigger corporate_mail_confirmation_use_immutable before update or delete on public.corporate_mail_confirmation_uses
for each row execute function public.corporate_mail_immutable_record();
revoke all on function public.corporate_mail_immutable_record() from public, anon, authenticated;

create or replace function public.corporate_mail_protect_audit()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  raise exception 'corporate mail audit is append-only';
end $$;
create trigger corporate_mail_audit_immutable before update or delete on public.corporate_mail_audit
for each row execute function public.corporate_mail_protect_audit();
revoke all on function public.corporate_mail_protect_audit() from public, anon, authenticated;

create or replace function public.corporate_mail_allow_request(p_bucket text, p_limit integer, p_window_seconds integer)
returns boolean language plpgsql security definer set search_path = public as $$
declare allowed boolean;
begin
  insert into public.corporate_mail_rate_limits(bucket, window_started_at, request_count)
  values (p_bucket, now(), 1)
  on conflict (bucket) do update set
    window_started_at = case
      when corporate_mail_rate_limits.window_started_at <= now() - make_interval(secs => p_window_seconds) then now()
      else corporate_mail_rate_limits.window_started_at end,
    request_count = case
      when corporate_mail_rate_limits.window_started_at <= now() - make_interval(secs => p_window_seconds) then 1
      else corporate_mail_rate_limits.request_count + 1 end;
  select request_count <= p_limit into allowed from public.corporate_mail_rate_limits where bucket = p_bucket;
  return allowed;
end $$;
revoke all on function public.corporate_mail_allow_request(text, integer, integer) from public, anon, authenticated;
grant execute on function public.corporate_mail_allow_request(text, integer, integer) to service_role;

create or replace function public.corporate_mail_reserve_resend_slot()
returns boolean language sql security definer set search_path = public as $$
  select public.corporate_mail_allow_request('resend:global', 1, 1)
$$;
revoke all on function public.corporate_mail_reserve_resend_slot() from public, anon, authenticated;
grant execute on function public.corporate_mail_reserve_resend_slot() to service_role;

create or replace function public.corporate_mail_content_snapshot(p_message_id uuid)
returns text language sql stable security definer set search_path = public, extensions as $$
  select encode(extensions.digest(snapshot::text, 'sha256'), 'hex')
  from (
    select jsonb_build_object(
      'id', m.id,
      'subject', m.subject,
      'html', m.html,
      'text_body', m.text_body,
      'to_recipients', m.to_recipients,
      'cc_recipients', m.cc_recipients,
      'bcc_recipients', m.bcc_recipients,
      'delivery_mode', m.delivery_mode,
      'from_identity_id', m.from_identity_id,
      'sender', (
        select jsonb_build_object('id', i.id, 'email', i.email, 'name', i.name, 'verified_at', i.verified_at)
        from public.corporate_mail_identities i where i.id = m.from_identity_id
      ),
      'signature_id', m.signature_id,
      'signature', (
        select jsonb_build_object('id', s.id, 'name', s.name, 'html', s.html, 'text_body', s.text_body)
        from public.corporate_mail_signatures s where s.id = m.signature_id
      ),
      'template_id', m.template_id,
      'template_version_id', m.template_version_id,
      'personalization', m.personalization,
      'attachments', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', a.id, 'storage_path', a.storage_path, 'file_name', a.file_name,
          'mime_type', a.mime_type, 'file_size', a.file_size
        ) order by a.id)
        from public.corporate_mail_attachments a where a.message_id = m.id
      ), '[]'::jsonb)
    ) as snapshot
    from public.corporate_mail_messages m
    where m.id = p_message_id and m.deleted_at is null
  ) current_content
$$;
revoke all on function public.corporate_mail_content_snapshot(uuid) from public, anon, authenticated;
grant execute on function public.corporate_mail_content_snapshot(uuid) to service_role;

create or replace function public.corporate_mail_schedule_confirmed(
  p_confirmation_id uuid,
  p_actor_id uuid,
  p_message_id uuid,
  p_scheduled_at timestamptz,
  p_content_hash text,
  p_snapshot_hash text,
  p_action text
) returns boolean language plpgsql security definer set search_path = public as $$
declare
  message_row public.corporate_mail_messages%rowtype;
  confirmation_row public.corporate_mail_confirmations%rowtype;
begin
  if p_action not in ('schedule','reschedule') or p_scheduled_at < now() + interval '1 minute'
    or p_scheduled_at > now() + interval '1 year' then
    return false;
  end if;

  select * into message_row from public.corporate_mail_messages
  where id = p_message_id and deleted_at is null
  for update;
  if not found or (p_action = 'schedule' and (message_row.status <> 'draft' or message_row.scheduled_at is not null))
    or (p_action = 'reschedule' and message_row.status <> 'scheduled') then
    return false;
  end if;

  select * into confirmation_row from public.corporate_mail_confirmations c
  where c.id = p_confirmation_id and c.actor_id = p_actor_id and c.message_id = p_message_id
    and c.action = p_action and c.decision_authorized and c.content_accurate
    and c.expires_at > now()
    and c.snapshot_hash = p_snapshot_hash
    and c.action_data->>'contentHash' = p_content_hash
    and (c.action_data->>'scheduledAt')::timestamptz = p_scheduled_at
    and (
      (p_action = 'schedule' and message_row.status = 'draft')
      or (
        p_action = 'reschedule'
        and (c.action_data->>'previousScheduledAt')::timestamptz = message_row.scheduled_at
      )
    )
  for update;
  if not found or public.corporate_mail_content_snapshot(p_message_id) is distinct from p_content_hash then
    return false;
  end if;

  insert into public.corporate_mail_confirmation_uses(confirmation_id, actor_id, message_id)
  values (p_confirmation_id, p_actor_id, p_message_id)
  on conflict (confirmation_id) do nothing;
  if not found then return false; end if;

  update public.corporate_mail_messages
  set status = 'scheduled',
      scheduled_at = p_scheduled_at,
      scheduled_confirmation_id = p_confirmation_id,
      scheduled_actor_id = p_actor_id,
      scheduled_content_hash = p_content_hash,
      execution_error_code = null,
      updated_at = now()
  where id = p_message_id;
  return true;
end $$;
revoke all on function public.corporate_mail_schedule_confirmed(uuid,uuid,uuid,timestamptz,text,text,text) from public, anon, authenticated;
grant execute on function public.corporate_mail_schedule_confirmed(uuid,uuid,uuid,timestamptz,text,text,text) to service_role;

create or replace function public.corporate_mail_validate_scheduled_message(p_message_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from public.corporate_mail_messages m
    join public.corporate_mail_confirmations c on c.id = m.scheduled_confirmation_id
    join public.corporate_mail_confirmation_uses u
      on u.confirmation_id = c.id and u.actor_id = c.actor_id and u.message_id = m.id
    where m.id = p_message_id and m.deleted_at is null
      and m.status in ('scheduled','queued','sending')
      and m.scheduled_at <= now()
      and m.scheduled_actor_id = c.actor_id
      and c.action in ('schedule','reschedule')
      and c.decision_authorized and c.content_accurate
      and (c.action_data->>'scheduledAt')::timestamptz = m.scheduled_at
      and c.action_data->>'contentHash' = m.scheduled_content_hash
      and m.scheduled_content_hash = public.corporate_mail_content_snapshot(m.id)
  )
$$;
revoke all on function public.corporate_mail_validate_scheduled_message(uuid) from public, anon, authenticated;
grant execute on function public.corporate_mail_validate_scheduled_message(uuid) to service_role;

create or replace function public.corporate_mail_seed_deliveries(p_message_id uuid)
returns integer language plpgsql security definer set search_path = public as $$
declare
  inserted_count integer;
  message_row public.corporate_mail_messages%rowtype;
begin
  select * into message_row from public.corporate_mail_messages
  where id = p_message_id and deleted_at is null;
  if not found then return 0; end if;

  if message_row.delivery_mode = 'standard' then
    insert into public.corporate_mail_deliveries(message_id, recipient, status)
    values (p_message_id, jsonb_build_object(
      'kind','group',
      'email','Standard recipient group',
      'to_count',jsonb_array_length(message_row.to_recipients),
      'cc_count',jsonb_array_length(message_row.cc_recipients),
      'bcc_count',jsonb_array_length(message_row.bcc_recipients)
    ), 'queued')
    on conflict do nothing;
    get diagnostics inserted_count = row_count;
  else
    with recipients as (
      select r.value || jsonb_build_object('kind','to') as recipient
      from jsonb_array_elements(message_row.to_recipients) r
    ), inserted as (
      insert into public.corporate_mail_deliveries(message_id, recipient, status)
      select p_message_id, recipient, 'queued' from recipients
      on conflict (message_id, (lower(recipient->>'email'))) do nothing
      returning 1
    )
    select count(*) into inserted_count from inserted;
  end if;
  return inserted_count;
end $$;
revoke all on function public.corporate_mail_seed_deliveries(uuid) from public, anon, authenticated;
grant execute on function public.corporate_mail_seed_deliveries(uuid) to service_role;

create or replace function public.corporate_mail_claim_due()
returns setof public.corporate_mail_messages language plpgsql security definer set search_path = public as $$
declare due_message public.corporate_mail_messages%rowtype;
begin
  for due_message in
    select * from public.corporate_mail_messages
    where status = 'scheduled' and scheduled_at <= now() and deleted_at is null
    order by scheduled_at for update skip locked limit 25
  loop
    if public.corporate_mail_validate_scheduled_message(due_message.id) then
      update public.corporate_mail_messages set status = 'queued', updated_at = now()
      where id = due_message.id returning * into due_message;
      perform public.corporate_mail_seed_deliveries(due_message.id);
      return next due_message;
    else
      update public.corporate_mail_messages
      set status = 'failed', execution_error_code = 'schedule_validation_failed', updated_at = now()
      where id = due_message.id returning * into due_message;
      return next due_message;
    end if;
  end loop;
  return;
end $$;
revoke all on function public.corporate_mail_claim_due() from public, anon, authenticated;
grant execute on function public.corporate_mail_claim_due() to service_role;

create or replace function public.corporate_mail_consume_confirmation(
  p_confirmation_id uuid, p_actor_id uuid, p_message_id uuid, p_snapshot_hash text, p_action text
) returns boolean language plpgsql security definer set search_path = public as $$
begin
  insert into public.corporate_mail_confirmation_uses(confirmation_id, actor_id, message_id)
  select c.id, p_actor_id, p_message_id from public.corporate_mail_confirmations c
  where c.id = p_confirmation_id and c.actor_id = p_actor_id and c.message_id = p_message_id
    and c.snapshot_hash = p_snapshot_hash and c.action = p_action
    and c.decision_authorized and c.content_accurate
    and c.expires_at > now()
  on conflict (confirmation_id) do nothing;
  return found;
end $$;
revoke all on function public.corporate_mail_consume_confirmation(uuid,uuid,uuid,text,text) from public, anon, authenticated;
grant execute on function public.corporate_mail_consume_confirmation(uuid,uuid,uuid,text,text) to service_role;

create or replace function public.corporate_mail_queue_message(p_message_id uuid)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  update public.corporate_mail_messages set status = 'queued', updated_at = now()
  where id = p_message_id and status = 'draft' and deleted_at is null;
  if not found then return false; end if;
  perform public.corporate_mail_seed_deliveries(p_message_id);
  return true;
end $$;
revoke all on function public.corporate_mail_queue_message(uuid) from public, anon, authenticated;
grant execute on function public.corporate_mail_queue_message(uuid) to service_role;

create or replace function public.corporate_mail_attach_draft_pdf(
  p_message_id uuid,
  p_storage_path text,
  p_file_name text,
  p_file_size integer,
  p_created_by uuid
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  current_status text;
  attachment_count integer;
  attachment_bytes bigint;
  new_attachment_id uuid;
begin
  if p_file_size < 1 or p_file_size > 5242880
    or p_file_name is null or char_length(p_file_name) not between 1 and 200
    or p_storage_path is null or p_storage_path not like p_message_id::text || '/%' then
    return null;
  end if;
  select status into current_status from public.corporate_mail_messages
  where id = p_message_id and deleted_at is null for update;
  if current_status is distinct from 'draft' then return null; end if;
  select count(*), coalesce(sum(file_size), 0) into attachment_count, attachment_bytes
  from public.corporate_mail_attachments where message_id = p_message_id;
  if attachment_count >= 10 or attachment_bytes + p_file_size > 15728640 then return null; end if;

  insert into public.corporate_mail_attachments(
    message_id, storage_path, file_name, mime_type, file_size, created_by
  ) values (p_message_id, p_storage_path, p_file_name, 'application/pdf', p_file_size, p_created_by)
  returning id into new_attachment_id;
  return new_attachment_id;
end $$;
revoke all on function public.corporate_mail_attach_draft_pdf(uuid,text,text,integer,uuid) from public, anon, authenticated;
grant execute on function public.corporate_mail_attach_draft_pdf(uuid,text,text,integer,uuid) to service_role;

create or replace function public.corporate_mail_trigger_contact_automation(p_source_message_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  source_row public.customer_messages%rowtype;
  automation_row public.corporate_mail_automations%rowtype;
  template_row public.corporate_mail_templates%rowtype;
  identity_row public.corporate_mail_identities%rowtype;
  run_id uuid;
  new_message_id uuid;
  template_version_id uuid;
begin
  select * into source_row from public.customer_messages
  where id = p_source_message_id and source = 'contact';
  if not found then return jsonb_build_object('queued', false, 'reason', 'not_contact_form'); end if;

  select * into automation_row from public.corporate_mail_automations
  where trigger_key = 'contact_submitted' for share;
  if not found or not automation_row.enabled then
    return jsonb_build_object('queued', false, 'reason', 'disabled');
  end if;

  insert into public.corporate_mail_automation_runs(automation_id, source_message_id, status)
  values (automation_row.id, source_row.id, 'queued')
  on conflict (automation_id, source_message_id) do nothing
  returning id into run_id;
  if run_id is null then
    return jsonb_build_object('queued', false, 'reason', 'duplicate');
  end if;

  select * into template_row from public.corporate_mail_templates
  where id = automation_row.template_id and archived = false and sensitive = false for share;
  select * into identity_row from public.corporate_mail_identities
  where id = automation_row.from_identity_id and verified_at is not null for share;
  if not found or template_row.id is null or identity_row.id is null then
    update public.corporate_mail_automation_runs
    set status = 'configuration_invalid', error_code = 'automation_configuration_invalid', updated_at = now()
    where id = run_id;
    return jsonb_build_object('queued', false, 'reason', 'configuration_invalid');
  end if;

  select id into template_version_id from public.corporate_mail_template_versions
  where template_id = template_row.id order by version desc limit 1;
  insert into public.corporate_mail_messages(
    subject, html, text_body, to_recipients, cc_recipients, bcc_recipients,
    delivery_mode, from_identity_id, template_id, template_version_id,
    personalization, status, automation_run_id
  ) values (
    template_row.subject, template_row.html, template_row.text_body,
    jsonb_build_array(jsonb_build_object('email', lower(source_row.email), 'name', source_row.name)),
    '[]'::jsonb, '[]'::jsonb, 'private_bulk', identity_row.id,
    template_row.id, template_version_id, '[]'::jsonb, 'queued', run_id
  ) returning id into new_message_id;

  insert into public.corporate_mail_deliveries(message_id, recipient, status)
  values (
    new_message_id,
    jsonb_build_object('email', lower(source_row.email), 'name', source_row.name, 'kind', 'to'),
    'queued'
  );
  update public.corporate_mail_automation_runs
  set message_id = new_message_id, updated_at = now()
  where id = run_id;
  return jsonb_build_object('queued', true);
end $$;
revoke all on function public.corporate_mail_trigger_contact_automation(uuid) from public, anon, authenticated;
grant execute on function public.corporate_mail_trigger_contact_automation(uuid) to service_role;

create or replace function public.corporate_mail_claim_deliveries(p_limit integer default 10)
returns setof public.corporate_mail_deliveries language plpgsql security definer set search_path = public as $$
begin
  return query
  with candidates as (
    select d.id from public.corporate_mail_deliveries d
    join public.corporate_mail_messages m on m.id = d.message_id
    where d.status = 'queued' and m.status in ('queued','sending') and m.deleted_at is null
      and (m.scheduled_at is null or m.scheduled_at <= now())
      and (
        m.delivery_mode = 'private_bulk'
        or not exists (
          select 1 from public.corporate_mail_deliveries active
          where active.message_id = m.id and active.status = 'sending'
        )
      )
    order by d.created_at, d.id
    for update of d skip locked
    limit least(greatest(coalesce(p_limit, 1), 1), 10)
  )
  update public.corporate_mail_deliveries d
  set status = 'sending', attempt_count = d.attempt_count + 1,
      last_attempt_at = now(), updated_at = now()
  from candidates c where d.id = c.id
  returning d.*;
end $$;
revoke all on function public.corporate_mail_claim_deliveries(integer) from public, anon, authenticated;
grant execute on function public.corporate_mail_claim_deliveries(integer) to service_role;

create or replace function public.corporate_mail_prepare_retry(p_message_id uuid)
returns integer language plpgsql security definer set search_path = public as $$
declare
  failed_count integer;
  current_status text;
begin
  select status into current_status from public.corporate_mail_messages
  where id = p_message_id and deleted_at is null for update;
  if current_status is distinct from 'failed' then return 0; end if;
  select count(*) into failed_count from public.corporate_mail_deliveries
  where message_id = p_message_id and status = 'failed' and attempt_count < 5;
  if failed_count = 0 or exists (
    select 1 from public.corporate_mail_deliveries
    where message_id = p_message_id and status = 'failed' and attempt_count >= 5
  ) then return 0; end if;
  update public.corporate_mail_deliveries
  set status = 'queued', idempotency_key = gen_random_uuid(), error_code = null, updated_at = now()
  where message_id = p_message_id and status = 'failed';
  update public.corporate_mail_messages set status = 'queued', updated_at = now()
  where id = p_message_id and status = 'failed' and deleted_at is null;
  return failed_count;
end $$;
revoke all on function public.corporate_mail_prepare_retry(uuid) from public, anon, authenticated;
grant execute on function public.corporate_mail_prepare_retry(uuid) to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('corporate-mail-attachments', 'corporate-mail-attachments', false, 10485760,
  array['application/pdf','image/jpeg','image/png','text/plain'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists corporate_mail_attachment_admin_read on storage.objects;
create policy corporate_mail_attachment_admin_read on storage.objects for select to authenticated
using (bucket_id = 'corporate-mail-attachments' and public.is_admin());

create extension if not exists pg_cron;
create extension if not exists pg_net;

do $$
begin
  if not exists (select 1 from cron.job where jobname = 'corporate-mail-worker-minute') then
    perform cron.schedule(
      'corporate-mail-worker-minute',
      '* * * * *',
      $job$
        select net.http_post(
          url := (select decrypted_secret from vault.decrypted_secrets where name = 'corporate_mail_worker_url' limit 1),
          headers := jsonb_build_object(
            'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'corporate_mail_worker_secret' limit 1),
            'Content-Type', 'application/json'
          ),
          body := '{}'::jsonb
        )
        where exists (select 1 from vault.decrypted_secrets where name = 'corporate_mail_worker_url')
          and exists (select 1 from vault.decrypted_secrets where name = 'corporate_mail_worker_secret');
      $job$
    );
  end if;
end $$;

