create table if not exists public.season1_total_points (
  id text primary key,
  name text not null,
  team_name text not null check (team_name in ('Team 1', 'Team 2')),
  points integer check (points is null or points >= 0)
);

alter table public.season1_total_points enable row level security;

drop policy if exists "Allow public read season 1 total points" on public.season1_total_points;
create policy "Allow public read season 1 total points"
  on public.season1_total_points for select
  to anon, authenticated
  using (true);

drop policy if exists "Allow admins to manage season 1 total points" on public.season1_total_points;
create policy "Allow admins to manage season 1 total points"
  on public.season1_total_points for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

grant select on public.season1_total_points to anon, authenticated;
grant insert, update, delete on public.season1_total_points to authenticated;

insert into public.season1_total_points (id, name, team_name, points)
values
  ('ranjani-p', 'Ranjani P', 'Team 2', 132),
  ('ridhesha', 'Ridhesha', 'Team 1', 113),
  ('rhea', 'Rhea', 'Team 1', 75),
  ('devv-sharan', 'Devv Sharan', 'Team 2', 66),
  ('gokul-shankar', 'Gokul Shankar', 'Team 1', 39),
  ('ranjith', 'Ranjith', 'Team 1', 22),
  ('roshini', 'Roshini', 'Team 2', 10),
  ('manju-sri', 'Manju Sri', 'Team 1', 93),
  ('priyanka', 'Priyanka', 'Team 1', 78),
  ('prakalya', 'Prakalya', 'Team 2', 51),
  ('dhavanithi', 'Dhavanithi', 'Team 2', 30),
  ('gokulavarshini', 'Gokula Varshini', 'Team 2', 3),
  ('keerthi', 'Keerthi', 'Team 2', 8)
on conflict (id) do nothing;
