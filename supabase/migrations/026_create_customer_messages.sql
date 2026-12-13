-- Run in the Supabase SQL Editor after 009_fix_is_admin_function.sql.
create table if not exists public.customer_messages (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  source text not null check (source in ('contact', 'wizard')),
  name text not null check (char_length(name) between 1 and 120),
  email text not null check (char_length(email) between 3 and 254),
  phone text not null default '',
  company text not null default '',
  audience text not null default '',
  service text not null default '',
  budget text not null default '',
  deadline text not null default '',
  description text not null check (char_length(description) between 1 and 5000),
  attachment_path text,
  attachment_name text
);

create index if not exists customer_messages_created_at_idx
  on public.customer_messages (created_at desc);

alter table public.customer_messages enable row level security;

drop policy if exists "admin_select_customer_messages" on public.customer_messages;
create policy "admin_select_customer_messages"
  on public.customer_messages for select to authenticated
  using (public.is_admin());

revoke all on public.customer_messages from anon, authenticated;
grant select on public.customer_messages to authenticated;
grant select, insert on public.customer_messages to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'customer-message-attachments',
  'customer-message-attachments',
  false,
  5242880,
  array['application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'image/jpeg', 'image/png', 'text/plain']
)
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "admin_read_customer_message_attachments" on storage.objects;
create policy "admin_read_customer_message_attachments"
  on storage.objects for select to authenticated
  using (bucket_id = 'customer-message-attachments' and public.is_admin());
