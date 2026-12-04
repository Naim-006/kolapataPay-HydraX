"use client";

import React, { useState } from "react";
import { Download, Save } from "lucide-react";
import { useOps } from "@/lib/ops-context";
import { useTheme, type ThemePreference } from "@/lib/theme-context";
import { useI18n, type Language } from "@/i18n";
import { ApiError, updateAutonomyRequest, updateBudgetsRequest } from "@/lib/api-client";
import type { AutonomyLevel } from "@/lib/schemas";
import { cn } from "@/lib/utils";
import { ProvenanceBadge } from "@/components/shared/provenance-badge";

const AUTONOMY_LABELS: Record<AutonomyLevel, string> = {
  L0: "L0 – Watch only",
  L1: "L1 – Suggest only (you approve everything)",
  L2: "L2 – Fix after you approve",
  L3: "L3 – Auto-fix within safety limits",
};

const EXCLUSION_LABELS: Record<"canary_route" | "local_rate_limiter" | "retried_attempts", string> = {
  canary_route: "Test traffic (canary)",
  local_rate_limiter: "Requests blocked by rate limit",
  retried_attempts: "Automatic retries",
};

const THEME_OPTIONS: ThemePreference[] = ["light", "dark", "system"];
const LANG_OPTIONS: { value: Language; label: string }[] = [
  { value: "en", label: "English" },
  { value: "bn", label: "বাংলা" },
];

export default function SettingsPolicyPage() {
  const { user, policy, setPolicy } = useOps();
  const { theme, setTheme } = useTheme();
  const { lang, setLang, t } = useI18n();
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [saveErr, setSaveErr] = useState<string | null>(null);
  const canManagePolicy =
    !user || Boolean(user.permissions?.includes("agent:autonomy_manage"));

  const handleSaveBackend = async () => {
    setSavedMsg(null);
    setSaveErr(null);
    if (!user) {
      setSaveErr("Please sign in first to save settings.");
      return;
    }
    try {
      await Promise.all([
        updateAutonomyRequest({ autonomy_level: policy.defaultAutonomy }),
        updateBudgetsRequest({
          max_agent_steps: policy.maxAgentSteps,
          max_tool_calls: policy.maxToolCalls,
          max_actions_per_hour: policy.maxActionsPerHour,
        }),
      ]);
      setSavedMsg("Settings saved.");
    } catch (err) {
      if (err instanceof ApiError) {
        setSaveErr(`${err.code}: ${err.message}`);
      } else {
        setSaveErr("Could not save settings.");
      }
    }
  };

  const handleExport = () => {
    const blob = new Blob([JSON.stringify(policy, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "cha-bagan-ops-policy.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleThemeKeyDown = (e: React.KeyboardEvent, idx: number) => {
    if (e.key === "ArrowRight" || e.key === "ArrowDown") {
      e.preventDefault();
      setTheme(THEME_OPTIONS[(idx + 1) % THEME_OPTIONS.length]);
    } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
      e.preventDefault();
      setTheme(THEME_OPTIONS[(idx - 1 + THEME_OPTIONS.length) % THEME_OPTIONS.length]);
    }
  };

  const handleLangKeyDown = (e: React.KeyboardEvent, idx: number) => {
    if (e.key === "ArrowRight" || e.key === "ArrowDown") {
      e.preventDefault();
      setLang(LANG_OPTIONS[(idx + 1) % LANG_OPTIONS.length].value);
    } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
      e.preventDefault();
      setLang(LANG_OPTIONS[(idx - 1 + LANG_OPTIONS.length) % LANG_OPTIONS.length].value);
    }
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-[var(--border)] pb-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="page-title">{t("settings.title")}</h1>
            <ProvenanceBadge kind="implemented" />
          </div>
          <p className="mt-1.5 text-[14px] text-[var(--text-muted)]">
            {t("settings.subtitle")}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={!canManagePolicy}
            title={
              !canManagePolicy
                ? "Requires Platform Engineer or Engineering Manager role"
                : t("settings.savePolicy")
            }
            onClick={handleSaveBackend}
            className="ops-btn ops-btn-primary disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Save className="h-4 w-4" />
            {t("settings.savePolicy")}
          </button>
          <button type="button" onClick={handleExport} className="ops-btn">
            <Download className="h-4 w-4" />
            {t("settings.exportJson")}
          </button>
        </div>
      </div>

      {saveErr && (
        <div role="alert" className="ops-glass rounded-[12px] border-[var(--danger-border)] bg-[var(--danger-bg)] px-4 py-2.5 text-[14px] text-[var(--danger)]">
          {saveErr}
        </div>
      )}

      {savedMsg && (
        <div className="ops-glass rounded-[12px] border-[var(--ok-border)] bg-[var(--ok-bg)] px-4 py-2.5 text-[14px] text-[var(--ok)]">
          {savedMsg}
        </div>
      )}

      {/* NEW First Card: Appearance & Language */}
      <div className="ops-card space-y-5">
        <h2 className="card-title border-b border-[var(--border)] pb-3">
          {t("settings.appearanceTitle")}
        </h2>

        <div className="grid grid-cols-1 min-[900px]:grid-cols-2 gap-6">
          {/* Theme row */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span id="theme-group-label" className="micro-label">
              {t("settings.theme")}
            </span>
            <div
              role="radiogroup"
              aria-labelledby="theme-group-label"
              className="ops-glass inline-flex items-center rounded-[12px] p-1 gap-1"
            >
              {THEME_OPTIONS.map((opt, idx) => {
                const selected = theme === opt;
                return (
                  <button
                    key={opt}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    tabIndex={selected ? 0 : -1}
                    onClick={() => setTheme(opt)}
                    onKeyDown={(e) => handleThemeKeyDown(e, idx)}
                    className={cn(
                      "rounded-[8px] px-3.5 py-1.5 text-[13.5px] font-medium border transition-colors whitespace-nowrap",
                      selected
                        ? "bg-[var(--accent-bg)] text-[var(--accent)] border-[var(--accent-border)]"
                        : "border-transparent text-[var(--text-muted)] hover:text-[var(--text)]"
                    )}
                  >
                    {opt === "light"
                      ? t("settings.theme.light")
                      : opt === "dark"
                        ? t("settings.theme.dark")
                        : t("settings.theme.system")}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Language row */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span id="lang-group-label" className="micro-label">
              {t("settings.language")}
            </span>
            <div
              role="radiogroup"
              aria-labelledby="lang-group-label"
              className="ops-glass inline-flex items-center rounded-[12px] p-1 gap-1"
            >
              {LANG_OPTIONS.map((opt, idx) => {
                const selected = lang === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    tabIndex={selected ? 0 : -1}
                    onClick={() => setLang(opt.value)}
                    onKeyDown={(e) => handleLangKeyDown(e, idx)}
                    className={cn(
                      "rounded-[8px] px-3.5 py-1.5 text-[13.5px] font-medium border transition-colors whitespace-nowrap",
                      selected
                        ? "bg-[var(--accent-bg)] text-[var(--accent)] border-[var(--accent-border)]"
                        : "border-transparent text-[var(--text-muted)] hover:text-[var(--text)]"
                    )}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Existing Two Policy Cards */}
      <div className="grid grid-cols-1 min-[1100px]:grid-cols-2 gap-6">
        {/* Autonomy & Safety Gates */}
        <div className="ops-card space-y-6">
          <h2 className="card-title border-b border-[var(--border)] pb-3">
            {t("settings.autonomyCardTitle")}
          </h2>

          <div className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="default-autonomy" className="micro-label block">
                {t("settings.defaultAutonomy")}
              </label>
              <select
                id="default-autonomy"
                title={AUTONOMY_LABELS[policy.defaultAutonomy]}
                value={policy.defaultAutonomy}
                onChange={(e) => {
                  setPolicy((p) => ({
                    ...p,
                    defaultAutonomy: e.target.value as AutonomyLevel,
                  }));
                  setSavedMsg("Updated default autonomy policy.");
                }}
                className="w-full h-10 pl-3 pr-8 font-mono text-[14px] text-ellipsis overflow-hidden"
              >
                <option value="L0">{AUTONOMY_LABELS.L0}</option>
                <option value="L1">{AUTONOMY_LABELS.L1}</option>
                <option value="L2">{AUTONOMY_LABELS.L2}</option>
                <option value="L3">{AUTONOMY_LABELS.L3}</option>
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
              <div className="space-y-1.5">
                <label htmlFor="human-recency-min" className="micro-label block">
                  {t("settings.humanRecency")}
                </label>
                <input
                  id="human-recency-min"
                  type="number"
                  value={policy.humanRecencyMinutes}
                  onChange={(e) =>
                    setPolicy((p) => ({
                      ...p,
                      humanRecencyMinutes: Number(e.target.value) || 30,
                    }))
                  }
                  className="w-full h-10 px-3 text-right font-mono text-[14.5px] tabular-nums"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="emergency-prefix" className="micro-label block">
                  {t("settings.emergencyPrefix")}
                </label>
                <input
                  id="emergency-prefix"
                  type="text"
                  value={policy.emergencyPrefix}
                  onChange={(e) =>
                    setPolicy((p) => ({ ...p, emergencyPrefix: e.target.value }))
                  }
                  className="w-full h-10 px-3 font-mono text-[14.5px]"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Agent Budgets & Exclusions */}
        <div className="ops-card space-y-6">
          <h2 className="card-title border-b border-[var(--border)] pb-3">
            {t("settings.budgetsCardTitle")}
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
            <div className="space-y-1.5">
              <label htmlFor="max-steps" className="micro-label block">
                {t("settings.maxSteps")}
              </label>
              <input
                id="max-steps"
                type="number"
                value={policy.maxAgentSteps}
                onChange={(e) =>
                  setPolicy((p) => ({ ...p, maxAgentSteps: Number(e.target.value) || 12 }))
                }
                className="w-full h-10 px-3 text-right font-mono text-[14.5px] tabular-nums"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="max-tool-calls" className="micro-label block">
                {t("settings.maxToolCalls")}
              </label>
              <input
                id="max-tool-calls"
                type="number"
                value={policy.maxToolCalls}
                onChange={(e) =>
                  setPolicy((p) => ({ ...p, maxToolCalls: Number(e.target.value) || 16 }))
                }
                className="w-full h-10 px-3 text-right font-mono text-[14.5px] tabular-nums"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="actions-per-hr" className="micro-label block">
                {t("settings.actionsPerHr")}
              </label>
              <input
                id="actions-per-hr"
                type="number"
                value={policy.maxActionsPerHour}
                onChange={(e) =>
                  setPolicy((p) => ({
                    ...p,
                    maxActionsPerHour: Number(e.target.value) || 4,
                  }))
                }
                className="w-full h-10 px-3 text-right font-mono text-[14.5px] tabular-nums"
              />
            </div>
          </div>

          <div className="space-y-2 border-t border-[var(--border)] pt-6">
            <div className="micro-label mb-1">{t("settings.exclusionsLabel")}</div>
            <div>
              {(["canary_route", "local_rate_limiter", "retried_attempts"] as const).map(
                (rule) => (
                  <label
                    key={rule}
                    className="h-[44px] flex items-center gap-3 rounded-[10px] px-3 -mx-3 cursor-pointer hover:bg-[var(--glass-strong)] transition-colors"
                  >
                    <input
                      type="checkbox"
                      checked={policy.exclusions[rule]}
                      onChange={(e) => {
                        setPolicy((p) => ({
                          ...p,
                          exclusions: { ...p.exclusions, [rule]: e.target.checked },
                        }));
                        setSavedMsg(`Updated ignored traffic rule: ${EXCLUSION_LABELS[rule]}`);
                      }}
                      className="h-4 w-4 accent-[var(--accent)] cursor-pointer"
                    />
                    <span className="text-[14.5px] text-[var(--text)]">
                      {EXCLUSION_LABELS[rule]}
                    </span>
                  </label>
                )
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
