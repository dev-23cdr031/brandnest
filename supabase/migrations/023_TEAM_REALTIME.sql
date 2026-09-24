-- =============================================
-- BrandNest: Enable realtime for team points
-- Run this ENTIRE file in Supabase SQL Editor
-- =============================================
-- Adds the teams table to the supabase_realtime publication so point updates
-- made by the admin reflect instantly in every dashboard.

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      alter publication supabase_realtime add table public.teams;
    exception
      when duplicate_object then null;
    end;
  end if;
end $$;
