import { supabase } from "@/integrations/supabase/client";
import type { Language } from "@/i18n/LanguageContext";

// Mirrors public.user_settings (migration 20261130000000_settings_foundation.sql).
export interface UserSettings {
  language: Language | null; // null = follow default
  text_size: "normal" | "large";
  email_notifications: boolean;
  muted_kinds: string[]; // user_notifications.kind values not emailed
}

export const DEFAULT_USER_SETTINGS: UserSettings = {
  language: null,
  text_size: "normal",
  email_notifications: true,
  muted_kinds: [],
};

// Always emailed regardless of muted_kinds (security).
export const UNMUTABLE_KINDS = ["permission_change"] as const;

export interface PublicAppSettings {
  company_name: string;
  company_address: string | null;
  company_phone: string | null;
  company_email: string | null;
  logo_url: string | null;
  default_worker_language: Language;
  staff_helper_enabled: boolean;
}

export async function fetchMySettings(userId: string): Promise<UserSettings> {
  const { data, error } = await supabase
    .from("user_settings")
    .select("language, text_size, email_notifications, muted_kinds")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  return data ? (data as UserSettings) : DEFAULT_USER_SETTINGS;
}

/** Upsert only the given fields; the row is created on first save. */
export async function saveMySettings(userId: string, patch: Partial<UserSettings>): Promise<void> {
  const { error } = await supabase.from("user_settings").upsert({ user_id: userId, ...patch }, { onConflict: "user_id" });
  if (error) throw error;
}

export async function fetchPublicAppSettings(): Promise<PublicAppSettings | null> {
  const { data, error } = await supabase.rpc("public_app_settings");
  if (error) throw error;
  return (data?.[0] as PublicAppSettings | undefined) ?? null;
}
