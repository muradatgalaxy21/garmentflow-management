-- Settings foundation (plans/04-settings.md, user decisions 2026-11-30).
-- * user_settings: one row per person, personal preferences only. Nothing in
--   here grants access or touches pay, so every user may edit their own row.
-- * app_settings: single org-wide row, admin only (not a grantable permission).
--   Non-admins read the harmless subset through public_app_settings().

-- ============================================================
-- 1. Personal settings
-- ============================================================
CREATE TABLE IF NOT EXISTS public.user_settings (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  -- NULL = follow the default (org default for workers, English elsewhere)
  language TEXT CHECK (language IN ('en', 'ur', 'roman-ur')),
  text_size TEXT NOT NULL DEFAULT 'normal' CHECK (text_size IN ('normal', 'large')),
  email_notifications BOOLEAN NOT NULL DEFAULT true,
  -- user_notifications.kind values this person does not want emailed.
  -- 'permission_change' is always emailed (security); senders must ignore it here.
  muted_kinds TEXT[] NOT NULL DEFAULT '{}',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.user_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Own settings read" ON public.user_settings;
DROP POLICY IF EXISTS "Own settings insert" ON public.user_settings;
DROP POLICY IF EXISTS "Own settings update" ON public.user_settings;
CREATE POLICY "Own settings read" ON public.user_settings FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Own settings insert" ON public.user_settings FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());
CREATE POLICY "Own settings update" ON public.user_settings FOR UPDATE TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

DROP TRIGGER IF EXISTS user_settings_updated_at ON public.user_settings;
CREATE TRIGGER user_settings_updated_at BEFORE UPDATE ON public.user_settings
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ============================================================
-- 2. Org-wide settings (single row)
-- ============================================================
CREATE TABLE IF NOT EXISTS public.app_settings (
  id BOOLEAN PRIMARY KEY DEFAULT true CHECK (id),
  -- Company & branding
  company_name TEXT NOT NULL DEFAULT 'En En Garments',
  company_address TEXT,
  company_phone TEXT,
  company_email TEXT,
  company_ntn TEXT,
  logo_url TEXT,
  -- Notifications & email ('permission_change' is always on, not a toggle)
  notify_new_rfq BOOLEAN NOT NULL DEFAULT true,
  notify_new_order BOOLEAN NOT NULL DEFAULT true,
  notify_department_closed BOOLEAN NOT NULL DEFAULT true,
  daily_summary_enabled BOOLEAN NOT NULL DEFAULT false,
  daily_summary_recipients TEXT[] NOT NULL DEFAULT '{}',
  -- Security & access. owner_email receives admin-signup codes and the
  -- passcode for removing accounts; changing it needs a code sent to the
  -- current owner_email (enforced by the edge function, never from the browser).
  owner_email TEXT NOT NULL DEFAULT 'muradatgalaxy21@gmail.com',
  client_code_expiry_days INT NOT NULL DEFAULT 14 CHECK (client_code_expiry_days BETWEEN 1 AND 90),
  -- Factory defaults
  default_worker_language TEXT NOT NULL DEFAULT 'roman-ur' CHECK (default_worker_language IN ('en', 'ur', 'roman-ur')),
  low_stock_default NUMERIC NOT NULL DEFAULT 0 CHECK (low_stock_default >= 0),
  staff_helper_enabled BOOLEAN NOT NULL DEFAULT true,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL
);

INSERT INTO public.app_settings (id) VALUES (true) ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admin read app settings" ON public.app_settings;
DROP POLICY IF EXISTS "Admin update app settings" ON public.app_settings;
CREATE POLICY "Admin read app settings" ON public.app_settings FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));
-- No INSERT/DELETE policy: the one row is seeded above and never removed.
CREATE POLICY "Admin update app settings" ON public.app_settings FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- owner_email only changes through the service role (edge function with code check).
CREATE OR REPLACE FUNCTION public.guard_app_settings()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NOT NULL THEN
    NEW.owner_email := OLD.owner_email;
    NEW.updated_by := auth.uid();
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_app_settings ON public.app_settings;
CREATE TRIGGER guard_app_settings BEFORE UPDATE ON public.app_settings
  FOR EACH ROW EXECUTE FUNCTION public.guard_app_settings();

-- ponytail: no change_log trigger (log_change() casts id to uuid; this key is boolean).
-- updated_by/updated_at record the last edit; add a history table if the owner asks.

-- Harmless subset for every signed-in user (workers need the default language,
-- staff need the Staff Helper switch, printed cards need company details).
CREATE OR REPLACE FUNCTION public.public_app_settings()
RETURNS TABLE (
  company_name TEXT,
  company_address TEXT,
  company_phone TEXT,
  company_email TEXT,
  logo_url TEXT,
  default_worker_language TEXT,
  staff_helper_enabled BOOLEAN
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT company_name, company_address, company_phone, company_email, logo_url,
         default_worker_language, staff_helper_enabled
  FROM public.app_settings WHERE id;
$$;

REVOKE ALL ON FUNCTION public.public_app_settings() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.public_app_settings() TO authenticated;
