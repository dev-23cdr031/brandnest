create table public.brandnest_ai_conversations (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  title text not null default 'New conversation'
    check (char_length(btrim(title)) between 1 and 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.brandnest_ai_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.brandnest_ai_conversations(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null check (char_length(content) between 1 and 8000),
  created_at timestamptz not null default now()
);

create table public.brandnest_ai_audit (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  action text not null check (char_length(action) between 1 and 80),
  conversation_id uuid references public.brandnest_ai_conversations(id) on delete set null,
  metadata jsonb not null default '{}'::jsonb
    check (not (metadata ? 'prompt') and not (metadata ? 'content') and not (metadata ? 'message') and not (metadata ? 'pii')),
  created_at timestamptz not null default now()
);

alter table public.brandnest_ai_conversations enable row level security;
alter table public.brandnest_ai_messages enable row level security;
alter table public.brandnest_ai_audit enable row level security;

revoke all on table public.brandnest_ai_conversations from public, anon, authenticated;
revoke all on table public.brandnest_ai_messages from public, anon, authenticated;
revoke all on table public.brandnest_ai_audit from public, anon, authenticated;
grant all on table public.brandnest_ai_conversations to service_role;
grant all on table public.brandnest_ai_messages to service_role;
grant all on table public.brandnest_ai_audit to service_role;

create policy "brandnest_ai_conversation_owner_select"
  on public.brandnest_ai_conversations for select to authenticated
  using (owner_id = auth.uid());
create policy "brandnest_ai_conversation_owner_insert"
  on public.brandnest_ai_conversations for insert to authenticated
  with check (owner_id = auth.uid());
create policy "brandnest_ai_conversation_owner_update"
  on public.brandnest_ai_conversations for update to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy "brandnest_ai_conversation_owner_delete"
  on public.brandnest_ai_conversations for delete to authenticated
  using (owner_id = auth.uid());

create policy "brandnest_ai_message_owner_select"
  on public.brandnest_ai_messages for select to authenticated
  using (owner_id = auth.uid());
create policy "brandnest_ai_message_owner_insert"
  on public.brandnest_ai_messages for insert to authenticated
  with check (owner_id = auth.uid());
create policy "brandnest_ai_message_owner_update"
  on public.brandnest_ai_messages for update to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy "brandnest_ai_message_owner_delete"
  on public.brandnest_ai_messages for delete to authenticated
  using (owner_id = auth.uid());

create policy "brandnest_ai_audit_owner_select"
  on public.brandnest_ai_audit for select to authenticated
  using (owner_id = auth.uid());

create index brandnest_ai_conversations_owner_updated_idx
  on public.brandnest_ai_conversations(owner_id, updated_at desc);
create index brandnest_ai_messages_conversation_created_idx
  on public.brandnest_ai_messages(conversation_id, created_at);
create index brandnest_ai_audit_owner_created_idx
  on public.brandnest_ai_audit(owner_id, created_at desc);

create function public.brandnest_ai_message_owner_guard()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  if not exists (
    select 1
    from public.brandnest_ai_conversations
    where id = new.conversation_id and owner_id = new.owner_id
  ) then
    raise exception 'Conversation owner mismatch' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function public.brandnest_ai_message_owner_guard() from public, anon, authenticated;

create trigger brandnest_ai_message_owner_guard
before insert or update of conversation_id, owner_id
on public.brandnest_ai_messages
for each row execute function public.brandnest_ai_message_owner_guard();
