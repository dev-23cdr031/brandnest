-- =============================================
-- BrandNest: Weekly points for the Total Points page
-- Run this ENTIRE file in Supabase SQL Editor
-- =============================================
-- Adds a weeklyPoints JSONB column that stores the current week's points,
-- keyed by week so points reset automatically every Monday.
-- Every dashboard (Admin / HR / CRM / Tester / Developer) reads from the same
-- public.teams rows, so this single change reflects everywhere.

-- Step 1: create the column if missing (quoted to preserve camelCase "weeklyPoints")
alter table public.teams
  add column if not exists "weeklyPoints" jsonb;

-- Verify
select id, name, "weeklyPoints" from public.teams order by id;
