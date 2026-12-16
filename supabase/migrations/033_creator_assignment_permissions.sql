-- Replace the permissive self-management policies on creator assignment tables.
-- public.is_admin() is the existing server-side Admin check from migration 009.
do $$
declare
  table_name text;
  policy_name text;
begin
  foreach table_name in array array[
    'video_editor_projects', 'video_editor_clients', 'video_editor_earnings',
    'instagram_influencer_campaigns', 'instagram_influencer_collaborations',
    'instagram_influencer_earnings'
  ] loop
    for policy_name in
      select policyname from pg_catalog.pg_policies
      where schemaname = 'public' and tablename = table_name
    loop
      execute format('drop policy %I on public.%I', policy_name, table_name);
    end loop;
    execute format('alter table public.%I enable row level security', table_name);
    execute format('revoke all on public.%I from public, anon, authenticated', table_name);
    execute format('grant select, insert, update, delete on public.%I to authenticated', table_name);
    execute format('grant all on public.%I to service_role', table_name);
    execute format(
      'create policy admin_manage on public.%I for all to authenticated using (public.is_admin()) with check (public.is_admin())',
      table_name
    );
  end loop;
end $$;

create policy editor_read_projects on public.video_editor_projects for select to authenticated
  using (lower(editor_email) = lower(public.current_user_email()));
create policy editor_update_project_status on public.video_editor_projects for update to authenticated
  using (lower(editor_email) = lower(public.current_user_email()))
  with check (lower(editor_email) = lower(public.current_user_email()));
create policy editor_read_clients on public.video_editor_clients for select to authenticated
  using (lower(assigned_to_email) = lower(public.current_user_email()));
create policy editor_read_earnings on public.video_editor_earnings for select to authenticated
  using (lower(editor_email) = lower(public.current_user_email()));

create policy influencer_read_campaigns on public.instagram_influencer_campaigns for select to authenticated
  using (lower(influencer_email) = lower(public.current_user_email()));
create policy influencer_update_campaign_status on public.instagram_influencer_campaigns for update to authenticated
  using (lower(influencer_email) = lower(public.current_user_email()))
  with check (lower(influencer_email) = lower(public.current_user_email()));
create policy influencer_read_collaborations on public.instagram_influencer_collaborations for select to authenticated
  using (lower(influencer_email) = lower(public.current_user_email()));
create policy influencer_read_earnings on public.instagram_influencer_earnings for select to authenticated
  using (lower(influencer_email) = lower(public.current_user_email()));

create or replace function public.creator_status_only()
returns trigger language plpgsql set search_path = pg_catalog, public as $$
begin
  if auth.role() is distinct from 'service_role' and not coalesce(public.is_admin(), false)
     and (to_jsonb(new) - 'status') is distinct from (to_jsonb(old) - 'status') then
    raise exception 'Only an admin can change assignment details' using errcode = '42501';
  end if;
  return new;
end $$;

create trigger video_editor_project_status_only
  before update on public.video_editor_projects
  for each row execute function public.creator_status_only();
create trigger influencer_campaign_status_only
  before update on public.instagram_influencer_campaigns
  for each row execute function public.creator_status_only();
