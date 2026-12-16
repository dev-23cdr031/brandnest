-- ============================================
-- Instagram Influencer tables (role-scoped RLS by email)
-- ============================================

create table public.instagram_influencer_campaigns (
  id uuid primary key default gen_random_uuid(),
  influencer_email text not null,
  brand_name text not null,
  campaign_name text not null,
  platform text not null default 'Instagram' check (platform in ('Instagram', 'YouTube', 'TikTok', 'Facebook', 'LinkedIn')),
  content_type text not null default 'Reel' check (content_type in ('Reel', 'Post', 'Story', 'Video', 'Carousel')),
  status text not null default 'Assigned' check (status in ('Assigned', 'In Progress', 'Review', 'Completed', 'On Hold')),
  deadline timestamptz,
  deliverables text,
  rate text,
  notes text,
  created_at timestamptz not null default now()
);
create index instagram_influencer_campaigns_email on public.instagram_influencer_campaigns(influencer_email);
create index instagram_influencer_campaigns_status on public.instagram_influencer_campaigns(status);
alter table public.instagram_influencer_campaigns enable row level security;

create policy instagram_influencer_campaigns_own on public.instagram_influencer_campaigns
  for all
  using (auth.jwt() ->> 'email' = influencer_email)
  with check (auth.jwt() ->> 'email' = influencer_email);

create policy instagram_influencer_campaigns_admin on public.instagram_influencer_campaigns
  for all
  using (exists (select 1 from auth.users where auth.users.id = auth.uid() and auth.users.raw_user_meta_data ->> 'role' = 'admin'));

create table public.instagram_influencer_earnings (
  id uuid primary key default gen_random_uuid(),
  influencer_email text not null,
  campaign_name text not null,
  brand_name text not null,
  amount_earned text not null,
  source text,
  paid boolean not null default false,
  paid_at timestamptz,
  description text,
  created_at timestamptz not null default now()
);
create index instagram_influencer_earnings_email on public.instagram_influencer_earnings(influencer_email);
alter table public.instagram_influencer_earnings enable row level security;

create policy instagram_influencer_earnings_own on public.instagram_influencer_earnings
  for all
  using (auth.jwt() ->> 'email' = influencer_email)
  with check (auth.jwt() ->> 'email' = influencer_email);

create policy instagram_influencer_earnings_admin on public.instagram_influencer_earnings
  for all
  using (exists (select 1 from auth.users where auth.users.id = auth.uid() and auth.users.raw_user_meta_data ->> 'role' = 'admin'));

create table public.instagram_influencer_collaborations (
  id uuid primary key default gen_random_uuid(),
  influencer_email text not null,
  collaborator_name text not null,
  collaborator_handle text,
  collaboration_type text not null default 'Paid' check (collaboration_type in ('Paid', 'Barter', 'Gifted')),
  status text not null default 'Proposed' check (status in ('Proposed', 'Accepted', 'In Progress', 'Completed', 'Cancelled')),
  notes text,
  created_at timestamptz not null default now()
);
create index instagram_influencer_collaborations_email on public.instagram_influencer_collaborations(influencer_email);
alter table public.instagram_influencer_collaborations enable row level security;

create policy instagram_influencer_collaborations_own on public.instagram_influencer_collaborations
  for all
  using (auth.jwt() ->> 'email' = influencer_email)
  with check (auth.jwt() ->> 'email' = influencer_email);

create policy instagram_influencer_collaborations_admin on public.instagram_influencer_collaborations
  for all
  using (exists (select 1 from auth.users where auth.users.id = auth.uid() and auth.users.raw_user_meta_data ->> 'role' = 'admin'));

grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;