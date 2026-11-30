-- Admin user management (plans/04e-user-management.md, owner decisions 2026-11-30).
-- * Deactivate = keep the person and their history, block login, hide from pickers.
-- * Owner passcodes (hashed, 10 min, 5 attempts) gate removing an account and
--   changing the owner email. Only edge functions (service role) touch them.
-- * auth.users email/phone changes are copied to profiles so both stay in sync.
-- Independent of the settings foundation: owner_email is read by the edge
-- function, nothing here references app_settings.

-- ============================================================
-- 1. Deactivation columns, never writable from the browser
-- ============================================================
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS deactivated_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS deactivated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL;

-- Profile RLS lets employees.update holders and the person themself edit rows.
-- Without this guard they could clear (or set) deactivated_at from the browser.
-- Service-role calls (auth.uid() IS NULL) are the edge function and are trusted.
CREATE OR REPLACE FUNCTION public.guard_profile_deactivation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NOT NULL THEN
    NEW.deactivated_at := OLD.deactivated_at;
    NEW.deactivated_by := OLD.deactivated_by;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_profile_deactivation ON public.profiles;
CREATE TRIGGER guard_profile_deactivation BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.guard_profile_deactivation();

-- No new work can be logged for a removed worker (old rows stay untouched).
CREATE OR REPLACE FUNCTION public.guard_removed_worker_entry()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.profiles WHERE id = NEW.worker_id AND deactivated_at IS NOT NULL) THEN
    RAISE EXCEPTION 'This worker''s account was removed; no new work can be logged for them';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_removed_worker_entry ON public.department_entries;
CREATE TRIGGER guard_removed_worker_entry BEFORE INSERT ON public.department_entries
  FOR EACH ROW EXECUTE FUNCTION public.guard_removed_worker_entry();

-- ============================================================
-- 2. Owner passcodes (service role only)
-- ============================================================
CREATE TABLE IF NOT EXISTS public.owner_action_codes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  purpose TEXT NOT NULL CHECK (purpose IN ('deactivate_user', 'change_owner_email')),
  -- user id (deactivate_user) or the new email, lower-cased (change_owner_email)
  target TEXT NOT NULL,
  code_hash TEXT NOT NULL,           -- sha256(id|purpose|target|code); the plain code is never stored
  requested_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  attempts INT NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS owner_action_codes_lookup
  ON public.owner_action_codes (requested_by, purpose, target, created_at DESC);

-- RLS on and no policies: the browser can read or write nothing here.
ALTER TABLE public.owner_action_codes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.owner_action_codes FROM anon, authenticated;

-- Store a new code. Older open codes for the same action are cancelled, and an
-- admin may request at most 3 codes per 10 minutes.
-- ponytail: salted sha256, not keyed. Someone who can already read this table
-- could guess a 10-minute code; add a server pepper if that threat matters.
CREATE OR REPLACE FUNCTION public.owner_code_hash(_id UUID, _purpose TEXT, _target TEXT, _code TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT encode(sha256(convert_to(_id::text || '|' || _purpose || '|' || _target || '|' || _code, 'UTF8')), 'hex');
$$;

CREATE OR REPLACE FUNCTION public.issue_owner_code(_purpose TEXT, _target TEXT, _by UUID, _code TEXT)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id UUID := gen_random_uuid();
BEGIN
  IF (SELECT count(*) FROM public.owner_action_codes
      WHERE requested_by = _by AND created_at > now() - interval '10 minutes') >= 3 THEN
    RETURN 'rate_limited';
  END IF;
  UPDATE public.owner_action_codes SET used_at = now()
   WHERE requested_by = _by AND purpose = _purpose AND target = _target AND used_at IS NULL;
  INSERT INTO public.owner_action_codes (id, purpose, target, code_hash, requested_by, expires_at)
  VALUES (v_id, _purpose, _target, public.owner_code_hash(v_id, _purpose, _target, _code), _by, now() + interval '10 minutes');
  RETURN 'ok';
END;
$$;

-- Check a code. Returns ok | none (no open code) | invalid | locked.
-- A correct code is single-use. The 5th wrong guess locks the code for good,
-- even if the right digits are tried afterwards.
CREATE OR REPLACE FUNCTION public.consume_owner_code(_purpose TEXT, _target TEXT, _by UUID, _code TEXT)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r public.owner_action_codes;
BEGIN
  SELECT * INTO r FROM public.owner_action_codes
   WHERE requested_by = _by AND purpose = _purpose AND target = _target
     AND used_at IS NULL AND expires_at > now()
   ORDER BY created_at DESC LIMIT 1
   FOR UPDATE;
  IF NOT FOUND THEN RETURN 'none'; END IF;
  IF r.attempts >= 5 THEN RETURN 'locked'; END IF;
  IF r.code_hash = public.owner_code_hash(r.id, _purpose, _target, _code) THEN
    UPDATE public.owner_action_codes SET used_at = now() WHERE id = r.id;
    RETURN 'ok';
  END IF;
  UPDATE public.owner_action_codes SET attempts = attempts + 1 WHERE id = r.id;
  RETURN CASE WHEN r.attempts + 1 >= 5 THEN 'locked' ELSE 'invalid' END;
END;
$$;

-- ============================================================
-- 3. Deactivate / restore (the edge function also bans the auth user)
-- ============================================================
CREATE OR REPLACE FUNCTION public.deactivate_user_account(_target UUID, _by UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF public.has_role(_target, 'admin') OR _target = _by THEN
    RAISE EXCEPTION 'This account cannot be removed';
  END IF;
  UPDATE public.profiles SET deactivated_at = now(), deactivated_by = _by WHERE id = _target;
  IF NOT FOUND THEN RAISE EXCEPTION 'Profile not found'; END IF;
  -- End every live session so they are signed out at the next token refresh.
  DELETE FROM auth.sessions WHERE user_id = _target;
END;
$$;

CREATE OR REPLACE FUNCTION public.restore_user_account(_target UUID)
RETURNS VOID
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE public.profiles SET deactivated_at = NULL, deactivated_by = NULL WHERE id = _target;
$$;

REVOKE ALL ON FUNCTION public.issue_owner_code(TEXT, TEXT, UUID, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.consume_owner_code(TEXT, TEXT, UUID, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.deactivate_user_account(UUID, UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.restore_user_account(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.owner_code_hash(UUID, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.issue_owner_code(TEXT, TEXT, UUID, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.consume_owner_code(TEXT, TEXT, UUID, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.deactivate_user_account(UUID, UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.restore_user_account(UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.owner_code_hash(UUID, TEXT, TEXT, TEXT) TO service_role;

-- ============================================================
-- 4. auth.users email/phone -> profiles (self change and admin edits)
-- ============================================================
-- Phone logins keep the number without '+' in auth.users; profiles store E.164.
CREATE OR REPLACE FUNCTION public.sync_profile_contact_from_auth()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.email IS DISTINCT FROM OLD.email THEN
    UPDATE public.profiles SET email = NEW.email WHERE id = NEW.id;
  END IF;
  IF NEW.phone IS DISTINCT FROM OLD.phone AND COALESCE(NEW.phone, '') <> '' THEN
    UPDATE public.profiles SET phone = '+' || NEW.phone WHERE id = NEW.id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS sync_profile_contact ON auth.users;
CREATE TRIGGER sync_profile_contact AFTER UPDATE OF email, phone ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.sync_profile_contact_from_auth();
