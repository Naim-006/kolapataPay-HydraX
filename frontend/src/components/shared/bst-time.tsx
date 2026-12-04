"use client";

import { formatBST, formatBSTTimeOnly, formatUTC, cn } from "@/lib/utils";

interface BSTTimeProps {
  iso: string | null | undefined;
  timeOnly?: boolean;
  className?: string;
}

export function BSTTime({ iso, timeOnly = false, className }: BSTTimeProps) {
  if (!iso) {
    return (
      <span className={cn("font-mono text-[12px] text-[var(--text-muted)]", className)}>
        —
      </span>
    );
  }

  const label = timeOnly ? formatBSTTimeOnly(iso) : formatBST(iso);
  const utc = formatUTC(iso);

  return (
    <time
      dateTime={utc}
      title={`UTC: ${utc}`}
      className={cn(
        "font-mono text-[12px] tabular-nums text-[var(--text-secondary)] underline decoration-dotted decoration-[var(--border-strong)] underline-offset-2 cursor-help",
        className
      )}
    >
      {label}
    </time>
  );
}
