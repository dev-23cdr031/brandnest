-- Allow the server-side service role to delete training enrollment submissions.
grant delete on table public.training_enrollments to service_role;
