"use client";

import React, { createContext, useContext, useEffect, useState } from "react";
import { en, type I18nKey } from "./en";
import { bn } from "./bn";

export type Language = "en" | "bn";

interface I18nContextValue {
  lang: Language;
  setLang: (lang: Language) => void;
  t: (key: I18nKey) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

function applyLangToDocument(lang: Language) {
  if (typeof document === "undefined") return;
  document.documentElement.setAttribute("lang", lang);
}

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<Language>(() => {
    if (typeof window === "undefined") return "en";
    const stored = window.localStorage.getItem("lang");
    return stored === "bn" ? "bn" : "en";
  });

  useEffect(() => {
    applyLangToDocument(lang);
  }, [lang]);

  const setLang = (next: Language) => {
    setLangState(next);
    try {
      window.localStorage.setItem("lang", next);
    } catch {
      // ignore storage errors
    }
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
