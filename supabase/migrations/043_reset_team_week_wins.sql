-- =============================================
-- BrandNest: Reset Team 1 and Team 2 week wins
-- =============================================
-- Preserve all other team records and unrelated team fields.

alter table public.teams
  add column if not exists weeksWins integer default 0;

update public.teams
set weeksWins = 0
where lower(name) in ('team 1', 'team1', 'team 2', 'team2');

select id, name, weeksWins
from public.teams
order by id;
