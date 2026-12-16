-- ============================================================================
-- AvsarFinder: RLS Policies, Full-Text Search Triggers & Core Taxonomy
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Trigger Functions
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.opportunities_search_vector_trigger()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.search_vector :=
    setweight(to_tsvector('english', COALESCE(NEW.title, '')), 'A') ||
    setweight(to_tsvector('english', COALESCE(NEW.authority_name, '') || ' ' || COALESCE(NEW.department_name, '') || ' ' || COALESCE(NEW.sub_category, '')), 'B') ||
    setweight(to_tsvector('english', COALESCE(NEW.summary, '') || ' ' || COALESCE(NEW.description, '') || ' ' || COALESCE(NEW.state_code, '')), 'C');
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_opportunities_search_vector ON public.opportunities;
CREATE TRIGGER trg_opportunities_search_vector
  BEFORE INSERT OR UPDATE ON public.opportunities
  FOR EACH ROW EXECUTE FUNCTION public.opportunities_search_vector_trigger();

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_user_qualifications_updated_at ON public.user_qualifications;
CREATE TRIGGER trg_user_qualifications_updated_at
  BEFORE UPDATE ON public.user_qualifications
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_opportunity_sources_updated_at ON public.opportunity_sources;
CREATE TRIGGER trg_opportunity_sources_updated_at
  BEFORE UPDATE ON public.opportunity_sources
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_eligibility_rules_updated_at ON public.eligibility_rules;
CREATE TRIGGER trg_eligibility_rules_updated_at
  BEFORE UPDATE ON public.eligibility_rules
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Auto-create profile when a user signs up
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'full_name', '')
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ----------------------------------------------------------------------------
-- 2. Admin RBAC Helpers
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.is_admin(uid UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.admin_users WHERE user_id = uid
  );
$$;

CREATE OR REPLACE FUNCTION public.has_admin_role(uid UUID, required_roles TEXT[])
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.admin_users
    WHERE user_id = uid AND role = ANY(required_roles)
  );
$$;

-- ----------------------------------------------------------------------------
-- 3. Enable Row Level Security on ALL Tables
-- ----------------------------------------------------------------------------

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_qualifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.source_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.opportunity_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.opportunity_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.discovered_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.source_relationships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.opportunities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.eligibility_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.schemes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scholarships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fellowships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.apprenticeships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.opportunity_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ingestion_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ingestion_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.search_queries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.saved_opportunities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.system_configs ENABLE ROW LEVEL SECURITY;

-- ----------------------------------------------------------------------------
-- 4. RLS Policies: User-Owned Data (Strict Ownership)
-- ----------------------------------------------------------------------------

CREATE POLICY "profiles_select_own" ON public.profiles
  FOR SELECT USING (auth.uid() = id OR public.is_admin(auth.uid()));

CREATE POLICY "profiles_insert_own" ON public.profiles
  FOR INSERT WITH CHECK (auth.uid() = id);

CREATE POLICY "profiles_update_own" ON public.profiles
  FOR UPDATE USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

CREATE POLICY "user_qualifications_select_own" ON public.user_qualifications
  FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "user_qualifications_insert_own" ON public.user_qualifications
  FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "user_qualifications_update_own" ON public.user_qualifications
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE POLICY "user_qualifications_delete_own" ON public.user_qualifications
  FOR DELETE USING (auth.uid() = user_id);

CREATE POLICY "saved_opportunities_all_own" ON public.saved_opportunities
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE POLICY "notifications_select_own" ON public.notifications
  FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "notifications_update_own" ON public.notifications
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE POLICY "notifications_delete_own" ON public.notifications
  FOR DELETE USING (auth.uid() = user_id);

CREATE POLICY "search_queries_select_own" ON public.search_queries
  FOR SELECT USING (auth.uid() = user_id OR public.is_admin(auth.uid()));

CREATE POLICY "search_queries_insert_own" ON public.search_queries
  FOR INSERT WITH CHECK (auth.uid() = user_id OR user_id IS NULL);

-- ----------------------------------------------------------------------------
-- 5. RLS Policies: Public Read Catalog + Admin Write
-- ----------------------------------------------------------------------------

CREATE POLICY "opportunity_categories_public_read" ON public.opportunity_categories
  FOR SELECT USING (is_active = TRUE OR public.is_admin(auth.uid()));

CREATE POLICY "opportunity_categories_admin_write" ON public.opportunity_categories
  FOR ALL USING (public.has_admin_role(auth.uid(), ARRAY['super_admin', 'moderator']))
  WITH CHECK (public.has_admin_role(auth.uid(), ARRAY['super_admin', 'moderator']));

CREATE POLICY "source_categories_public_read" ON public.source_categories
  FOR SELECT USING (is_active = TRUE OR public.is_admin(auth.uid()));

CREATE POLICY "source_categories_admin_write" ON public.source_categories
  FOR ALL USING (public.has_admin_role(auth.uid(), ARRAY['super_admin', 'moderator']))
  WITH CHECK (public.has_admin_role(auth.uid(), ARRAY['super_admin', 'moderator']));

CREATE POLICY "opportunity_sources_public_read" ON public.opportunity_sources
  FOR SELECT USING (
    (is_active = TRUE AND verification_status = 'verified')
    OR public.is_admin(auth.uid())
  );

CREATE POLICY "opportunity_sources_admin_write" ON public.opportunity_sources
  FOR ALL USING (public.has_admin_role(auth.uid(), ARRAY['super_admin', 'moderator']))
  WITH CHECK (public.has_admin_role(auth.uid(), ARRAY['super_admin', 'moderator']));

CREATE POLICY "opportunities_public_read" ON public.opportunities
  FOR SELECT USING (
    verification_status IN ('verified', 'pending')
    OR public.is_admin(auth.uid())
  );

CREATE POLICY "opportunities_admin_write" ON public.opportunities
  FOR ALL USING (public.has_admin_role(auth.uid(), ARRAY['super_admin', 'moderator']))
  WITH CHECK (public.has_admin_role(auth.uid(), ARRAY['super_admin', 'moderator']));

CREATE POLICY "eligibility_rules_public_read" ON public.eligibility_rules
  FOR SELECT USING (TRUE);

CREATE POLICY "eligibility_rules_admin_write" ON public.eligibility_rules
  FOR ALL USING (public.has_admin_role(auth.uid(), ARRAY['super_admin', 'moderator']))
  WITH CHECK (public.has_admin_role(auth.uid(), ARRAY['super_admin', 'moderator']));

CREATE POLICY "jobs_public_read" ON public.jobs FOR SELECT USING (TRUE);
CREATE POLICY "jobs_admin_write" ON public.jobs
  FOR ALL USING (public.has_admin_role(auth.uid(), ARRAY['super_admin', 'moderator']))
  WITH CHECK (public.has_admin_role(auth.uid(), ARRAY['super_admin', 'moderator']));

CREATE POLICY "schemes_public_read" ON public.schemes FOR SELECT USING (TRUE);
CREATE POLICY "schemes_admin_write" ON public.schemes
  FOR ALL USING (public.has_admin_role(auth.uid(), ARRAY['super_admin', 'moderator']))
  WITH CHECK (public.has_admin_role(auth.uid(), ARRAY['super_admin', 'moderator']));

CREATE POLICY "scholarships_public_read" ON public.scholarships FOR SELECT USING (TRUE);
CREATE POLICY "scholarships_admin_write" ON public.scholarships
  FOR ALL USING (public.has_admin_role(auth.uid(), ARRAY['super_admin', 'moderator']))
  WITH CHECK (public.has_admin_role(auth.uid(), ARRAY['super_admin', 'moderator']));

CREATE POLICY "fellowships_public_read" ON public.fellowships FOR SELECT USING (TRUE);
CREATE POLICY "fellowships_admin_write" ON public.fellowships
  FOR ALL USING (public.has_admin_role(auth.uid(), ARRAY['super_admin', 'moderator']))
  WITH CHECK (public.has_admin_role(auth.uid(), ARRAY['super_admin', 'moderator']));

CREATE POLICY "apprenticeships_public_read" ON public.apprenticeships FOR SELECT USING (TRUE);
CREATE POLICY "apprenticeships_admin_write" ON public.apprenticeships
  FOR ALL USING (public.has_admin_role(auth.uid(), ARRAY['super_admin', 'moderator']))
  WITH CHECK (public.has_admin_role(auth.uid(), ARRAY['super_admin', 'moderator']));

CREATE POLICY "opportunity_versions_public_read" ON public.opportunity_versions FOR SELECT USING (TRUE);

-- ----------------------------------------------------------------------------
-- 6. RLS Policies: Admin & Pipeline Tables
-- ----------------------------------------------------------------------------

CREATE POLICY "discovered_sources_admin_all" ON public.discovered_sources
  FOR ALL USING (public.is_admin(auth.uid()))
  WITH CHECK (public.has_admin_role(auth.uid(), ARRAY['super_admin', 'moderator']));

CREATE POLICY "source_relationships_public_read" ON public.source_relationships
  FOR SELECT USING (TRUE);

CREATE POLICY "source_relationships_admin_write" ON public.source_relationships
  FOR ALL USING (public.has_admin_role(auth.uid(), ARRAY['super_admin', 'moderator']))
  WITH CHECK (public.has_admin_role(auth.uid(), ARRAY['super_admin', 'moderator']));

CREATE POLICY "ingestion_runs_admin_read" ON public.ingestion_runs
  FOR SELECT USING (public.is_admin(auth.uid()));

CREATE POLICY "ingestion_logs_admin_read" ON public.ingestion_logs
  FOR SELECT USING (public.is_admin(auth.uid()));

CREATE POLICY "admin_users_read" ON public.admin_users
  FOR SELECT USING (auth.uid() = user_id OR public.has_admin_role(auth.uid(), ARRAY['super_admin']));

CREATE POLICY "admin_users_super_write" ON public.admin_users
  FOR ALL USING (public.has_admin_role(auth.uid(), ARRAY['super_admin']))
  WITH CHECK (public.has_admin_role(auth.uid(), ARRAY['super_admin']));

CREATE POLICY "system_configs_read" ON public.system_configs
  FOR SELECT USING (is_public = TRUE OR public.is_admin(auth.uid()));

CREATE POLICY "system_configs_admin_write" ON public.system_configs
  FOR ALL USING (public.has_admin_role(auth.uid(), ARRAY['super_admin']))
  WITH CHECK (public.has_admin_role(auth.uid(), ARRAY['super_admin']));

-- ----------------------------------------------------------------------------
-- 7. Extensible Initial Taxonomy (Categories & Configs ONLY - Zero Fake Opportunities)
-- ----------------------------------------------------------------------------

INSERT INTO public.source_categories (slug, name, description) VALUES
  ('central-ministries', 'Central Ministries & Departments', 'Government of India ministries, departments, and attached offices'),
  ('recruitment-commissions', 'Recruitment Commissions & Boards', 'UPSC, SSC, State PSCs, RRB, IBPS, and statutory recruitment boards'),
  ('state-ut-portals', 'State & Union Territory Portals', 'Official state government and UT portals across all 28 States & 8 UTs'),
  ('public-universities', 'Universities & Research Institutes', 'Central/State universities, IITs, NITs, CSIR, ICMR, DST, ICAR'),
  ('psus-enterprises', 'Public Sector Undertakings', 'Maharatna, Navratna, Miniratna, and State PSUs'),
  ('open-data-apis', 'Official Open Data & API Gateways', 'Open Government Data (data.gov.in), API Setu, and official RSS/Sitemap feeds')
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.opportunity_categories (slug, name, group_name, icon_name, display_order) VALUES
  ('central-govt-jobs', 'Central Government Jobs', 'employment', 'Building2', 10),
  ('state-govt-jobs', 'State & UT Government Jobs', 'employment', 'Landmark', 20),
  ('psu-jobs', 'Public Sector Undertakings (PSUs)', 'employment', 'Factory', 30),
  ('banking-railway-defence', 'Banking, Railways & Defence Civilian', 'employment', 'Train', 40),
  ('teaching-healthcare-police', 'Teaching, Healthcare & Police', 'employment', 'Stethoscope', 50),
  ('school-ug-pg-scholarships', 'School, UG & PG Scholarships', 'education', 'GraduationCap', 60),
  ('govt-admissions-exams', 'Government Admissions & Entrance Exams', 'education', 'BookOpen', 70),
  ('fee-reimbursement-aid', 'Education Assistance & Fee Reimbursement', 'education', 'Award', 80),
  ('apprenticeships', 'Government Apprenticeships (NATS/NAPS)', 'skill_development', 'Wrench', 90),
  ('govt-internships', 'Government Internships', 'skill_development', 'Briefcase', 100),
  ('skill-training-certs', 'Skill Development & Certification', 'skill_development', 'BadgeCheck', 110),
  ('central-schemes', 'Central Government Welfare Schemes', 'schemes', 'ShieldCheck', 120),
  ('state-schemes', 'State Government Welfare Schemes', 'schemes', 'MapPin', 130),
  ('student-women-farmer-schemes', 'Student, Women, Farmer & Social Welfare', 'schemes', 'Users', 140),
  ('research-fellowships', 'JRF, SRF, PhD & Postdoctoral Fellowships', 'research', 'Microscope', 150),
  ('research-grants-projects', 'Research Grants & Project Associate Roles', 'research', 'FlaskConical', 160)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.system_configs (key, value, is_public, description) VALUES
  ('adsense_config', '{
    "enabled": false,
    "publisherId": "",
    "placements": {
      "homepage_banner": { "enabled": false, "slotId": "" },
      "search_results_sidebar": { "enabled": false, "slotId": "" },
      "opportunity_detail_footer": { "enabled": false, "slotId": "" },
      "info_page_inline": { "enabled": false, "slotId": "" }
    }
  }'::jsonb, TRUE, 'Configurable Google AdSense placements (never shown on qualification forms or eligibility breakdown blocks)'),
  ('discovery_settings', '{
    "autoPromoteOfficialGovDomains": true,
    "defaultCrawlFrequencyMinutes": 360,
    "maxSourcesPerRun": 25,
    "maxSearchQueriesPerDiscoverySweep": 20,
    "respectRobotsTxt": true,
    "userAgent": "AvsarFinderBot/1.0 (+https://avsarfinder.in/sources)"
  }'::jsonb, FALSE, 'Autonomous discovery and crawler scheduling parameters')
ON CONFLICT (key) DO NOTHING;
