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
    implemented: "ops-chip-ok",
    measured:
      "bg-[var(--accent-bg)] text-[var(--accent)] border-[var(--border-strong)]",
    simulated: "ops-chip-warn",
    proposed:
      "bg-[var(--surface-2)] text-[var(--text)] border-[var(--border-strong)]",
    "fixture data": "ops-chip-neutral",
  };

  return (
    <span className={cn("ops-chip font-mono", styles[kind], className)}>
      {kind}
    </span>
  );
}
