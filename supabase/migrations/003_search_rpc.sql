-- ============================================================================
-- AvsarFinder: Full-Text Search RPC & Analytics Helpers
-- ============================================================================

CREATE OR REPLACE FUNCTION public.search_opportunities(
  p_query TEXT DEFAULT NULL,
  p_state_code TEXT DEFAULT NULL,
  p_opportunity_types TEXT[] DEFAULT NULL,
  p_category_slug TEXT DEFAULT NULL,
  p_include_expired BOOLEAN DEFAULT FALSE,
  p_limit INTEGER DEFAULT 30,
  p_offset INTEGER DEFAULT 0
)
RETURNS TABLE (
  id UUID,
  slug TEXT,
  title TEXT,
  summary TEXT,
  opportunity_type TEXT,
  sub_category TEXT,
  source_url TEXT,
  canonical_url TEXT,
  official_notification_url TEXT,
  pdf_url TEXT,
  authority_name TEXT,
  department_name TEXT,
  state_code TEXT,
  is_national BOOLEAN,
  status TEXT,
  verification_status TEXT,
  language TEXT,
  published_at TIMESTAMPTZ,
  application_deadline TIMESTAMPTZ,
  last_checked_at TIMESTAMPTZ,
  last_updated_at TIMESTAMPTZ,
  rank_score REAL
)
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
AS $$
DECLARE
  v_tsquery TSQUERY;
BEGIN
  IF p_query IS NOT NULL AND length(trim(p_query)) > 0 THEN
    v_tsquery := websearch_to_tsquery('english', trim(p_query));
  END IF;

  RETURN QUERY
  SELECT
    o.id,
    o.slug,
    o.title,
    o.summary,
    o.opportunity_type,
    o.sub_category,
    o.source_url,
    o.canonical_url,
    o.official_notification_url,
    o.pdf_url,
    o.authority_name,
    o.department_name,
    o.state_code,
    o.is_national,
    o.status,
    o.verification_status,
    o.language,
    o.published_at,
    o.application_deadline,
    o.last_checked_at,
    o.last_updated_at,
    CASE
      WHEN v_tsquery IS NOT NULL THEN
        (ts_rank_cd(o.search_vector, v_tsquery) + GREATEST(similarity(o.title, p_query), 0) * 0.5)::REAL
      ELSE
        1.0::REAL
    END AS rank_score
  FROM public.opportunities o
  LEFT JOIN public.opportunity_categories c ON c.id = o.category_id
  WHERE o.verification_status IN ('verified', 'pending')
    AND (p_include_expired = TRUE OR o.status <> 'expired')
    AND (
      p_state_code IS NULL
      OR p_state_code = 'IN'
      OR o.is_national = TRUE
      OR o.state_code = p_state_code
    )
    AND (
      p_opportunity_types IS NULL
      OR array_length(p_opportunity_types, 1) IS NULL
      OR o.opportunity_type = ANY(p_opportunity_types)
    )
    AND (
      p_category_slug IS NULL
      OR c.slug = p_category_slug
      OR c.group_name = p_category_slug
    )
    AND (
      v_tsquery IS NULL
      OR o.search_vector @@ v_tsquery
      OR o.title ILIKE '%' || trim(p_query) || '%'
      OR o.authority_name ILIKE '%' || trim(p_query) || '%'
    )
  ORDER BY
    rank_score DESC,
    CASE WHEN o.verification_status = 'verified' THEN 0 ELSE 1 END,
    o.last_updated_at DESC
  LIMIT LEAST(GREATEST(p_limit, 1), 100)
  OFFSET GREATEST(p_offset, 0);
END;
$$;
