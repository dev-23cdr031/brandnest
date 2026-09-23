-- =============================================
-- BrandNest: Set Team 2 to 1 week win
-- Run this ENTIRE file in Supabase SQL Editor
-- =============================================
-- 1. Add the weeksWins column if it doesn't exist yet.
-- 2. Set Team 2's weeksWins to 1 (Team 1 stays at 4).
-- Every dashboard (Admin / HR / CRM / Tester / Developer) reads from the same
-- public.teams rows, so this single update reflects everywhere.

-- Step 1: create the column if missing
alter table public.teams
  add column if not exists weeksWins integer default 0;

-- Step 2: Team 2 now has 1 week win
update public.teams
set weeksWins = 1
where lower(name) in ('team 2', 'team2');

-- Verify
select id, name, weeksWins from public.teams order by id;
