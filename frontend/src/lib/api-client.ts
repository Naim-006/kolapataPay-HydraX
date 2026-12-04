import type {
  AuditEvent,
  AutonomyLevel,
  BurnTier,
  EvidenceItem,
  Incident,
  IncidentStatus,
  RecoveryAction,
  Role,
  SafetyGuardVerdict,
  ServiceSLOStatus,
  Severity,
  TrajectoryStep,
} from "./schemas";

export interface AuthUser {
  id: string;
  email: string;
  display_name: string;
  role: string;
  uiRole: Role;
  permissions?: string[];
}

export class ApiError extends Error {
  status: number;
  code: string;
  detail: string;

  constructor(status: number, code: string, message: string, detail = "") {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.detail = detail;
  }
}

export function getApiBaseUrl(): string {
  if (process.env.NEXT_PUBLIC_API_URL) {
    return process.env.NEXT_PUBLIC_API_URL.replace(/\/+$/, "");
  }
  if (typeof window !== "undefined") {
    return `${window.location.protocol}//${window.location.hostname}:8000`;
  }
  return "http://localhost:8000";
}

export function normalizeRoleForUi(backendRole: string): Role {
  const lower = backendRole.trim().toLowerCase();
  if (lower.includes("platform")) return "Platform Engineer";
  if (lower.includes("manager")) return "Eng Manager";
  if (lower.includes("owner")) return "Service Owner";
  return "SRE On-Call";
}

const SESSION_HINT_KEY = "chabagan_has_session";

export function hasSessionHint(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(SESSION_HINT_KEY) === "1";
  } catch {
    return false;
  }
}

export function setSessionHint(active: boolean): void {
  if (typeof window === "undefined") return;
  try {
    if (active) {
      window.localStorage.setItem(SESSION_HINT_KEY, "1");
    } else {
      window.localStorage.removeItem(SESSION_HINT_KEY);
    }
  } catch {
    // Ignore storage restriction
  }
}

function formatEvidenceSummary(summary: unknown): string {
  if (typeof summary === "string") return summary;
  if (!summary || typeof summary !== "object") return String(summary ?? "");
  const obj = summary as Record<string, unknown>;
  if (typeof obj.message === "string" && obj.message) return obj.message;
  if (typeof obj.msg === "string" && obj.msg) return obj.msg;
  if (typeof obj.name === "string" && obj.value !== undefined) {
    return `${obj.name} = ${String(obj.value)}`;
  }
  if (typeof obj.span_name === "string" || typeof obj.operation === "string") {
    const svc = obj.service ? `[${String(obj.service)}] ` : "";
    const op = String(obj.span_name || obj.operation);
    const kind = obj.span_kind ? ` (${String(obj.span_kind)})` : "";
    const status = obj.status ? ` status=${String(obj.status)}` : "";
    return `${svc}${op}${kind}${status}`;
  }
  return Object.entries(obj)
    .map(([k, v]) => `${k}: ${typeof v === "object" ? JSON.stringify(v) : String(v)}`)
    .join(" · ");
}

async function apiFetch<T>(
  path: string,
  init: RequestInit = {},
  { retryRefresh = true }: { retryRefresh?: boolean } = {}
): Promise<T> {
  const base = getApiBaseUrl();
  const headers = new Headers(init.headers);
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const res = await fetch(`${base}${path}`, {
    ...init,
    headers,
    credentials: "include",
  });

  if (
    res.status === 401 &&
    retryRefresh &&
    !path.startsWith("/auth/login") &&
    !path.startsWith("/auth/signup") &&
    !path.startsWith("/auth/refresh")
  ) {
    const refRes = await fetch(`${base}/auth/refresh`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
      credentials: "include",
    });
    if (refRes.ok) {
      setSessionHint(true);
      return apiFetch<T>(path, init, { retryRefresh: false });
    }
    setSessionHint(false);
  }

  const text = await res.text();
  let parsed: Record<string, unknown> = {};
  if (text) {
    try {
      parsed = JSON.parse(text) as Record<string, unknown>;
    } catch {
      parsed = { raw: text };
    }
  }

  if (!res.ok) {
    const code = String(parsed.error || parsed.code || `HTTP_${res.status}`);
    const message = String(
      parsed.message || parsed.detail || res.statusText || "Request failed"
    );
    const detail = parsed.detail ? String(parsed.detail) : "";
    throw new ApiError(res.status, code, message, detail);
  }

  return parsed as T;
}

export async function loginRequest(email: string, password: string): Promise<AuthUser> {
  const data = await apiFetch<{ user: Omit<AuthUser, "uiRole"> }>("/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
  setSessionHint(true);
  return { ...data.user, uiRole: normalizeRoleForUi(data.user.role) };
}

export async function signupRequest(payload: {
  email: string;
  display_name: string;
  password: string;
  role?: string;
}): Promise<AuthUser> {
  const data = await apiFetch<{ user: Omit<AuthUser, "uiRole"> }>("/auth/signup", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  setSessionHint(true);
  return { ...data.user, uiRole: normalizeRoleForUi(data.user.role) };
}

export async function logoutRequest(): Promise<void> {
  setSessionHint(false);
  await apiFetch("/auth/logout", { method: "POST", body: "{}" });
}

export async function getMeRequest(): Promise<AuthUser> {
  const data = await apiFetch<Omit<AuthUser, "uiRole">>("/auth/me");
  return { ...data, uiRole: normalizeRoleForUi(data.role) };
}

export async function getGoogleOAuthStatusRequest(): Promise<{
  configured: boolean;
  redirect_uri: string;
}> {
  return apiFetch("/auth/google/status");
}

export function getGoogleOAuthLoginUrl(role: string): string {
  const base = getApiBaseUrl();
  return `${base}/auth/google/login?role=${encodeURIComponent(role)}`;
}

export async function listIncidentsRequest(): Promise<{
  count: number;
  incidents: Record<string, unknown>[];
}> {
  return apiFetch("/incidents");
}

export async function getIncidentDetailRequest(
  id: string
): Promise<Record<string, unknown>> {
  return apiFetch(`/incidents/${encodeURIComponent(id)}`);
}

export async function runScenarioRequest(
  scenarioId: string,
  opts: { variant?: string | null; corrected?: boolean; telemetry_mode?: "fixture" | "live" } = {}
): Promise<Record<string, unknown>> {
  return apiFetch(`/scenarios/${encodeURIComponent(scenarioId)}/run`, {
    method: "POST",
    body: JSON.stringify({
      variant: opts.variant ?? null,
      corrected: opts.corrected ?? true,
      telemetry_mode: opts.telemetry_mode ?? "fixture",
    }),
  });
}

export async function ingestTelemetryRequest(payload: {
  mode: "live" | "fixture" | "auto";
  service: string;
  title?: string;
  window_minutes?: number;
  scenario_id?: string | null;
  variant?: string | null;
  fallback_to_fixture?: boolean;
  raw_logs?: unknown[];
  raw_metrics?: Record<string, unknown>[];
  raw_spans?: Record<string, unknown>[];
  raw_changes?: Record<string, unknown>[];
}): Promise<Record<string, unknown>> {
  return apiFetch("/telemetry/ingest", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function recomputeSloRequest(payload: {
  service: string;
  objective?: number;
  window_days?: number;
  incident_id?: string;
}): Promise<Record<string, unknown>> {
  return apiFetch("/slo/recompute", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function updateSloConfigRequest(payload: {
  service: string;
  objective?: number;
  window_days?: number;
  incident_id?: string;
}): Promise<Record<string, unknown>> {
  return apiFetch("/slo/config", {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export async function runCustomScenarioRequest(payload: {
  title: string;
  service: string;
  error_rate: number;
  total_requests?: number;
  response_flags: string;
  log_message: string;
  changed_object?: string;
  changed_field?: string;
  previous_value?: string;
  new_value?: string;
  author?: string;
  is_emergency?: boolean;
}): Promise<Record<string, unknown>> {
  return apiFetch("/scenarios/custom", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function createPlanRequest(
  incidentId: string,
  payload: {
    ladder_step: string;
    action_type: string;
    target: string;
    parameters?: Record<string, unknown>;
    idempotency_key: string;
  }
): Promise<Record<string, unknown>> {
  return apiFetch(`/incidents/${encodeURIComponent(incidentId)}/plans`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function runAgentRequest(
  incidentId: string,
  payload: {
    reasoning_mode?: "llm" | "rules" | "fault";
    telemetry_mode?: "fixture" | "live";
    fault_id?: string | null;
    service?: string;
  } = {}
): Promise<Record<string, unknown>> {
  return apiFetch(`/incidents/${encodeURIComponent(incidentId)}/agent/run`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function getTrajectoryRequest(
  incidentId: string
): Promise<Record<string, unknown>> {
  return apiFetch(`/incidents/${encodeURIComponent(incidentId)}/trajectory`);
}

export async function decideAttributionRequest(
  incidentId: string,
  payload: {
    action: "confirm" | "correct" | "decline";
    reason: string;
    corrected_claim?: Record<string, unknown>;
  }
): Promise<Record<string, unknown>> {
  return apiFetch(`/incidents/${encodeURIComponent(incidentId)}/attribution`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function approveActionRequest(
  incidentId: string,
  payload: { action_id?: string; decision: "approve" | "reject" | "escalate"; reason: string }
): Promise<Record<string, unknown>> {
  return apiFetch(`/incidents/${encodeURIComponent(incidentId)}/approvals`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function executeActionRequest(
  incidentId: string,
  payload: { action_id?: string; idempotency_key: string; dry_run?: boolean }
): Promise<Record<string, unknown>> {
  return apiFetch(`/incidents/${encodeURIComponent(incidentId)}/actions`, {
    method: "POST",
    body: JSON.stringify({ dry_run: false, ...payload }),
  });
}

export async function verifyRecoveryRequest(
  incidentId: string,
  payload: {
    post_action_error_rate: number;
    post_action_retry_ratio?: number;
    hold_elapsed_seconds?: number;
  }
): Promise<Record<string, unknown>> {
  return apiFetch(`/incidents/${encodeURIComponent(incidentId)}/verification`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function closeIncidentRequest(
  incidentId: string,
  payload: { summary: string; budget_consumed_pct?: number }
): Promise<Record<string, unknown>> {
  return apiFetch(`/incidents/${encodeURIComponent(incidentId)}/closure`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function generatePirRequest(
  incidentId: string
): Promise<Record<string, unknown>> {
  return apiFetch(`/incidents/${encodeURIComponent(incidentId)}/pir`, {
    method: "POST",
    body: "{}",
  });
}

export async function toggleKillSwitchRequest(
  active: boolean,
  reason = "Operator toggled global kill switch"
): Promise<Record<string, unknown>> {
  return apiFetch("/agent/kill-switch", {
    method: "POST",
    body: JSON.stringify({ active, reason }),
  });
}

export async function updateAutonomyRequest(payload: {
  incident_id?: string | null;
  autonomy_level: AutonomyLevel;
}): Promise<Record<string, unknown>> {
  return apiFetch("/agent/autonomy", {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export async function updateBudgetsRequest(payload: {
  max_agent_steps: number;
  max_tool_calls: number;
  max_tokens?: number;
  max_wall_clock_seconds?: number;
  max_identical_plans?: number;
  max_actions_per_hour: number;
}): Promise<Record<string, unknown>> {
  return apiFetch("/policy/budgets", {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export async function getCalibrationRequest(): Promise<Record<string, unknown>> {
  return apiFetch("/learning/calibration");
}

export async function listCorrectionsRequest(): Promise<Record<string, unknown>> {
  return apiFetch("/learning/corrections");
}

export async function listPirsRequest(): Promise<Record<string, unknown>> {
  return apiFetch("/learning/pirs");
}

export async function listGitOpsConfigsRequest(): Promise<Record<string, unknown>> {
  return apiFetch("/gitops/configs");
}

export async function getPlatformHealthRequest(): Promise<Record<string, unknown>> {
  return apiFetch("/platform/health");
}

export async function getReadyzRequest(): Promise<Record<string, unknown>> {
  return apiFetch("/readyz");
}

export async function getPlatformAlertsRequest(): Promise<Record<string, unknown>> {
  return apiFetch("/platform/alerts");
}

export async function getSloServicesRequest(): Promise<Record<string, unknown>> {
  return apiFetch("/slo/services");
}

export async function getAgentPolicyRequest(): Promise<Record<string, unknown>> {
  return apiFetch("/agent/policy");
}

export function mapSloServicesToUi(raw: Record<string, unknown>): {
  services: ServiceSLOStatus[];
  burnTiers: BurnTier[];
} {
  const rows = Array.isArray(raw.services)
    ? (raw.services as Record<string, unknown>[])
    : [];
  const rawTiers = Array.isArray(raw.burn_tiers)
    ? (raw.burn_tiers as Record<string, unknown>[])
    : [];

  const services: ServiceSLOStatus[] = rows.map((r) => {
    const id = String(r.service || "");
    const onEdge = Boolean(r.on_edge_path);
    const obj = Number(r.objective ?? 0.999);
    const sli = Number(r.sli ?? 1.0);
    const budgetRem = Number(r.budget_remaining_pct ?? 100.0);
    const burn1h = Number(r.burn_rate_1h ?? 0.0);
    const burn5m = Number(r.burn_rate_5m ?? 0.0);
    const openCnt = Number(r.open_incidents ?? 0);
    return {
      id,
      name: id,
      team: onEdge ? "Kolapata Edge Mesh" : "Internal Async Pool",
      onEdgePath: onEdge,
      objective: obj,
      sli: onEdge ? sli : null,
      rawErrorRate: Math.max(0, 1 - sli),
      userVisibleErrorRate: onEdge ? Math.max(0, 1 - sli) : null,
      internalErrorRate: onEdge ? 0 : Math.max(0, 1 - sli),
      retryAmplification: 1.0,
      budgetRemainingPct: budgetRem,
      budgetConsumedPct: Math.max(0, 100 - budgetRem),
      burnRate1h: onEdge ? burn1h : null,
      burnRate5m: onEdge ? burn5m : null,
      firingTier: openCnt > 0 && burn5m >= 14.4 ? 1 : openCnt > 0 && burn5m >= 6 ? 2 : null,
      requestsTotal: 0,
      requestsUserVisible: 0,
      exclusions: [],
      note:
        openCnt > 0
          ? `${openCnt} active incident(s) in PostgreSQL · measured at ${String(r.measured_at || id)}`
          : `Measured at ${String(r.measured_at || id)}`,
      provenance: "measured",
    };
  });

  const maxBurn5m = services.reduce((m, s) => Math.max(m, s.burnRate5m ?? 0), 0);
  const maxBurn1h = services.reduce((m, s) => Math.max(m, s.burnRate1h ?? 0), 0);

  const burnTiers: BurnTier[] = rawTiers.map((t, idx) => {
    const tierNum = Number(t.tier ?? idx + 1);
    const threshold = Number(t.threshold ?? 14.4);
    const longW = String(t.long_window || "1h");
    const shortW = String(t.short_window || "5m");
    return {
      tier: tierNum,
      label: String(t.label || `Tier ${tierNum}`),
      longWindow: longW,
      shortWindow: shortW,
      threshold,
      longBurn: maxBurn1h,
      shortBurn: maxBurn5m,
      firing: maxBurn1h >= threshold && maxBurn5m >= threshold,
    };
  });

  return { services, burnTiers };
}

function asSignal(s: unknown): EvidenceItem["signal"] {
  const val = String(s || "metric").toLowerCase();
  if (val === "log" || val === "trace" || val === "change") return val;
  return "metric";
}

function asLadderLevel(s: unknown): RecoveryAction["ladderLevel"] {
  const allowed: RecoveryAction["ladderLevel"][] = [
    "retry_with_backoff",
    "refresh",
    "circuit_break",
    "fall_back",
    "roll_back",
    "quarantine",
    "escalate",
  ];
  const val = String(s || "roll_back");
  return allowed.includes(val as RecoveryAction["ladderLevel"])
    ? (val as RecoveryAction["ladderLevel"])
    : "roll_back";
}

export function mapTrajectorySteps(rawSteps: Record<string, unknown>[]): TrajectoryStep[] {
  return rawSteps.map((st, idx) => {
    const phaseRaw = String(st.phase || "OBSERVE").toUpperCase();
    const phase: TrajectoryStep["phase"] =
      phaseRaw === "PLAN"
        ? "Plan"
        : phaseRaw === "ACT"
        ? "Act"
        : phaseRaw === "REFLECT"
        ? "Reflect"
        : "Observe";

    const verdicts = Array.isArray(st.guardrail_verdicts)
      ? (st.guardrail_verdicts as Record<string, unknown>[])
      : [];
    const failed = verdicts.some((v) => v.passed === false);
    const flagged = verdicts.some((v) =>
      String(v.code || "").includes("INJECTION") || String(v.code || "").includes("TAINT")
    );
    const degraded = verdicts.some((v) =>
      String(v.code || "").includes("FALLBACK") || String(v.code || "").includes("DEGRADED")
    );
    const guardrailDecision: TrajectoryStep["guardrailDecision"] = flagged
      ? "FLAGGED_UNTRUSTED"
      : degraded
      ? "FALLBACK"
      : failed
      ? "DENY"
      : "ALLOW";
    const guardrailDetails = verdicts
      .map((v) => `${String(v.layer || "guard")}:${String(v.code || "")} — ${String(v.reason || "")}`)
      .filter(Boolean);

    return {
      step: Number(st.step_index ?? idx) + 1,
      timestamp: String(st.created_at || new Date().toISOString()),
      phase,
      tool: String(st.tool || st.tool_name || phase.toLowerCase()),
      argumentsSummary: JSON.stringify(st.args || st.tool_args || {}),
      resultSummary: String(
        st.reasoning_summary ||
          JSON.stringify(st.result || st.tool_result || {})
      ),
      guardrailDecision,
      guardrailDetails,
      durationMs: Number(st.duration_ms ?? 0),
      tokens: Number(st.tokens ?? 0),
    };
  });
}

export function mapBackendIncidentToUi(
  raw: Record<string, unknown>,
  trajectorySteps: TrajectoryStep[] = []
): Incident {
  const sloEv = (raw.slo_evaluation as Record<string, unknown> | null) || null;
  const attr = (raw.attribution as Record<string, unknown> | null) || null;
  const blast = (raw.blast_radius as Record<string, unknown> | null) || {};
  const evidenceRaw = Array.isArray(raw.evidence)
    ? (raw.evidence as Record<string, unknown>[])
    : [];
  const changesRaw = Array.isArray(raw.changes)
    ? (raw.changes as Record<string, unknown>[])
    : [];
  const plansRaw = Array.isArray(raw.plans)
    ? (raw.plans as Record<string, unknown>[])
    : [];
  const actionsRaw = Array.isArray(raw.actions)
    ? (raw.actions as Record<string, unknown>[])
    : [];
  const eventsRaw = Array.isArray(raw.audit_events)
    ? (raw.audit_events as Record<string, unknown>[])
    : [];

  const planById = new Map(plansRaw.map((p) => [String(p.id), p]));

  const primaryChange = changesRaw[0] || null;
  const userVisibleErrRatio = sloEv?.user_visible_sli != null
    ? Number(((1 - Number(sloEv.user_visible_sli)) * 100).toFixed(2))
    : null;
  const rawTotal = Number(sloEv?.raw_total ?? 0);
  const rawErrors = Number(sloEv?.raw_errors ?? 0);
  const rawErrPct = rawTotal > 0 ? Number(((rawErrors / rawTotal) * 100).toFixed(2)) : 0;

  const actions: RecoveryAction[] = actionsRaw.map((a) => {
    const plan = planById.get(String(a.plan_id)) || {};
    const verdictsRaw = Array.isArray(plan.safety_verdicts)
      ? (plan.safety_verdicts as Record<string, unknown>[])
      : [];
    const guards: SafetyGuardVerdict[] = verdictsRaw.map((v) => ({
      guard: String(v.guard || "safety_guard"),
      passed: Boolean(v.passed),
      reason: String(v.reason || ""),
      detail: v.details ? JSON.stringify(v.details) : undefined,
    }));

    const ap = String(a.approval_status || "PENDING").toUpperCase();
    const ex = String(a.execution_status || "PENDING").toUpperCase();
    const approvalState: RecoveryAction["approvalState"] =
      ap === "APPROVED"
        ? "approved"
        : ap === "REJECTED"
        ? "rejected"
        : plan.blocked_by_guard
        ? "refused"
        : "pending";
    const executionState: RecoveryAction["executionState"] =
      ex === "EXECUTED" || ex === "SUCCEEDED"
        ? "executed"
        : ex === "REPLAYED"
        ? "replayed_suppressed"
        : ex === "REFUSED" || ex === "BLOCKED"
        ? "refused"
        : ex === "DRY_RUN_OK"
        ? "dry_run_ok"
        : "not_run";

    const resPayload = (a.result_payload as Record<string, unknown> | undefined) || {};
    const sagaState = (a.saga_state as Record<string, unknown> | undefined) || {};
    const rawRevertPr =
      (resPayload.revert_pr as Record<string, unknown> | undefined) ||
      (sagaState.revert_pr as Record<string, unknown> | undefined) ||
      null;
    const revertPr = rawRevertPr
      ? {
          prRef: String(rawRevertPr.pr_ref || sagaState.pr_ref || "PR-revert"),
          target: String(rawRevertPr.target || a.target || ""),
          objectKind: String(rawRevertPr.object_kind || "DestinationRule"),
          objectName: String(rawRevertPr.object_name || a.target || ""),
          fieldPath: String(rawRevertPr.field_path || ""),
          fromValue: String(rawRevertPr.from_value ?? ""),
          toValue: String(rawRevertPr.to_value ?? ""),
          revertedCommitSha: rawRevertPr.reverted_commit_sha
            ? String(rawRevertPr.reverted_commit_sha)
            : null,
          revertCommitSha: String(
            rawRevertPr.revert_commit_sha || resPayload.revert_commit_sha || ""
          ),
          repoPath: String(rawRevertPr.repo_path || "infra/mesh/manifest.yaml"),
          diffUnified: String(rawRevertPr.diff_unified || resPayload.diff_unified || ""),
          restoredYaml: rawRevertPr.restored_yaml ? String(rawRevertPr.restored_yaml) : undefined,
        }
      : null;

    const rawSagaSteps = Array.isArray(sagaState.steps)
      ? (sagaState.steps as Record<string, unknown>[])
      : Array.isArray(resPayload.steps)
      ? (resPayload.steps as Record<string, unknown>[])
      : [];

    return {
      id: String(a.id),
      ladderLevel: asLadderLevel(plan.ladder_step || a.action_type),
      title: `${String(a.action_type)} -> ${String(a.target)}`,
      target: String(a.target),
      idempotencyClass: "idempotent",
      idempotencyKey: String(a.idempotency_key || a.id),
      reversibility: "Reversible via compensating revert PR",
      blastRadius: `${String(raw.service || "payments-api")} upstream`,
      requiresApproval: true,
      approvalState,
      executionState,
      guards,
      revertPr,
      sagaStatus: sagaState.saga_status
        ? String(sagaState.saga_status)
        : resPayload.saga_status
        ? String(resPayload.saga_status)
        : null,
      sagaSteps: rawSagaSteps.map((s) => ({
        step: String(s.step || ""),
        status: String(s.status || ""),
        detail: String(s.detail || ""),
      })),
      parameters: (a.parameters as Record<string, unknown> | undefined) || {},
      provenance: "measured",
    };
  });

  const evidence: EvidenceItem[] = [
    ...evidenceRaw.map((e) => ({
      id: String(e.evidence_ref || e.id),
      signal: asSignal(e.signal_type),
      source: String((e.labels as Record<string, unknown> | undefined)?.source || "telemetry-store"),
      timestamp: String(e.collected_at_bst || raw.opened_at_bst || ""),
      summary: formatEvidenceSummary(e.summary),
      rawSnippet: JSON.stringify(e.labels || {}),
      available: true,
      joinStatus: e.is_tainted
        ? ("untrusted_flagged" as const)
        : ("joined" as const),
    })),
    ...changesRaw.map((c) => ({
      id: String(c.change_ref || c.id),
      signal: "change" as const,
      source: String(c.source || "git"),
      timestamp: String(c.committed_at_bst || ""),
      summary: `${String(c.object_kind || "")}/${String(c.object_name || "")} · ${String(
        c.field || ""
      )}: ${String(c.previous_value ?? "")} -> ${String(c.current_value ?? "")}`,
      rawSnippet: `author=${String(c.author || "unknown")} sha=${String(
        c.commit_sha || ""
      )} emergency=${Boolean(c.is_emergency)}`,
      available: true,
      joinStatus: "joined" as const,
    })),
  ];

  const audit: AuditEvent[] = eventsRaw.map((ev) => ({
    id: String(ev.id),
    timestamp: String(ev.occurred_at_bst || ""),
    eventType: String(ev.event_type || ""),
    actor: String(ev.actor || "system"),
    role: String(ev.actor_role || "SRE On-Call"),
    note: JSON.stringify(ev.payload || {}),
  }));

  const statusVal = String(raw.status || "DETECTED") as IncidentStatus;
  const sevVal = String(raw.severity || "UNATTRIBUTED") as Severity;
  const autoVal = String(raw.autonomy_level || "L1") as AutonomyLevel;

  const gitopsRepoRaw = Array.isArray(raw.gitops_repo_state)
    ? (raw.gitops_repo_state as Record<string, unknown>[])
    : [];
  const rawPir = (raw.pir as Record<string, unknown> | null) || null;
  const ctxMeta = (blast.context as Record<string, unknown> | undefined) || {};
  const taintedFlag =
    Boolean(raw.tainted_inputs) ||
    evidence.some((e) => e.joinStatus === "untrusted_flagged") ||
    eventsRaw.some((ev) => String(ev.event_type) === "prompt_injection_detected");
  const degradedFlag = Boolean(raw.degraded_mode ?? ctxMeta.degraded_mode);
  const degradedReasonsRaw = Array.isArray(raw.degraded_reasons)
    ? (raw.degraded_reasons as string[])
    : Array.isArray(ctxMeta.degraded_reasons)
    ? (ctxMeta.degraded_reasons as string[])
    : [];

  return {
    id: String(raw.id),
    scenarioCode: String(raw.scenario_ref || "LIVE"),
    title: String(raw.title || raw.incident_key || "Live Incident"),
    service: String(raw.service || "payments-api"),
    severity: sevVal,
    severityReason: String(
      blast.severity_reason ||
        `Evaluated from PostgreSQL store (status=${statusVal})`
    ).replace(", tier=None)", ")"),
    status: statusVal,
    autonomyLevel: autoVal,
    createdAt: String(raw.opened_at_bst || raw.opened_at_utc || ""),
    updatedAt: String(raw.closed_at_bst || raw.opened_at_bst || ""),
    userVisibleErrorRate: userVisibleErrRatio,
    internalErrorRate: rawErrPct,
    retryAmplification: Number(blast.retry_amplification ?? 1),
    blastRadiusServices: Array.isArray(blast.affected_services)
      ? (blast.affected_services as string[])
      : [String(raw.service || "payments-api")],
    blastRadiusRoutes: Array.isArray(blast.affected_routes)
      ? (blast.affected_routes as string[])
      : [],
    budgetConsumedPct: Number(
      raw.budget_consumed_pct ??
        (sloEv?.budget_remaining_pct != null
          ? Math.max(0, 100 - Number(sloEv.budget_remaining_pct))
          : 0)
    ),
    needsReviewReason:
      statusVal === "NEEDS_REVIEW"
        ? (attr?.missing_evidence as string[] | undefined)?.join(", ") ||
          "Operator review or missing evidence required."
        : null,
    taintedInputs: taintedFlag,
    degradedMode: degradedFlag,
    degradedReasons: degradedReasonsRaw,
    sloDetails: sloEv
      ? {
          objective: Number(sloEv.objective ?? 0.999),
          windowDays: Number(sloEv.window_days ?? 30),
          rawTotal: Number(sloEv.raw_total ?? 0),
          rawErrors: Number(sloEv.raw_errors ?? 0),
          rawSli: sloEv.raw_sli != null ? Number(sloEv.raw_sli) : null,
          rawErrorRate: sloEv.raw_error_rate != null ? Number(sloEv.raw_error_rate) : null,
          userVisibleTotal: Number(sloEv.user_visible_total ?? 0),
          userVisibleErrors: Number(sloEv.user_visible_errors ?? 0),
          userVisibleSli:
            sloEv.user_visible_sli != null ? Number(sloEv.user_visible_sli) : null,
          userVisibleErrorRate:
            sloEv.user_visible_error_rate != null
              ? Number(sloEv.user_visible_error_rate)
              : null,
          canaryTotal: Number(sloEv.canary_total ?? 0),
          canaryErrors: Number(sloEv.canary_errors ?? 0),
          canaryErrorRate: Number(sloEv.canary_error_rate ?? 0),
          shedCount: Number(sloEv.shed_count ?? 0),
          shedRate: Number(sloEv.shed_rate ?? 0),
          retryAttempts: Number(sloEv.retry_attempts ?? 0),
          internalTotalAttempts: Number(
            sloEv.internal_total_attempts ?? sloEv.raw_total ?? 0
          ),
          internalFailedAttempts: Number(
            sloEv.internal_failed_attempts ?? sloEv.raw_errors ?? 0
          ),
          internalErrorRate: Number(sloEv.internal_error_rate ?? 0),
          loadAmplification: Number(sloEv.load_amplification ?? 1),
          burnRateShort: Number(sloEv.burn_rate_short ?? 0),
          firingTier: sloEv.firing_tier != null ? Number(sloEv.firing_tier) : null,
          budgetRemainingPct: Number(sloEv.budget_remaining_pct ?? 100),
          budgetConsumedPct: Number(sloEv.budget_consumed_pct ?? 0),
          excludedCounts: (sloEv.excluded_counts as Record<string, number>) || {},
          exclusionsDetail: Array.isArray(sloEv.exclusions_detail)
            ? (sloEv.exclusions_detail as {
                rule: string;
                excluded_count: number;
                reason?: string;
              }[])
            : [],
          burnRatesByTier: (sloEv.burn_rates_by_tier as Record<string, number>) || {},
          longWindowAssumption:
            (sloEv.long_window_assumption as Record<string, unknown>) || {},
        }
      : undefined,
    gitopsRepoState: gitopsRepoRaw.map((g) => ({
      repoPath: String(g.repo_path || ""),
      objectKind: String(g.object_kind || ""),
      objectName: String(g.object_name || ""),
      configData: (g.config_data as Record<string, unknown>) || {},
      configYaml: String(g.config_yaml || ""),
      lastCommitSha: String(g.last_commit_sha || ""),
      lastPrRef: g.last_pr_ref ? String(g.last_pr_ref) : null,
      updatedBy: String(g.updated_by || "system"),
      updatedAtBst: String(g.updated_at_bst || ""),
    })),
    pir: rawPir
      ? {
          id: String(rawPir.id || ""),
          summary: String(rawPir.summary || ""),
          timeline: Array.isArray(rawPir.timeline)
            ? (rawPir.timeline as Record<string, unknown>[])
            : [],
          rootCause: String(rawPir.root_cause || ""),
          impact: String(rawPir.impact || ""),
          lessonsLearned: Array.isArray(rawPir.lessons_learned)
            ? (rawPir.lessons_learned as string[])
            : [],
          calibrationSnapshot:
            (rawPir.calibration_snapshot as Record<string, unknown>) || {},
          generatedAtBst: String(rawPir.generated_at_bst || ""),
        }
      : null,
    attribution: {
      status: attr
        ? attr.abstained
          ? "declined"
          : "attributed"
        : "pending",
      objectKind: attr?.object_kind ? String(attr.object_kind) : null,
      objectName: attr?.object_name ? String(attr.object_name) : null,
      field: attr?.field ? String(attr.field) : null,
      previousValue:
        attr?.previous_value != null ? String(attr.previous_value) : null,
      currentValue:
        attr?.current_value != null ? String(attr.current_value) : null,
      changeEventId: primaryChange ? String(primaryChange.change_ref) : null,
      commitSha: primaryChange?.commit_sha ? String(primaryChange.commit_sha) : null,
      author: primaryChange?.author ? String(primaryChange.author) : null,
      committedAt: primaryChange?.committed_at_bst
        ? String(primaryChange.committed_at_bst)
        : null,
      commitMessage: primaryChange
        ? `${String(primaryChange.source || "")}: ${String(primaryChange.field || "")}`
        : null,
      isEmergency: Boolean(primaryChange?.is_emergency),
      mechanism: attr?.mechanism_summary ? String(attr.mechanism_summary) : "",
      narrative: attr?.mechanism_summary
        ? String(attr.mechanism_summary)
        : "No attribution recorded yet.",
      unknowns: Array.isArray(attr?.missing_evidence)
        ? (attr.missing_evidence as string[])
        : [],
      ruledOut: Array.isArray(attr?.ruled_out)
        ? (attr.ruled_out as Record<string, unknown>[]).map((r) =>
            typeof r === "string"
              ? r
              : `${String(r.candidate || r.target || "alternative")}: ${String(
                  r.reason || r.why || JSON.stringify(r)
                )}`
          )
        : [],
      provenance: "measured",
    },
    verification: {
      causeRemoved: Boolean(raw.cause_removed),
      causeRemovedAt: raw.cause_removed ? String(raw.opened_at_bst || "") : null,
      symptomResolved: Boolean(raw.symptom_resolved),
      symptomResolvedAt: raw.closed_at_bst ? String(raw.closed_at_bst) : null,
      holdPeriodSeconds: 180,
      holdElapsedSeconds: raw.symptom_resolved ? 180 : 0,
      note: raw.symptom_resolved
        ? "Two-part verification satisfied (cause_removed + symptom_resolved)."
        : raw.cause_removed
        ? "Cause removed; awaiting symptom recovery verification."
        : "Remediation verification pending.",
    },
    evidence,
    plan: actions,
    trajectory: trajectorySteps,
    audit,
    provenance: "measured",
  };
}
