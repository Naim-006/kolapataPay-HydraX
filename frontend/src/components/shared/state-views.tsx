"use client";

import { AlertTriangle, RefreshCw, ShieldAlert } from "lucide-react";

export function LoadingRows({ rows = 5 }: { rows?: number }) {
  return (
    <div className="rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] divide-y divide-[var(--border-hairline)]">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex items-center justify-between px-4 py-3">
          <div className="h-3.5 w-40 rounded bg-[var(--bg-subtle)]" />
          <div className="flex items-center gap-4">
            <div className="h-3.5 w-16 rounded bg-[var(--bg-subtle)]" />
            <div className="h-3.5 w-20 rounded bg-[var(--bg-subtle)]" />
            <div className="h-3.5 w-14 rounded bg-[var(--bg-subtle)]" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-6 py-10 text-center">
      <p className="text-[14px] font-semibold text-[var(--text-primary)]">{title}</p>
      <p className="mt-1 text-[13px] text-[var(--text-secondary)] max-w-md mx-auto">
        {description}
      </p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-4 inline-flex items-center rounded-[4px] border border-[var(--border-strong)] bg-[var(--bg-subtle)] px-3 py-1.5 text-[12.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--border-hairline)]"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}

export function ErrorBanner({
  code = "TELEMETRY_UNAVAILABLE",
  message,
  detail,
  onRetry,
}: {
  code?: string;
  message: string;
  detail?: string;
  onRetry?: () => void;
}) {
  return (
    <div className="rounded-[6px] border border-[var(--status-crit-border)] bg-[var(--status-crit-bg)] px-4 py-3 flex items-start justify-between gap-4">
      <div className="flex items-start gap-2.5">
        <ShieldAlert className="h-4 w-4 text-[var(--status-crit-text)] mt-0.5 shrink-0" />
        <div>
          <div className="flex items-center gap-2">
            <span className="font-mono text-[11px] font-semibold text-[var(--status-crit-text)]">
              {code}
            </span>
            <span className="text-[13px] font-medium text-[var(--status-crit-text)]">
              {message}
            </span>
          </div>
          {detail && (
            <p className="mt-0.5 text-[12.5px] text-[var(--text-secondary)]">{detail}</p>
          )}
        </div>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-1.5 rounded-[4px] border border-[var(--status-crit-border)] bg-[var(--bg-surface)] px-2.5 py-1 text-[12px] font-medium text-[var(--status-crit-text)] hover:bg-[var(--bg-subtle)] shrink-0"
        >
          <RefreshCw className="h-3 w-3" />
          Retry
        </button>
      )}
    </div>
  );
}

export function NeedsReviewCallout({
  reason,
  missingItems = [],
  onResolveClick,
}: {
  reason: string;
  missingItems?: string[];
  onResolveClick?: () => void;
}) {
  return (
    <div className="rounded-[6px] border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] px-4 py-3">
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-start gap-2.5">
          <AlertTriangle className="h-4 w-4 text-[var(--status-warn-text)] mt-0.5 shrink-0" />
          <div>
            <div className="flex items-center gap-2">
              <span className="font-mono text-[11px] font-semibold text-[var(--status-warn-text)]">
                NEEDS_REVIEW
              </span>
              <span className="text-[13px] font-semibold text-[var(--text-primary)]">
                Honest uncertainty — human inspection required
              </span>
            </div>
            <p className="mt-1 text-[13px] text-[var(--text-secondary)]">{reason}</p>
            {missingItems.length > 0 && (
              <ul className="mt-2 space-y-1 text-[12.5px] text-[var(--text-secondary)] list-disc list-inside font-mono">
                {missingItems.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            )}
          </div>
        </div>
        {onResolveClick && (
          <button
            type="button"
            onClick={onResolveClick}
            className="rounded-[4px] border border-[var(--status-warn-border)] bg-[var(--bg-surface)] px-2.5 py-1 text-[12px] font-medium text-[var(--status-warn-text)] hover:bg-[var(--bg-subtle)] shrink-0"
          >
            Supply Operator Input
          </button>
        )}
      </div>
    </div>
  );
}
