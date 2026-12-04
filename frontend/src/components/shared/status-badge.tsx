"use client";

import { cn } from "@/lib/utils";

type StatusTone = "ok" | "warn" | "danger" | "neutral";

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
      return "danger";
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
    ok: "ops-chip-ok",
    warn: "ops-chip-warn",
    danger: "ops-chip-danger",
    neutral: "ops-chip-neutral",
  };

  return (
    <span
      className={cn(
        "ops-chip font-mono tracking-tight",
        toneClasses[tone],
        className
      )}
    >
      {status}
    </span>
  );
}
