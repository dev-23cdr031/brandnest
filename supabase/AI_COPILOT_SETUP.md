# Brandnest AI Copilot setup

## 1. Apply the database migration

Apply `supabase/migrations/035_brandnest_ai_copilot.sql` in Supabase SQL Editor, or deploy migrations through the Supabase CLI. The migration creates:

- Per-user conversation and message rows
- Metadata-only audit rows
- Strict owner RLS policies
- Owner mismatch guards
- No direct anonymous or authenticated table grants

Existing tables and policies are not changed.
If the migration has not been applied, the aggregate overview can still load, but saved chat history and chat requests will remain unavailable.

## 2. Configure Gemini

Set `GEMINI_API_KEY` only in the server environment:

```env
GEMINI_API_KEY=<server-only Gemini API key>
```

For local Next.js development, add it to `.env.local`. Do not prefix it with `NEXT_PUBLIC_`, do not commit credentials, and do not expose it through client code.

Until the key is configured, overview data can still be read, while chat requests return an explicit `ai_unavailable` configuration error.
The key is sent to Google's Gemini endpoint in a server-side request header and is never exposed to browser code.
The server currently uses the `gemini-3-flash-preview` model with the Gemini API `v1beta` `generateContent` endpoint. Restart the Next.js server after changing `.env.local` so the server process reloads environment variables.

## 3. Required Supabase server configuration

The copilot reuses the existing server-only service role client. Configure:

```env
NEXT_PUBLIC_SUPABASE_URL=<project URL>
SUPABASE_SERVICE_ROLE_KEY=<server-only service role key>
NEXT_PUBLIC_SUPABASE_ANON_KEY=<public anonymous key>
```

Keep `SUPABASE_SERVICE_ROLE_KEY` server-only. The API validates the Supabase bearer token and static `isAdminEmail` allowlist independently of the UI.

## 4. Security and data boundaries

The API only queries fixed verified tables and columns. It does not accept SQL or table names. User questions are bounded and can select only a fixed action and reporting window; question text never chooses tables or SQL. The sanitized current question is sent to Gemini together with the fixed action instructions and aggregate-only JSON so answers can address the actual question. Common email addresses and phone-number patterns are redacted before transmission. Database PII, raw database rows, and assistant history are not sent. Follow-ups may include only fixed categories derived from prior user questions, never prior message text. Do not enter sensitive personal information in a question.

Conversation messages are owner-scoped. Every API read and update checks the authenticated owner, and rate limiting plus same-origin checks protect chat requests. Audit records contain action, range, intent, outcome, provider, and optional HTTP status metadata only; they do not contain prompts or PII.

The reporting presets are `today`, `thisMonth`, the last 7/30/90 UTC calendar days (including today), and all available records. A question that explicitly asks for today, this month, the last 7/30/90 days, or all time overrides the selected preset. The recorded `amount_due` total is always all-time: it has month semantics but no due timestamp, so it is never filtered by `paid_date` or presented as due in the selected window. Recorded `amount_paid` is filtered by `paid_date` for the selected reporting window; undated payments are excluded from ranged paid totals. Lead, CRM, and order records use their creation timestamp. Current project statuses remain unfiltered current-state counts, not historical trends. The overview labels project-payment amounts as recorded project payments (currency is unknown) and excludes malformed amount cells from totals. CRM records and lead intake remain separate counts; order prices are never treated as revenue. `due_day` is not a deadline. Larger sources are paged and capped at 10,000 rows; capped counts are marked partial rather than presented as complete.

Attendance, employee task/performance data, expenses, report submissions, lead follow-up/conversion, and team/department performance are unavailable in the verified schema. The aggregate API exposes counts and statuses only, not employee or project names. Employee incident reports are never used as performance data.
