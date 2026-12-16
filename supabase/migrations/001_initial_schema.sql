-- ============================================================================
-- AvsarFinder: Initial PostgreSQL Schema
-- "Every Opportunity. One Destination."
-- Scalable, unlimited source registry & nationwide opportunity discovery engine
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- ----------------------------------------------------------------------------
-- 1. Profiles & User Qualifications
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT,
  email TEXT,
  phone TEXT,
  preferred_language TEXT NOT NULL DEFAULT 'en',
  alert_email_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  alert_in_app_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.user_qualifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  date_of_birth DATE,
  state_code TEXT,
  district TEXT,
  education_level TEXT, -- e.g. below_10th, 10th, 12th, iti, diploma, graduate, postgraduate, doctorate, postdoctoral
  stream TEXT,          -- e.g. Science, Commerce, Arts, Engineering, Medical, Law, Agriculture, Any
  degree TEXT,          -- e.g. B.Tech, B.Sc, B.A, B.Com, MBBS, LLB, MBA, M.Tech
  passing_year INTEGER,
  percentage NUMERIC(5,2) CHECK (percentage IS NULL OR (percentage >= 0 AND percentage <= 100)),
  category TEXT,        -- General, OBC, SC, ST, EWS, PwBD, Ex-Serviceman
  gender TEXT,          -- Male, Female, Non-Binary, Prefer Not to Say
  family_income_annual NUMERIC(14,2) CHECK (family_income_annual IS NULL OR family_income_annual >= 0),
  employment_status TEXT, -- Student, Unemployed, Employed, Self-Employed
  work_experience_years NUMERIC(4,1) DEFAULT 0 CHECK (work_experience_years IS NULL OR work_experience_years >= 0),
  is_domicile_verified BOOLEAN DEFAULT FALSE,
  additional_qualifications JSONB NOT NULL DEFAULT '[]'::jsonb,
  profile_completion INTEGER NOT NULL DEFAULT 0 CHECK (profile_completion >= 0 AND profile_completion <= 100),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_qualifications_state ON public.user_qualifications(state_code);
CREATE INDEX IF NOT EXISTS idx_user_qualifications_edu ON public.user_qualifications(education_level);

-- ----------------------------------------------------------------------------
-- 2. Extensible Categories (Unlimited, Hierarchical)
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.source_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT,
  parent_id UUID REFERENCES public.source_categories(id) ON DELETE SET NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.opportunity_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT,
  group_name TEXT NOT NULL, -- employment, education, skill_development, schemes, research, custom
  parent_id UUID REFERENCES public.opportunity_categories(id) ON DELETE SET NULL,
  icon_name TEXT,
  display_order INTEGER NOT NULL DEFAULT 100,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_opportunity_categories_group ON public.opportunity_categories(group_name);

-- ----------------------------------------------------------------------------
-- 3. Unlimited Dynamic Source Registry & Graph
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.opportunity_sources (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  base_url TEXT NOT NULL UNIQUE,
  normalized_domain TEXT NOT NULL,
  feed_url TEXT,
  sitemap_url TEXT,
  api_endpoint TEXT,
  authority_type TEXT NOT NULL DEFAULT 'government_portal', -- central_ministry, state_dept, recruitment_board, psu, university, research_institute, api_aggregator, ut_dept
  state_code TEXT, -- NULL or 'IN' for central/national, or 'IN-UP', 'IN-BR', etc.
  source_category_id UUID REFERENCES public.source_categories(id) ON DELETE SET NULL,
  adapter_type TEXT NOT NULL DEFAULT 'html', -- rss, atom, sitemap, html, pdf_index, api_setu, ogd_india, json_api, search_discovery
  discovery_method TEXT NOT NULL DEFAULT 'manual', -- search_api, outbound_link, directory, sitemap, rss, api_catalog, manual
  verification_status TEXT NOT NULL DEFAULT 'pending' CHECK (verification_status IN ('pending', 'verified', 'flagged', 'disabled')),
  is_official_gov_domain BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  crawl_frequency_minutes INTEGER NOT NULL DEFAULT 360 CHECK (crawl_frequency_minutes >= 15),
  priority_score INTEGER NOT NULL DEFAULT 50 CHECK (priority_score >= 1 AND priority_score <= 100),
  reliability_score NUMERIC(5,2) NOT NULL DEFAULT 100.00,
  robots_txt_policy JSONB NOT NULL DEFAULT '{"checked": false, "allowed": true}'::jsonb,
  failure_count INTEGER NOT NULL DEFAULT 0,
  consecutive_failures INTEGER NOT NULL DEFAULT 0,
  last_crawled_at TIMESTAMPTZ,
  last_success_at TIMESTAMPTZ,
  next_crawl_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_error TEXT,
  etag TEXT,
  last_modified_header TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sources_next_crawl ON public.opportunity_sources(is_active, next_crawl_at);
CREATE INDEX IF NOT EXISTS idx_sources_domain ON public.opportunity_sources(normalized_domain);
CREATE INDEX IF NOT EXISTS idx_sources_state ON public.opportunity_sources(state_code);
CREATE INDEX IF NOT EXISTS idx_sources_verification ON public.opportunity_sources(verification_status);

CREATE TABLE IF NOT EXISTS public.discovered_sources (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  candidate_url TEXT NOT NULL UNIQUE,
  normalized_domain TEXT NOT NULL,
  title TEXT,
  snippet TEXT,
  discovered_via TEXT NOT NULL, -- search_api, outbound_link, sitemap, directory, rss, api_catalog
  discovered_from_source_id UUID REFERENCES public.opportunity_sources(id) ON DELETE SET NULL,
  discovery_query TEXT,
  inferred_state_code TEXT,
  inferred_adapter_type TEXT DEFAULT 'html',
  is_official_gov_domain BOOLEAN NOT NULL DEFAULT FALSE,
  confidence_score NUMERIC(5,2) NOT NULL DEFAULT 0.00,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'promoted', 'rejected')),
  promoted_source_id UUID REFERENCES public.opportunity_sources(id) ON DELETE SET NULL,
  reviewed_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_discovered_sources_status ON public.discovered_sources(status, is_official_gov_domain);
CREATE INDEX IF NOT EXISTS idx_discovered_sources_domain ON public.discovered_sources(normalized_domain);

CREATE TABLE IF NOT EXISTS public.source_relationships (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  parent_source_id UUID NOT NULL REFERENCES public.opportunity_sources(id) ON DELETE CASCADE,
  child_source_id UUID NOT NULL REFERENCES public.opportunity_sources(id) ON DELETE CASCADE,
  relationship_type TEXT NOT NULL DEFAULT 'links_to', -- ministry_to_board, portal_to_department, portal_to_rss, directory_to_portal, links_to
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(parent_source_id, child_source_id, relationship_type)
);

-- ----------------------------------------------------------------------------
-- 4. Opportunities & Specialized Extensions
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.opportunities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  summary TEXT,
  description TEXT,
  opportunity_type TEXT NOT NULL, -- job, scheme, scholarship, fellowship, apprenticeship, admission, grant, training, other
  category_id UUID REFERENCES public.opportunity_categories(id) ON DELETE SET NULL,
  sub_category TEXT,
  source_id UUID REFERENCES public.opportunity_sources(id) ON DELETE SET NULL,
  source_url TEXT NOT NULL,
  canonical_url TEXT NOT NULL,
  official_notification_url TEXT,
  pdf_url TEXT,
  authority_name TEXT NOT NULL,
  department_name TEXT,
  state_code TEXT, -- NULL or 'IN' if national; 'IN-UP', 'IN-BR', etc.
  is_national BOOLEAN NOT NULL DEFAULT TRUE,
  status TEXT NOT NULL DEFAULT 'newly_discovered' CHECK (status IN ('newly_discovered', 'recently_updated', 'verified', 'pending_verification', 'expired')),
  verification_status TEXT NOT NULL DEFAULT 'pending' CHECK (verification_status IN ('verified', 'pending', 'rejected')),
  language TEXT NOT NULL DEFAULT 'en',
  published_at TIMESTAMPTZ,
  application_start_at TIMESTAMPTZ,
  application_deadline TIMESTAMPTZ,
  last_checked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  content_hash TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  raw_metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  search_vector TSVECTOR,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_opportunities_canonical_url ON public.opportunities(canonical_url);
CREATE INDEX IF NOT EXISTS idx_opportunities_search_vector ON public.opportunities USING GIN(search_vector);
CREATE INDEX IF NOT EXISTS idx_opportunities_title_trgm ON public.opportunities USING GIN(title gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_opportunities_type_status ON public.opportunities(opportunity_type, status);
CREATE INDEX IF NOT EXISTS idx_opportunities_state ON public.opportunities(state_code, is_national);
CREATE INDEX IF NOT EXISTS idx_opportunities_deadline ON public.opportunities(application_deadline);
CREATE INDEX IF NOT EXISTS idx_opportunities_category ON public.opportunities(category_id);

CREATE TABLE IF NOT EXISTS public.eligibility_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  opportunity_id UUID NOT NULL UNIQUE REFERENCES public.opportunities(id) ON DELETE CASCADE,
  min_age INTEGER CHECK (min_age IS NULL OR min_age >= 0),
  max_age INTEGER CHECK (max_age IS NULL OR max_age >= 0),
  age_cutoff_date DATE,
  age_relaxation_rules JSONB NOT NULL DEFAULT '{}'::jsonb, -- e.g. {"OBC": 3, "SC": 5, "ST": 5, "PwBD": 10}
  min_education_level TEXT, -- below_10th, 10th, 12th, iti, diploma, graduate, postgraduate, doctorate, postdoctoral
  accepted_education_levels TEXT[] NOT NULL DEFAULT '{}',
  accepted_degrees TEXT[] NOT NULL DEFAULT '{}',
  accepted_streams TEXT[] NOT NULL DEFAULT '{}',
  min_percentage NUMERIC(5,2),
  allowed_categories TEXT[] NOT NULL DEFAULT '{}', -- empty means all categories allowed
  allowed_genders TEXT[] NOT NULL DEFAULT '{}',    -- empty means all genders allowed
  domicile_required BOOLEAN NOT NULL DEFAULT FALSE,
  eligible_states TEXT[] NOT NULL DEFAULT '{}',    -- empty means All India
  max_family_income NUMERIC(14,2),
  min_experience_years NUMERIC(4,1) DEFAULT 0,
  required_additional_qualifications TEXT[] NOT NULL DEFAULT '{}',
  other_conditions TEXT[] NOT NULL DEFAULT '{}',
  rule_source_excerpt TEXT,
  confidence_score NUMERIC(5,2) NOT NULL DEFAULT 0.00,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  opportunity_id UUID NOT NULL UNIQUE REFERENCES public.opportunities(id) ON DELETE CASCADE,
  vacancies_count INTEGER,
  pay_scale TEXT,
  grade_pay TEXT,
  recruitment_board TEXT,
  advt_number TEXT,
  selection_process TEXT,
  application_fee JSONB NOT NULL DEFAULT '{}'::jsonb,
  job_location TEXT,
  employment_nature TEXT DEFAULT 'permanent' -- permanent, contractual, temporary, deputation
);

CREATE TABLE IF NOT EXISTS public.schemes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  opportunity_id UUID NOT NULL UNIQUE REFERENCES public.opportunities(id) ON DELETE CASCADE,
  ministry TEXT,
  benefit_type TEXT,
  benefit_amount TEXT,
  beneficiary_group TEXT,
  application_mode TEXT,
  documents_required TEXT[] NOT NULL DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS public.scholarships (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  opportunity_id UUID NOT NULL UNIQUE REFERENCES public.opportunities(id) ON DELETE CASCADE,
  provider_body TEXT,
  scholarship_amount TEXT,
  academic_level TEXT,
  income_ceiling NUMERIC(14,2),
  renewal_policy TEXT
);

CREATE TABLE IF NOT EXISTS public.fellowships (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  opportunity_id UUID NOT NULL UNIQUE REFERENCES public.opportunities(id) ON DELETE CASCADE,
  host_institution TEXT,
  stipend_amount TEXT,
  duration_months INTEGER,
  research_domain TEXT,
  gate_net_required BOOLEAN DEFAULT FALSE
);

CREATE TABLE IF NOT EXISTS public.apprenticeships (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  opportunity_id UUID NOT NULL UNIQUE REFERENCES public.opportunities(id) ON DELETE CASCADE,
  organization_name TEXT,
  trade_or_sector TEXT,
  stipend_range TEXT,
  duration_months INTEGER,
  seats_count INTEGER,
  portal_name TEXT -- NATS / NAPS / Direct
);

-- ----------------------------------------------------------------------------
-- 5. Versioning, Ingestion Runs, Logs & Change Detection
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.opportunity_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  opportunity_id UUID NOT NULL REFERENCES public.opportunities(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL,
  content_hash TEXT NOT NULL,
  changed_fields TEXT[] NOT NULL DEFAULT '{}',
  snapshot JSONB NOT NULL,
  detected_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_opportunity_versions_opp ON public.opportunity_versions(opportunity_id, version_number DESC);

CREATE TABLE IF NOT EXISTS public.ingestion_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  run_type TEXT NOT NULL, -- scheduled_crawl, source_discovery, manual_admin, expiry_sweep, search_sync
  trigger_source TEXT NOT NULL DEFAULT 'system',
  status TEXT NOT NULL DEFAULT 'running' CHECK (status IN ('running', 'completed', 'partial', 'failed')),
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  sources_processed INTEGER NOT NULL DEFAULT 0,
  sources_discovered INTEGER NOT NULL DEFAULT 0,
  opportunities_found INTEGER NOT NULL DEFAULT 0,
  opportunities_created INTEGER NOT NULL DEFAULT 0,
  opportunities_updated INTEGER NOT NULL DEFAULT 0,
  opportunities_expired INTEGER NOT NULL DEFAULT 0,
  errors_count INTEGER NOT NULL DEFAULT 0,
  stats JSONB NOT NULL DEFAULT '{}'::jsonb
);

CREATE TABLE IF NOT EXISTS public.ingestion_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id UUID REFERENCES public.ingestion_runs(id) ON DELETE CASCADE,
  source_id UUID REFERENCES public.opportunity_sources(id) ON DELETE SET NULL,
  level TEXT NOT NULL DEFAULT 'info' CHECK (level IN ('debug', 'info', 'warn', 'error')),
  stage TEXT NOT NULL, -- discovery, robots_check, fetch, parse, pdf_extract, deduplicate, normalize, persist, expiry
  message TEXT NOT NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ingestion_logs_run ON public.ingestion_logs(run_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ingestion_logs_level ON public.ingestion_logs(level, created_at DESC);

-- ----------------------------------------------------------------------------
-- 6. User Engagement, Search History, Notifications & Admin RBAC
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.search_queries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  raw_query TEXT NOT NULL,
  parsed_filters JSONB NOT NULL DEFAULT '{}'::jsonb,
  generated_web_queries TEXT[] NOT NULL DEFAULT '{}',
  result_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_search_queries_user ON public.search_queries(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.saved_opportunities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  opportunity_id UUID NOT NULL REFERENCES public.opportunities(id) ON DELETE CASCADE,
  notes TEXT,
  application_status TEXT NOT NULL DEFAULT 'saved' CHECK (application_status IN ('saved', 'applying', 'applied', 'archived')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(user_id, opportunity_id)
);

CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  opportunity_id UUID REFERENCES public.opportunities(id) ON DELETE SET NULL,
  type TEXT NOT NULL DEFAULT 'new_match', -- new_match, deadline_alert, opportunity_updated, system
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notifications_user_unread ON public.notifications(user_id, is_read, created_at DESC);

CREATE TABLE IF NOT EXISTS public.admin_users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'moderator' CHECK (role IN ('super_admin', 'moderator', 'analyst')),
  permissions JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.system_configs (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_public BOOLEAN NOT NULL DEFAULT FALSE,
  description TEXT,
  updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
