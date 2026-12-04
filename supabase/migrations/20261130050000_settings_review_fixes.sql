-- Review fixes for feature/settings (2026-11-30).
-- 1. A removed account loses its roles and permissions at once, even while its
--    old access token is still valid (up to ~1 h). Only the CALLER's own
--    removal counts: checks about other people (e.g. "is this profile a
--    client?") keep their meaning, and service-role calls (auth.uid() NULL)
--    are unchanged.
-- 2. Alert recipient lists skip removed accounts.

CREATE OR REPLACE FUNCTION public.is_removed(_user_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (SELECT 1 FROM public.profiles WHERE id = _user_id AND deactivated_at IS NOT NULL)
$$;
REVOKE ALL ON FUNCTION public.is_removed(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_removed(UUID) TO service_role;

CREATE OR REPLACE FUNCTION public.has_role(_user_id UUID, _role app_role)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)
     AND NOT (_user_id = auth.uid() AND public.is_removed(_user_id))
$$;

CREATE OR REPLACE FUNCTION public.has_any_permission(_user_id UUID, _permissions TEXT[])
RETURNS BOOLEAN LANGUAGE SQL STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH g AS (
    SELECT split_part(permission, '.', 1) AS s, split_part(permission, '.', 2) AS a
    FROM public.user_permissions WHERE user_id = _user_id
  ), g2 AS (
    SELECT s, a FROM g
    UNION SELECT regexp_replace(s, '^(finance|inbox)_.*$', '\1'), a FROM g
  )
  SELECT NOT (_user_id = auth.uid() AND public.is_removed(_user_id))
     AND (public.has_role(_user_id, 'admin')
          OR EXISTS (SELECT 1 FROM g2 WHERE s || '.' || a = ANY(_permissions) OR s || '.view' = ANY(_permissions)))
$$;

CREATE OR REPLACE FUNCTION public.users_with_roles(_roles public.app_role[])
RETURNS UUID[] LANGUAGE SQL STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(array_agg(DISTINCT user_id), '{}') FROM public.user_roles
  WHERE role = ANY(_roles) AND NOT public.is_removed(user_id)
$$;
REVOKE EXECUTE ON FUNCTION public.users_with_roles(public.app_role[]) FROM PUBLIC, anon, authenticated;
