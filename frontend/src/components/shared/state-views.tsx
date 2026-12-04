"use client";

import { AlertTriangle, RefreshCw, ShieldAlert } from "lucide-react";

export function LoadingRows({ rows = 5 }: { rows?: number }) {
  return (
    <div className="rounded-[12px] border border-[var(--border)] bg-[var(--surface)] divide-y divide-[var(--border)]">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex items-center justify-between px-4 py-3.5">
          <div className="h-3.5 w-40 rounded bg-[var(--surface-2)]" />
          <div className="flex items-center gap-4">
            <div className="h-3.5 w-16 rounded bg-[var(--surface-2)]" />
            <div className="h-3.5 w-20 rounded bg-[var(--surface-2)]" />
            <div className="h-3.5 w-14 rounded bg-[var(--surface-2)]" />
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
    <div className="ops-card py-10 text-center">
      <p className="text-[14px] font-semibold text-[var(--text)]">{title}</p>
      <p className="mt-1 text-[13px] text-[var(--text-muted)] max-w-md mx-auto">
        {description}
      </p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="ops-btn mt-4"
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
    <div className="rounded-[12px] border border-[var(--danger-border)] bg-[var(--danger-bg)] px-4 py-3.5 flex items-start justify-between gap-4">
      <div className="flex items-start gap-2.5">
        <ShieldAlert className="h-4 w-4 text-[var(--danger)] mt-0.5 shrink-0" />
        <div>
          <div className="flex items-center gap-2">
            <span className="font-mono text-[12px] font-semibold text-[var(--danger)]">
              {code}
            </span>
            <span className="text-[13.5px] font-medium text-[var(--danger)]">
              {message}
            </span>
          </div>
          {detail && (
            <p className="mt-0.5 text-[12.5px] text-[var(--text-muted)]">{detail}</p>
          )}
        </div>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="ops-btn ops-btn-danger shrink-0"
        >
          <RefreshCw className="h-3.5 w-3.5" />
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
    <div className="rounded-[12px] border border-[var(--warn-border)] bg-[var(--warn-bg)] px-4 py-3.5">
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-start gap-2.5">
          <AlertTriangle className="h-4 w-4 text-[var(--warn)] mt-0.5 shrink-0" />
          <div>
            <div className="flex items-center gap-2">
              <span className="font-mono text-[12px] font-semibold text-[var(--warn)]">
                NEEDS_REVIEW
              </span>
              <span className="text-[13.5px] font-semibold text-[var(--text)]">
                Honest uncertainty — human inspection required
              </span>
            </div>
            <p className="mt-1 text-[13px] text-[var(--text-muted)]">{reason}</p>
            {missingItems.length > 0 && (
              <ul className="mt-2 space-y-1 text-[12.5px] text-[var(--text-muted)] list-disc list-inside font-mono">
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
            className="ops-btn shrink-0 border-[var(--warn-border)] text-[var(--warn)]"
          >
            Supply Operator Input
          </button>
        )}
      </div>
    </div>
  );
}
