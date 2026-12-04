"use client";

import React, { createContext, useContext, useEffect, useSyncExternalStore } from "react";
import { en, type I18nKey } from "./en";
import { bn } from "./bn";

export type Language = "en" | "bn";

interface I18nContextValue {
  lang: Language;
  setLang: (lang: Language) => void;
  t: (key: I18nKey) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

const LANG_EVENT = "ops-lang-change";

function subscribeLang(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(LANG_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(LANG_EVENT, callback);
  };
}

function getLangSnapshot(): Language {
  const stored = window.localStorage.getItem("lang");
  return stored === "bn" ? "bn" : "en";
}

function getLangServerSnapshot(): Language {
  return "en";
}

function applyLangToDocument(lang: Language) {
  if (typeof document === "undefined") return;
  document.documentElement.setAttribute("lang", lang);
}

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const lang = useSyncExternalStore(
    subscribeLang,
    getLangSnapshot,
    getLangServerSnapshot
  );

  useEffect(() => {
    applyLangToDocument(lang);
  }, [lang]);

  const setLang = (next: Language) => {
    try {
      window.localStorage.setItem("lang", next);
    } catch {
      // ignore storage errors
    }
    window.dispatchEvent(new Event(LANG_EVENT));
    applyLangToDocument(next);
  };

  const t = (key: I18nKey): string => {
    if (lang === "bn") {
      return bn[key] ?? en[key];
    }
    return en[key];
  };

  return (
    <I18nContext.Provider value={{ lang, setLang, t }}>
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n() {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error("useI18n must be used inside I18nProvider");
  return ctx;
}
