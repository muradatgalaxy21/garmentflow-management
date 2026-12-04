-- Review fixes before the feature/settings Live rollout (2026-12-04).
-- 1. has_role / has_any_permission: when auth.uid() is NULL (service role) the
--    removed-caller test was NULL, so a check about a removed user returned NULL
--    instead of its real answer. coalesce keeps service-role calls unchanged.
-- 2. A removed client's still-valid token (up to ~1 h) could insert orders, which
--    also alerts every staff member. The insert policy now requires a live profile.
--    Reads through the caller's own RLS on profiles; is_removed() is not granted to
--    authenticated.

CREATE OR REPLACE FUNCTION public.has_role(_user_id UUID, _role app_role)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)
     AND NOT coalesce(_user_id = auth.uid() AND public.is_removed(_user_id), false)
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
  SELECT NOT coalesce(_user_id = auth.uid() AND public.is_removed(_user_id), false)
     AND (public.has_role(_user_id, 'admin')
          OR EXISTS (SELECT 1 FROM g2 WHERE s || '.' || a = ANY(_permissions) OR s || '.view' = ANY(_permissions)))
$$;

DROP POLICY IF EXISTS "Clients create own orders" ON public.orders;
CREATE POLICY "Clients create own orders" ON public.orders
  FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = client_id
    AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.deactivated_at IS NULL)
  );
