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
      <span className={cn("text-[14px] tabular-nums text-[var(--text-faint)]", className)}>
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
        "text-[14px] tabular-nums text-[var(--text-muted)] underline decoration-dotted decoration-[var(--border-strong)] underline-offset-4 cursor-help",
        className
      )}
    >
      {label}
    </time>
  );
}
