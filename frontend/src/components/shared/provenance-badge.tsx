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
    measured: "ops-chip-accent",
    simulated: "ops-chip-warn",
    proposed:
      "bg-[var(--glass-strong)] text-[var(--text)] border-[var(--border-strong)]",
    "fixture data": "ops-chip-neutral",
  };

  return <span className={cn("ops-chip", styles[kind], className)}>{kind}</span>;
}
