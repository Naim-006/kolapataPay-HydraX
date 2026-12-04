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

const DISPLAY_LABELS: Record<string, string> = {
  CLOSED: "OK",
  OPEN: "Stopped",
  internal: "background",
};

export function StatusBadge({
  status,
  variant = "chip",
  className,
}: {
  status: string;
  variant?: "chip" | "dot";
  className?: string;
}) {
  const tone = resolveTone(status);
  const label = DISPLAY_LABELS[status] ?? status;

  if (variant === "dot") {
    const dotColor: Record<StatusTone, string> = {
      ok: "bg-[var(--ok)]",
      warn: "bg-[var(--warn)]",
      danger: "bg-[var(--danger)]",
      neutral: "bg-[var(--text-muted)]",
    };
    const textColor: Record<StatusTone, string> = {
      ok: "text-[var(--ok)]",
      warn: "text-[var(--warn)]",
      danger: "text-[var(--danger)]",
      neutral: "text-[var(--text-muted)]",
    };

    return (
      <span
        data-tone={tone}
        data-status={status}
        className={cn(
          "ops-status-dot inline-flex items-center gap-2 font-mono text-[13.5px] font-medium whitespace-nowrap",
          textColor[tone],
          className
        )}
      >
        <span
          aria-hidden="true"
          className={cn("h-2 w-2 rounded-full shrink-0", dotColor[tone])}
        />
        <span>{label}</span>
      </span>
    );
  }

  const toneClasses: Record<StatusTone, string> = {
    ok: "ops-chip-ok",
    warn: "ops-chip-warn",
    danger: "ops-chip-danger",
    neutral: "ops-chip-neutral",
  };

  return (
    <span
      data-status={status}
      className={cn("ops-chip font-mono tracking-tight", toneClasses[tone], className)}
    >
      {label}
    </span>
  );
}
