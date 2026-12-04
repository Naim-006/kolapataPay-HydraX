"use client";

import { AlertTriangle, RefreshCw, ShieldAlert } from "lucide-react";

export function LoadingRows({ rows = 5 }: { rows?: number }) {
  return (
    <div className="ops-glass rounded-[16px] divide-y divide-[var(--border)] overflow-hidden">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex items-center justify-between px-5 py-4">
          <div className="h-4 w-44 rounded bg-[var(--glass-strong)]" />
          <div className="flex items-center gap-4">
            <div className="h-4 w-16 rounded bg-[var(--glass-strong)]" />
            <div className="h-4 w-20 rounded bg-[var(--glass-strong)]" />
            <div className="h-4 w-14 rounded bg-[var(--glass-strong)]" />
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
    <div className="ops-card py-12 text-center">
      <p className="text-[17px] font-semibold text-[var(--text)]">{title}</p>
      <p className="mt-1.5 text-[14px] text-[var(--text-muted)] max-w-md mx-auto">
        {description}
      </p>
      {actionLabel && onAction && (
        <button type="button" onClick={onAction} className="ops-btn mt-5">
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
  retryLabel = "Retry",
}: {
  code?: string;
  message: string;
  detail?: string;
  onRetry?: () => void;
  retryLabel?: string;
}) {
  return (
    <div className="ops-glass rounded-[16px] border-[var(--danger-border)] bg-[var(--danger-bg)] px-5 py-4 flex items-start justify-between gap-4">
      <div className="flex items-start gap-3">
        <ShieldAlert className="h-5 w-5 text-[var(--danger)] mt-0.5 shrink-0" />
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-[13px] font-semibold text-[var(--danger)]">
              {code}
            </span>
            <span className="text-[15.5px] font-medium text-[var(--danger)]">
              {message}
            </span>
          </div>
          {detail && (
            <p className="mt-1 text-[14px] text-[var(--text-muted)]">{detail}</p>
          )}
        </div>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="ops-btn ops-btn-danger shrink-0"
        >
          <RefreshCw className="h-4 w-4" />
          {retryLabel}
        </button>
      )}
    </div>
  );
}

export function NeedsReviewCallout({
  reason,
  missingItems = [],
  onResolveClick,
  heading = "Honest uncertainty — human inspection required",
  resolveLabel = "Supply Operator Input",
}: {
  reason: string;
  missingItems?: string[];
  onResolveClick?: () => void;
  heading?: string;
  resolveLabel?: string;
}) {
  return (
    <div className="ops-glass rounded-[16px] border-[var(--warn-border)] bg-[var(--warn-bg)] px-5 py-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <AlertTriangle className="h-5 w-5 text-[var(--warn)] mt-0.5 shrink-0" />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-[13px] font-semibold text-[var(--warn)]">
                NEEDS_REVIEW
              </span>
              <span className="text-[15.5px] font-semibold text-[var(--text)]">
                {heading}
              </span>
            </div>
            <p className="mt-1 text-[14px] text-[var(--text-muted)]">{reason}</p>
            {missingItems.length > 0 && (
              <ul className="mt-2 space-y-1 text-[13.5px] text-[var(--text-muted)] list-disc list-inside font-mono">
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
            {resolveLabel}
          </button>
        )}
      </div>
    </div>
  );
}
