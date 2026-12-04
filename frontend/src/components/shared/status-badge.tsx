"use client";

import { cn } from "@/lib/utils";

type StatusTone = "ok" | "warn" | "crit" | "neutral";

function resolveTone(status: string): StatusTone {
  switch (status) {
    case "RESOLVED":
    case "CLEARED":
    case "healthy":
    case "CLOSED":
    case "ALLOW":
    case "executed":
    case "approved":
      return "ok";
    case "SEV-2":
    case "AWAITING_APPROVAL":
    case "NEEDS_REVIEW":
    case "VERIFYING":
    case "UNATTRIBUTED":
    case "FALLBACK":
    case "FLAGGED_UNTRUSTED":
    case "pending":
      return "warn";
    case "SEV-1":
    case "ESCALATED":
    case "FIRING":
    case "DENY":
    case "refused":
    case "OPEN":
    case "degraded":
      return "crit";
    default:
      return "neutral";
  }
}

export function StatusBadge({
  status,
  className,
}: {
  status: string;
  className?: string;
}) {
  const tone = resolveTone(status);
  const toneClasses: Record<StatusTone, string> = {
    ok: "bg-[var(--status-ok-bg)] text-[var(--status-ok-text)] border-[var(--status-ok-border)]",
    warn: "bg-[var(--status-warn-bg)] text-[var(--status-warn-text)] border-[var(--status-warn-border)]",
    crit: "bg-[var(--status-crit-bg)] text-[var(--status-crit-text)] border-[var(--status-crit-border)]",
    neutral: "bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-[var(--border-hairline)]",
  };

  return (
    <span
      className={cn(
        "inline-flex items-center rounded-[4px] border px-1.5 py-0.5 font-mono text-[11px] font-medium leading-none tracking-tight",
        toneClasses[tone],
        className
      )}
    >
      {status}
    </span>
  );
}
