-- ============================================================================
-- AvsarFinder Add-On: System A (Continuous AI Discovery) & System B (Matching)
-- Preserves all existing tables and extends them safely.
-- ============================================================================

-- 1. Extend opportunities with System A verification & AI extraction columns
ALTER TABLE public.opportunities
  ADD COLUMN IF NOT EXISTS official_verification_status TEXT NOT NULL DEFAULT 'NEEDS_REVIEW'
    CHECK (official_verification_status IN (
      'VERIFIED_OFFICIAL',
      'OFFICIAL_SOURCE_FOUND',
      'SECONDARY_SOURCE_ONLY',
      'NEEDS_REVIEW',
      'SOURCE_UNAVAILABLE',
      'EXPIRED',
      'WITHDRAWN',
      'UNKNOWN'
    )),
  ADD COLUMN IF NOT EXISTS official_application_url TEXT,
  ADD COLUMN IF NOT EXISTS salary_or_stipend TEXT,
  ADD COLUMN IF NOT EXISTS application_fee_summary TEXT,
  ADD COLUMN IF NOT EXISTS selection_process TEXT,
  ADD COLUMN IF NOT EXISTS important_instructions TEXT,
  ADD COLUMN IF NOT EXISTS location_text TEXT,
  ADD COLUMN IF NOT EXISTS ai_extracted_data JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS verification_evidence JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS last_verified_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_opportunities_official_ver_status
  ON public.opportunities(official_verification_status, last_verified_at DESC);

-- 2. Extend user_qualifications with voluntary disability status & preferred categories
ALTER TABLE public.user_qualifications
  ADD COLUMN IF NOT EXISTS disability_status TEXT,
  ADD COLUMN IF NOT EXISTS preferred_categories TEXT[] NOT NULL DEFAULT '{}';

-- 3. System A: Idempotent Background Job Queue (Retries, Backoff, Concurrency Guard)
CREATE TABLE IF NOT EXISTS public.background_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_type TEXT NOT NULL CHECK (job_type IN (
    'discovery_sweep',
    'source_crawl',
    'ai_extract',
    'verify_opportunity',
    'deadline_monitor',
    'update_monitor',
    'user_matching'
  )),
  idempotency_key TEXT UNIQUE,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'completed', 'failed', 'dead_letter')),
  priority INTEGER NOT NULL DEFAULT 50,
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 3,
  next_run_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  locked_at TIMESTAMPTZ,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  last_error TEXT,
  result JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_background_jobs_queue
  ON public.background_jobs(status, next_run_at, priority DESC);

-- 4. Search & Extraction Cache (Minimizes API Costs & Repeated Queries)
CREATE TABLE IF NOT EXISTS public.search_cache (
  cache_key TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  query_text TEXT NOT NULL,
  results JSONB NOT NULL DEFAULT '[]'::jsonb,
  grounding_metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_search_cache_expires ON public.search_cache(expires_at);

-- 5. Provider Quota, Token Usage & Cost Budget Tracking
CREATE TABLE IF NOT EXISTS public.provider_usage_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider TEXT NOT NULL, -- gemini_search, gemini_extract, gemini_explain, tavily, google_cse, serper, brave
  operation TEXT NOT NULL,
  model_name TEXT,
  prompt_tokens INTEGER NOT NULL DEFAULT 0,
  candidates_tokens INTEGER NOT NULL DEFAULT 0,
  total_tokens INTEGER NOT NULL DEFAULT 0,
  request_count INTEGER NOT NULL DEFAULT 1,
  estimated_cost_usd NUMERIC(10,6) NOT NULL DEFAULT 0,
  usage_date DATE NOT NULL DEFAULT CURRENT_DATE,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_provider_usage_date_provider
  ON public.provider_usage_logs(usage_date, provider);

-- 6. Verification Audit Logs
CREATE TABLE IF NOT EXISTS public.verification_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  opportunity_id UUID NOT NULL REFERENCES public.opportunities(id) ON DELETE CASCADE,
  previous_status TEXT,
  new_status TEXT NOT NULL,
  evidence_urls TEXT[] NOT NULL DEFAULT '{}',
  checked_url TEXT,
  http_status INTEGER,
  notes TEXT,
  checked_by TEXT NOT NULL DEFAULT 'system_a',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_verification_logs_opp
  ON public.verification_logs(opportunity_id, created_at DESC);

-- 7. System B: Precomputed Personalized User-Opportunity Matches
CREATE TABLE IF NOT EXISTS public.user_opportunity_matches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  opportunity_id UUID NOT NULL REFERENCES public.opportunities(id) ON DELETE CASCADE,
  eligibility_status TEXT NOT NULL CHECK (eligibility_status IN (
    'ELIGIBLE',
    'POTENTIALLY_ELIGIBLE',
    'NEEDS_MORE_INFORMATION',
    'NOT_ELIGIBLE'
  )),
  match_score INTEGER NOT NULL DEFAULT 0 CHECK (match_score >= 0 AND match_score <= 100),
  deterministic_result JSONB NOT NULL DEFAULT '{}'::jsonb,
  ai_explanation JSONB,
  ai_explanation_model TEXT,
  ai_explained_at TIMESTAMPTZ,
  requires_ai_explanation BOOLEAN NOT NULL DEFAULT FALSE,
  calculated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(user_id, opportunity_id)
);

CREATE INDEX IF NOT EXISTS idx_user_matches_user_status
  ON public.user_opportunity_matches(user_id, eligibility_status, match_score DESC);

-- 8. System B: Incremental Matching Job Telemetry
CREATE TABLE IF NOT EXISTS public.matching_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trigger_type TEXT NOT NULL, -- opportunity_upsert, profile_update, scheduled_reconcile, manual_admin
  opportunity_id UUID REFERENCES public.opportunities(id) ON DELETE SET NULL,
  user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'running' CHECK (status IN ('queued', 'running', 'completed', 'failed')),
  users_processed INTEGER NOT NULL DEFAULT 0,
  matches_updated INTEGER NOT NULL DEFAULT 0,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_matching_jobs_created ON public.matching_jobs(created_at DESC);

-- 9. Strict Row-Level Security on All New Tables
ALTER TABLE public.background_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.search_cache ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.provider_usage_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.verification_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_opportunity_matches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.matching_jobs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "background_jobs_admin_all" ON public.background_jobs
  FOR ALL USING (public.is_admin(auth.uid()))
  WITH CHECK (public.has_admin_role(auth.uid(), ARRAY['super_admin', 'moderator']));

CREATE POLICY "search_cache_admin_read" ON public.search_cache
  FOR SELECT USING (public.is_admin(auth.uid()));

CREATE POLICY "provider_usage_logs_admin_read" ON public.provider_usage_logs
  FOR SELECT USING (public.is_admin(auth.uid()));

CREATE POLICY "verification_logs_public_read" ON public.verification_logs
  FOR SELECT USING (TRUE);

CREATE POLICY "user_matches_own_read" ON public.user_opportunity_matches
  FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "user_matches_own_write" ON public.user_opportunity_matches
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE POLICY "matching_jobs_admin_read" ON public.matching_jobs
  FOR SELECT USING (public.is_admin(auth.uid()));

-- 10. Default AI Quota & Budget Configuration
INSERT INTO public.system_configs (key, value, is_public, description) VALUES
  ('ai_budget_config', '{
    "dailyGeminiTokenLimit": 500000,
    "monthlyGeminiTokenLimit": 10000000,
    "dailyGeminiSearchLimit": 150,
    "dailyTavilySearchLimit": 200,
    "enableGeminiGrounding": true,
    "enableGeminiExtraction": true,
    "enableGeminiExplanations": true,
    "searchCacheTtlHours": 6
  }'::jsonb, FALSE, 'Quota and token budget limits for Gemini AI and Tavily search providers')
ON CONFLICT (key) DO NOTHING;
