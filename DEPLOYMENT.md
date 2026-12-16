# AvsarFinder Deployment & Configuration Guide

## 1. Supabase Database & Security Setup

1. Create a Supabase project at [supabase.com](https://supabase.com).
2. In the **SQL Editor**, run the migration files in order:
   1. `supabase/migrations/001_initial_schema.sql` — Creates all 22 core tables plus GIN/FTS indexes.
   2. `supabase/migrations/002_rls_and_functions.sql` — Enables strict Row-Level Security (RLS), full-text `search_vector` triggers, auto-profile creation on signup, and initial extensible taxonomy categories.
   3. `supabase/migrations/003_search_rpc.sql` — Installs the `search_opportunities` PostgreSQL full-text search RPC.
   4. `supabase/migrations/004_gemini_system_a_and_b.sql` — Adds System A (`background_jobs`, `search_cache`, `provider_usage_logs`, `verification_logs`, extended opportunity verification columns) and System B (`user_opportunity_matches`, `matching_jobs`, `ai_budget_config`).
3. Copy your Project URL, `anon` key, and `service_role` key into `.env.local` (or Vercel Environment Variables).

## 2. Creating the First Super Admin

1. Register a user via `/auth/signup` in AvsarFinder.
2. In Supabase SQL Editor, promote that user in `admin_users`:

```sql
INSERT INTO public.admin_users (user_id, role)
SELECT id, 'super_admin' FROM auth.users WHERE email = 'your-admin@example.com'
ON CONFLICT (user_id) DO UPDATE SET role = 'super_admin';
```

3. Sign in and visit `/admin` to register official sources, trigger discovery sweeps, inspect extraction logs, and configure AdSense slots.

## 3. Gemini AI, Search Provider & Government API Adapters

AvsarFinder supports multiple interchangeable adapters configured via environment variables (see `.env.example`):

- **Google Gemini AI + Google Search Grounding**: `GEMINI_API_KEY`, `GEMINI_MODEL` (defaults to `gemini-3.5-flash-lite`) — powers System A search grounding + structured JSON extraction and System B complex-rule explanations (governed by daily/monthly token & request budgets in `ai_budget_config`).
- **Google Custom Search JSON API**: `GOOGLE_CSE_API_KEY`, `GOOGLE_CSE_CX`
- **Serper.dev**: `SERPER_API_KEY`
- **Tavily Search**: `TAVILY_API_KEY`
- **Brave Web Search (Optional)**: `BRAVE_SEARCH_API_KEY` (skipped unless configured and not disabled via `ENABLE_BRAVE_SEARCH=false`)
- **Custom Webhook Search Endpoint (Optional)**: `CUSTOM_SEARCH_API_URL`, `CUSTOM_SEARCH_API_KEY`
- **Open Government Data Platform India (data.gov.in) (Optional)**: `OGD_INDIA_API_KEY`, `OGD_INDIA_RESOURCE_IDS`
- **API Setu (Optional)**: `API_SETU_CLIENT_ID`, `API_SETU_API_KEY`, `API_SETU_BASE_URL` (skipped unless configured and not disabled via `ENABLE_API_SETU=false`)

Only configured adapters are invoked during discovery sweeps. Adapters awaiting credentials report their status honestly in `/sources`, `/admin`, and `/api/health`.

## 4. Vercel Deployment & Autonomous Cron Schedules

`vercel.json` configures two scheduled jobs:
- `/api/cron/discover` (`0 */4 * * *`): Runs System A (`runSystemADiscoveryOrchestrator`) using Gemini Google Search grounding + Tavily + configured search providers, extracts structured opportunities, verifies official sources, and triggers System B incremental matching.
- `/api/cron/monitor` (`*/30 * * * *`): Runs registered source ingestion (`runIngestionPipeline`) and `runSystemAMonitorCycle` (deadline expiry sweep, official source update diffs, and background job queue retries).

Set `CRON_SECRET` in Vercel Environment Variables so Vercel Cron requests authenticate cleanly with `Authorization: Bearer <CRON_SECRET>`.
