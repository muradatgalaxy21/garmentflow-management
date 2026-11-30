-- Admin org settings wiring (plans/04a-settings-admin.md). Needs 20261130000000_settings_foundation.sql.
-- * branding: public storage bucket for the company logo, admin-only writes.
-- * alert_new_request(): skips the new RFQ / new client order alert when its toggle is off.
-- * admin_accounts(): read-only admin list (name, email, last sign-in) for Security & access.
-- * low_stock_default(): the one Factory-defaults value staff need (app_settings itself is admin-only).

-- ============================================================
-- 1. Logo bucket (PNG/JPG/SVG, max 1 MB). Public read via the bucket URL.
-- ============================================================
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('branding', 'branding', true, 1048576, ARRAY['image/png', 'image/jpeg', 'image/svg+xml'])
ON CONFLICT (id) DO UPDATE
  SET public = true, file_size_limit = 1048576, allowed_mime_types = ARRAY['image/png', 'image/jpeg', 'image/svg+xml'];

DROP POLICY IF EXISTS "Admin uploads branding" ON storage.objects;
DROP POLICY IF EXISTS "Admin updates branding" ON storage.objects;
DROP POLICY IF EXISTS "Admin deletes branding" ON storage.objects;
CREATE POLICY "Admin uploads branding" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'branding' AND public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admin updates branding" ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'branding' AND public.has_role(auth.uid(), 'admin'))
  WITH CHECK (bucket_id = 'branding' AND public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admin deletes branding" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'branding' AND public.has_role(auth.uid(), 'admin'));

-- ============================================================
-- 2. New RFQ / client order alerts honour the admin toggles
-- ============================================================
CREATE OR REPLACE FUNCTION public.alert_new_request()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  staff UUID[] := public.users_with_roles(ARRAY['admin', 'manager', 'staff']::public.app_role[]);
  on_rfq BOOLEAN;
  on_order BOOLEAN;
BEGIN
  SELECT notify_new_rfq, notify_new_order INTO on_rfq, on_order FROM public.app_settings WHERE id;
  IF TG_TABLE_NAME = 'rfqs' THEN
    IF NOT coalesce(on_rfq, true) THEN RETURN NULL; END IF;
    PERFORM public.notify_users(staff, 'new_rfq',
      'New RFQ from ' || coalesce(NULLIF(NEW.company, ''), NEW.name),
      coalesce(NULLIF(concat_ws(' · ', NULLIF(NEW.product_type, ''), NULLIF(NEW.quantity, '') || ' pcs'), ''), 'Open RFQ Inbox for details'),
      '/admin/rfqs');
  ELSIF NEW.placed_by_client THEN
    IF NOT coalesce(on_order, true) THEN RETURN NULL; END IF;
    PERFORM public.notify_users(staff, 'new_order',
      'New client order ' || NEW.order_number || coalesce(' from ' || NULLIF(NEW.party_name, ''), ''),
      NEW.quantity || ' pcs · open Orders for details',
      '/admin/orders');
  END IF;
  RETURN NULL;
END;
$$;

-- ============================================================
-- 3. Read-only admin accounts list (admin only)
-- ============================================================
CREATE OR REPLACE FUNCTION public.admin_accounts()
RETURNS TABLE (user_id UUID, full_name TEXT, email TEXT, last_sign_in_at TIMESTAMPTZ)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT r.user_id, p.full_name, u.email::text, u.last_sign_in_at
  FROM public.user_roles r
  JOIN auth.users u ON u.id = r.user_id
  LEFT JOIN public.profiles p ON p.id = r.user_id
  WHERE r.role = 'admin' AND public.has_role(auth.uid(), 'admin')
  ORDER BY p.full_name NULLS LAST, u.email
$$;
REVOKE ALL ON FUNCTION public.admin_accounts() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_accounts() TO authenticated;

-- ============================================================
-- 4. Default low-stock level for the inventory create form
-- ============================================================
CREATE OR REPLACE FUNCTION public.low_stock_default()
RETURNS NUMERIC LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce((SELECT low_stock_default FROM public.app_settings WHERE id), 0)
$$;
REVOKE ALL ON FUNCTION public.low_stock_default() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.low_stock_default() TO authenticated;
