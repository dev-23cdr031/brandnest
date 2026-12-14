# Visitor analytics setup

Analytics requires visitor opt-in. The default raw-data retention period is 90 days. The dashboard is restricted to administrators and must not expose the Supabase service-role key to browsers.

## Deployment

1. Review and apply the analytics migrations in order with your Supabase migration pipeline.
2. Set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and the server-only `SUPABASE_SERVICE_ROLE_KEY` in the deployment environment. Never prefix the service-role key with `NEXT_PUBLIC_`.
3. Ensure the project permits `pg_cron`. The first migration installs the extension and schedules hourly maintenance; it fails rather than silently skipping retention if scheduling is unavailable. Verify that the job exists and runs successfully in your project.
4. Deploy the application and open Visitor Analytics from the admin dashboard. Migration files and local changes do not update a deployed site automatically.

## Verification

Use a test environment and a browser with a fresh storage profile:

Run the offline checks with:

```powershell
node --test tests\analytics-client.test.cjs app\api\analytics\__tests__\validation.test.cjs app\api\analytics\__tests__\confirmed.test.cjs
npx tsc --noEmit
```

These checks do not replace testing the migrations and end-to-end flows against a test Supabase project.

- Before accepting analytics, navigate and interact with public pages; verify no analytics sessions or events are stored.
- Accept analytics, visit multiple pages, scroll and click, then verify the corresponding data appears in the admin dashboard. Confirm live data refreshes without a manual page refresh.
- Reject or withdraw consent, then verify subsequent interactions no longer create analytics events. Repeat with browser privacy signals enabled.
- Submit a test form and distinguish confirmed submissions from clicks and attempts. Verify no form values, passwords, OTPs, private messages, or payment information appear in analytics.
- Check that anonymous and non-admin accounts cannot read analytics records or access reports, and that visitors cannot modify another visitor's session.
- Check the retention job, its execution history, and deletion of expired records in the test environment.

Analytics may be unavailable when the database, scheduled job, or environment variables are not configured. Do not treat missing data as evidence that no visitors arrived.

## Current limitations

- Tracking is pseudonymous, limited to consented traffic, and excludes recognized administrators. Bot detection and outcome recording are best-effort.
- Campaign parameters, location, account identity and detailed device fingerprints are not collected. Traffic sources and device information are coarse.
- Contact, application and order outcomes are server-confirmed when an eligible analytics session and page view can be matched; login and signup signals are not server-confirmed.
- The click heatmap is a normalized coordinate visualization, not an overlay on a page screenshot. Browser support affects performance metrics.
- The migrations and database-backed flows still require testing against a Supabase project before production deployment.

## Confirmed submissions

Successful contact messages, applications and orders are recorded as confirmed only after their database insert succeeds, independently of confirmation email delivery. Recording is best-effort: it requires a consented, active analytics session and a previously recorded matching page view, and it can be missed if analytics is unavailable or times out. Disabled conversion names do not appear in conversion reports. Browser-reported successes remain unconfirmed; they are not added to confirmed totals. No submitted values or business record identifiers are sent to analytics.
