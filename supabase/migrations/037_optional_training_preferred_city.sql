alter table public.training_enrollments
  alter column preferred_city drop not null;

alter table public.training_enrollments
  drop constraint if exists training_enrollments_preferred_city_check;

alter table public.training_enrollments
  add constraint training_enrollments_preferred_city_check
  check (preferred_city is null or char_length(preferred_city) between 1 and 100);
