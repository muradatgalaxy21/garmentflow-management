import { createContext, useContext, useState, useCallback, useEffect, type ReactNode } from "react";
import { useLocation } from "react-router-dom";
import en from "@/i18n/translations/en.json";
import ur from "@/i18n/translations/ur.json";
import romanUr from "@/i18n/translations/roman-ur.json";
import { supabase } from "@/integrations/supabase/client";
import { fetchMySettings, fetchPublicAppSettings, saveMySettings, type UserSettings } from "@/lib/settings";

// Supported language codes for the application
export type Language = "en" | "ur" | "roman-ur";

// Translation dictionary type mirrors the JSON structure
type TranslationDict = typeof en;

// Map of language code to its translation dictionary
const dictionaries: Record<Language, TranslationDict> = { en, ur, "roman-ur": romanUr };

interface LanguageContextValue {
  /** Current active language code */
  language: Language;
  /** Toggle between English and Urdu */
  toggleLanguage: () => void;
  /** Set a specific language */
  setLanguage: (lang: Language) => void;
  /** Whether the current language is RTL (Urdu is RTL; Roman Urdu is Latin-script LTR) */
  isRtl: boolean;
  /** The full translation dictionary for the current language */
  translations: TranslationDict;
  /** Worker text-size preference (applied by FactoryLayout) */
  textSize: UserSettings["text_size"];
  setTextSize: (size: UserSettings["text_size"]) => void;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

const STORAGE_LANG_KEY = "enen_app_lang";
const STORAGE_SIZE_KEY = "enen_text_size";

function isLanguage(v: unknown): v is Language {
  return v === "en" || v === "ur" || v === "roman-ur";
}

function getStoredTextSize(): UserSettings["text_size"] {
  try {
    if (localStorage.getItem(STORAGE_SIZE_KEY) === "large") return "large";
  } catch {
    // localStorage unavailable
  }
  return "normal";
}

function getStoredLanguage(): Language | null {
  try {
    const stored = localStorage.getItem(STORAGE_LANG_KEY);
    if (stored === "en" || stored === "ur" || stored === "roman-ur") return stored;
  } catch {
    // localStorage unavailable
  }
  return null;
}

/**
 * Provider component wrapping the application.
 * Supplies global language state and translation dictionary.
 *
 * Default language follows the route when the worker hasn't made an explicit
 * choice yet: Roman Urdu on /factory (low-literacy floor UI default),
 * English everywhere else. Once a user picks a language via setLanguage(),
 * that choice is persisted and wins regardless of route.
 */
export function LanguageProvider({ children }: { children: ReactNode }) {
  const location = useLocation();
  // explicitLanguage is also the offline / first-paint cache of the saved choice.
  const [explicitLanguage, setExplicitLanguage] = useState<Language | null>(getStoredLanguage);
  const [textSize, setTextSizeState] = useState<UserSettings["text_size"]>(getStoredTextSize);
  const [orgDefault, setOrgDefault] = useState<Language | null>(null);
  const [userId, setUserId] = useState<string | null>(null);

  // Track the signed-in user (provider sits outside useAuth).
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setUserId(data.session?.user.id ?? null));
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      setUserId(session?.user.id ?? null);
      if (event === "SIGNED_OUT") {
        // Shared phone: the next person must not inherit this worker's cache.
        setExplicitLanguage(null);
        setTextSizeState("normal");
        setOrgDefault(null);
        try {
          localStorage.removeItem(STORAGE_LANG_KEY);
          localStorage.removeItem(STORAGE_SIZE_KEY);
        } catch {
          // localStorage unavailable
        }
      }
    });
    return () => subscription.unsubscribe();
  }, []);

  // Signed in: load the saved choice (follows the user across devices) + org default.
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    fetchMySettings(userId)
      .then((s) => {
        if (cancelled) return;
        if (isLanguage(s.language)) {
          setExplicitLanguage(s.language);
          try { localStorage.setItem(STORAGE_LANG_KEY, s.language); } catch { /* ignore */ }
        } else {
          // No saved choice yet: keep one picked before signing in and save it to the account.
          // (The cache is cleared on sign-out, so it can't be the previous user's.)
          const local = getStoredLanguage();
          if (local) saveMySettings(userId, { language: local }).catch(() => {});
        }
        setTextSizeState(s.text_size);
        try { localStorage.setItem(STORAGE_SIZE_KEY, s.text_size); } catch { /* ignore */ }
      })
      .catch(() => { /* offline or table missing: keep the local cache */ });
    fetchPublicAppSettings()
      .then((p) => { if (!cancelled && p && isLanguage(p.default_worker_language)) setOrgDefault(p.default_worker_language); })
      .catch(() => { /* fall back to roman-ur */ });
    return () => { cancelled = true; };
  }, [userId]);

  const isFactoryRoute = location.pathname.startsWith("/factory");
  const isAdminRoute = location.pathname.startsWith("/admin");
  // Admin portal is English-only — no switcher there, and a language chosen
  // elsewhere (client/worker portal) must never leak in and strand admin in RTL.
  const language: Language = isAdminRoute
    ? "en"
    : explicitLanguage ?? (isFactoryRoute ? orgDefault ?? "roman-ur" : "en");

  // Synchronize HTML document attributes (lang & dir) when language changes
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute("lang", language);
    root.setAttribute("dir", language === "ur" ? "rtl" : "ltr");
  }, [language]);

  // Persist an explicit language choice
  const setLanguage = useCallback((lang: Language) => {
    setExplicitLanguage(lang);
    try {
      localStorage.setItem(STORAGE_LANG_KEY, lang);
    } catch {
      // Silent fail if storage is unavailable
    }
    // Signed in: save so it follows the user to other devices. Best-effort (cache already set).
    if (userId) saveMySettings(userId, { language: lang }).catch(() => {});
  }, [userId]);

  const setTextSize = useCallback((size: UserSettings["text_size"]) => {
    setTextSizeState(size);
    try { localStorage.setItem(STORAGE_SIZE_KEY, size); } catch { /* ignore */ }
    if (userId) saveMySettings(userId, { text_size: size }).catch(() => {});
  }, [userId]);

  // Quick toggle between English and Urdu (public/admin site usage)
  const toggleLanguage = useCallback(() => {
    setLanguage(language === "en" ? "ur" : "en");
  }, [language, setLanguage]);

  const value: LanguageContextValue = {
    language,
    toggleLanguage,
    setLanguage,
    isRtl: language === "ur",
    translations: dictionaries[language],
    textSize,
    setTextSize,
  };

  return (
    <LanguageContext.Provider value={value}>
      {children}
    </LanguageContext.Provider>
  );
}

/**
 * Hook to access language context from any component.
 * Throws if used outside of LanguageProvider.
 */
export function useLanguage(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    throw new Error("useLanguage must be used within a LanguageProvider");
  }
  return ctx;
}
