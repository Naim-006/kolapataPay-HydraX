import { z } from "zod";

export const RoleSchema = z.enum([
  "SRE On-Call",
  "Platform Engineer",
  "Service Owner",
  "Eng Manager",
]);
export type Role = z.infer<typeof RoleSchema>;

export const AutonomyLevelSchema = z.enum(["L0", "L1", "L2", "L3"]);
export type AutonomyLevel = z.infer<typeof AutonomyLevelSchema>;

export const EvidenceKindSchema = z.enum([
  "implemented",
  "simulated",
  "measured",
  "proposed",
  "fixture data",
]);
export type EvidenceKind = z.infer<typeof EvidenceKindSchema>;

export const IncidentStatusSchema = z.enum([
  "DETECTED",
  "ATTRIBUTING",
  "ATTRIBUTED",
  "NEEDS_REVIEW",
  "PLANNING",
  "AWAITING_APPROVAL",
  "EXECUTING",
  "VERIFYING",
  "RESOLVED",
  "ESCALATED",
]);
export type IncidentStatus = z.infer<typeof IncidentStatusSchema>;

export const SeveritySchema = z.enum([
  "SEV-1",
  "SEV-2",
  "SEV-3",
  "UNATTRIBUTED",
]);
export type Severity = z.infer<typeof SeveritySchema>;

export const ViewModeSchema = z.enum([
  "ready",
  "loading",
  "empty",
  "error",
  "degraded",
  "needs_review",
]);
export type ViewMode = z.infer<typeof ViewModeSchema>;

export const BurnTierSchema = z.object({
  tier: z.number().int().min(1).max(4),
  label: z.string(),
  longWindow: z.string(),
  shortWindow: z.string(),
  threshold: z.number(),
  longBurn: z.number(),
  shortBurn: z.number(),
  firing: z.boolean(),
});
export type BurnTier = z.infer<typeof BurnTierSchema>;

export const ExclusionBreakdownSchema = z.object({
  rule: z.string(),
  removedCount: z.number().int().nonnegative(),
  sliWithoutExclusion: z.number(),
  reason: z.string(),
});
export type ExclusionBreakdown = z.infer<typeof ExclusionBreakdownSchema>;

export const ServiceSLOStatusSchema = z.object({
  id: z.string(),
  name: z.string(),
  team: z.string(),
  onEdgePath: z.boolean(),
  objective: z.number(),
  sli: z.number().nullable(),
  rawErrorRate: z.number(),
  userVisibleErrorRate: z.number().nullable(),
  internalErrorRate: z.number(),
  retryAmplification: z.number(),
  budgetRemainingPct: z.number(),
  budgetConsumedPct: z.number(),
  burnRate1h: z.number().nullable(),
  burnRate5m: z.number().nullable(),
  firingTier: z.number().nullable(),
  requestsTotal: z.number(),
  requestsUserVisible: z.number(),
  exclusions: z.array(ExclusionBreakdownSchema),
  note: z.string().optional(),
  provenance: EvidenceKindSchema,
});
export type ServiceSLOStatus = z.infer<typeof ServiceSLOStatusSchema>;

export const SafetyGuardVerdictSchema = z.object({
  guard: z.string(),
  passed: z.boolean(),
  reason: z.string(),
  detail: z.string().optional(),
});
export type SafetyGuardVerdict = z.infer<typeof SafetyGuardVerdictSchema>;

export const RecoveryActionSchema = z.object({
  id: z.string(),
  ladderLevel: z.enum([
    "retry_with_backoff",
    "refresh",
    "circuit_break",
    "fall_back",
    "roll_back",
    "quarantine",
    "escalate",
  ]),
  title: z.string(),
  target: z.string(),
  idempotencyClass: z.enum(["idempotent", "non-idempotent", "irreversible"]),
  idempotencyKey: z.string(),
  reversibility: z.string(),
  blastRadius: z.string(),
  requiresApproval: z.boolean(),
  approvalState: z.enum(["pending", "approved", "rejected", "refused", "auto_eligible"]),
  executionState: z.enum(["not_run", "dry_run_ok", "executed", "replayed_suppressed", "refused"]),
  guards: z.array(SafetyGuardVerdictSchema),
  provenance: EvidenceKindSchema,
});
export type RecoveryAction = z.infer<typeof RecoveryActionSchema>;

export const EvidenceItemSchema = z.object({
  id: z.string(),
  signal: z.enum(["metric", "log", "trace", "change"]),
  source: z.string(),
  query: z.string().optional(),
  timestamp: z.string(),
  summary: z.string(),
  rawSnippet: z.string(),
  available: z.boolean(),
  joinStatus: z.enum(["joined", "orphan_client_span", "gap", "untrusted_flagged"]),
});
export type EvidenceItem = z.infer<typeof EvidenceItemSchema>;

export const AuditEventSchema = z.object({
  id: z.string(),
  timestamp: z.string(),
  eventType: z.string(),
  actor: z.string(),
  role: z.string(),
  note: z.string(),
  beforeAfter: z.string().optional(),
});
export type AuditEvent = z.infer<typeof AuditEventSchema>;

export const TrajectoryStepSchema = z.object({
  step: z.number(),
  timestamp: z.string(),
  phase: z.enum(["Observe", "Plan", "Act", "Reflect", "Guardrail"]),
  tool: z.string(),
  argumentsSummary: z.string(),
  resultSummary: z.string(),
  guardrailDecision: z.enum(["ALLOW", "DENY", "FLAGGED_UNTRUSTED", "FALLBACK"]),
  durationMs: z.number(),
  tokens: z.number(),
});
export type TrajectoryStep = z.infer<typeof TrajectoryStepSchema>;

export const IncidentSchema = z.object({
  id: z.string(),
  scenarioCode: z.string(),
  title: z.string(),
  service: z.string(),
  severity: SeveritySchema,
  severityReason: z.string(),
  status: IncidentStatusSchema,
  autonomyLevel: AutonomyLevelSchema,
  createdAt: z.string(),
  updatedAt: z.string(),
  userVisibleErrorRate: z.number().nullable(),
  internalErrorRate: z.number(),
  retryAmplification: z.number(),
  blastRadiusServices: z.array(z.string()),
  blastRadiusRoutes: z.array(z.string()),
  budgetConsumedPct: z.number(),
  needsReviewReason: z.string().nullable(),
  attribution: z.object({
    status: z.enum(["attributed", "declined", "pending"]),
    objectKind: z.string().nullable(),
    objectName: z.string().nullable(),
    field: z.string().nullable(),
    previousValue: z.string().nullable(),
    currentValue: z.string().nullable(),
    changeEventId: z.string().nullable(),
    commitSha: z.string().nullable(),
    author: z.string().nullable(),
    committedAt: z.string().nullable(),
    commitMessage: z.string().nullable(),
    isEmergency: z.boolean(),
    mechanism: z.string(),
    narrative: z.string(),
    unknowns: z.array(z.string()),
    ruledOut: z.array(z.string()),
    provenance: EvidenceKindSchema,
  }),
  verification: z.object({
    causeRemoved: z.boolean(),
    causeRemovedAt: z.string().nullable(),
    symptomResolved: z.boolean(),
    symptomResolvedAt: z.string().nullable(),
    holdPeriodSeconds: z.number(),
    holdElapsedSeconds: z.number(),
    note: z.string(),
  }),
  evidence: z.array(EvidenceItemSchema),
  plan: z.array(RecoveryActionSchema),
  trajectory: z.array(TrajectoryStepSchema),
  audit: z.array(AuditEventSchema),
  provenance: EvidenceKindSchema,
});
export type Incident = z.infer<typeof IncidentSchema>;
