import { z } from "zod";

export const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

export const ROLES = [
  "SRE On-Call",
  "Platform Engineer (Mesh/GitOps)",
  "Service Owner",
  "Engineering Manager",
] as const;

export type RoleName = (typeof ROLES)[number];

export const ReadyzSchema = z.object({
  status: z.string(),
  instance_id: z.string(),
  dependencies: z.record(z.object({ ok: z.boolean(), detail: z.string() })),
  adapters: z.object({
    telemetry: z.string(),
    reasoning: z.string(),
    remediation: z.string(),
  }),
  degraded_mode: z.boolean(),
  degraded_reasons: z.array(z.string()),
  checked_at_bst: z.string(),
});

export const ServiceSchema = z.object({
  id: z.string(),
  owner: z.string(),
  edge_path: z.boolean(),
  measured_at: z.string(),
  objective: z.number(),
  window_days: z.number(),
});

export const ServicesResponseSchema = z.object({
  edge_path: z.array(z.unknown()),
  services: z.array(ServiceSchema),
});

export type ReadyzData = z.infer<typeof ReadyzSchema>;
export type ServiceInfo = z.infer<typeof ServiceSchema>;

export async function fetchReadyz(): Promise<ReadyzData | null> {
  try {
    const res = await fetch(`${API_BASE}/readyz`, { cache: "no-store" });
    const json = await res.json();
    return ReadyzSchema.parse(json);
  } catch {
    return null;
  }
}

export async function fetchServices(): Promise<ServiceInfo[]> {
  try {
    const res = await fetch(`${API_BASE}/services`, { cache: "no-store" });
    if (!res.ok) return [];
    const parsed = ServicesResponseSchema.parse(await res.json());
    return parsed.services;
  } catch {
    return [];
  }
}

export function formatBstTime(isoString: string): string {
  try {
    const d = new Date(isoString);
    return new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Dhaka",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    }).format(d) + " BST (+06:00)";
  } catch {
    return isoString;
  }
}
