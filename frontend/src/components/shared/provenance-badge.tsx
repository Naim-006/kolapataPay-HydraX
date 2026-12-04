"use client";

import type { EvidenceKind } from "@/lib/schemas";
import { cn } from "@/lib/utils";

export function ProvenanceBadge({
  kind,
  className,
}: {
  kind: EvidenceKind;
  className?: string;
}) {
  const styles: Record<EvidenceKind, string> = {
    implemented:
      "bg-[var(--status-ok-bg)] text-[var(--status-ok-text)] border-[var(--status-ok-border)]",
    measured:
      "bg-[var(--accent-tint)] text-[var(--accent)] border-[var(--border-strong)]",
    simulated:
      "bg-[var(--status-warn-bg)] text-[var(--status-warn-text)] border-[var(--status-warn-border)]",
    proposed:
      "bg-[var(--bg-subtle)] text-[var(--text-primary)] border-[var(--border-strong)]",
    "fixture data":
      "bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-[var(--border-hairline)]",
  };

  return (
    <span
      className={cn(
        "inline-flex items-center rounded-[4px] border px-1.5 py-0.5 font-mono text-[11px] font-medium leading-none",
        styles[kind],
        className
      )}
    >
      {kind}
    </span>
  );
}
