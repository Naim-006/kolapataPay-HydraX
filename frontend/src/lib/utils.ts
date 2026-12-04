import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * Formats an ISO 8601 timestamp into Bangladesh Standard Time (UTC+6).
 * Example output: "2026-12-03 02:01:00 BST"
 */
export function formatBST(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "invalid-timestamp";
  const bstMs = date.getTime() + 6 * 60 * 60 * 1000;
  const d = new Date(bstMs);
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(d.getUTCDate()).padStart(2, "0");
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const min = String(d.getUTCMinutes()).padStart(2, "0");
  const ss = String(d.getUTCSeconds()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd} ${hh}:${min}:${ss} BST`;
}

export function formatBSTTimeOnly(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "--:--:--";
  const bstMs = date.getTime() + 6 * 60 * 60 * 1000;
  const d = new Date(bstMs);
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const min = String(d.getUTCMinutes()).padStart(2, "0");
  const ss = String(d.getUTCSeconds()).padStart(2, "0");
  return `${hh}:${min}:${ss} BST`;
}

export function formatUTC(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "invalid-timestamp";
  return date.toISOString();
}
