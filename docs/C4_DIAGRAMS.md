# Architecture & System Diagrams — CHA-BAGAN OPS AI

> Contains all seven required diagrams: C4 Context, C4 Container, Database ER, Agent Workflow, Incident State Machine, Remediation Saga, and Deployment Architecture.

---

## 1. C4 Context Diagram

```mermaid
flowchart TB
    SRE["SRE On-Call / Platform Engineer / Service Owner / Engineering Manager"]
    Platform["CHA-BAGAN OPS AI\n(Bounded Agentic Incident Commander)"]
    Telemetry["Telemetry Backends\n(Fixtures or OTel Collector + Prom + Loki + Tempo)"]
    Changes["Change Sources\n(Git, Argo CD / Flux, K8s Audit, Feature Flags)"]
    LLM["Hosted LLM Provider\n(Gemini / OpenAI / Groq + Rules/Fault Fallback)"]
    Mesh["Target Service Mesh\n(Simulated Cluster / GitOps PR Target)"]

    SRE -->|"Inspects SLOs, confirms attribution, approves/edits plans, kill switch (HTTPS)"| Platform
    Platform -->|"Queries metrics, logs, traces (PromQL/LogQL/TraceQL or Fixture)"| Telemetry
    Platform -->|"Reads revisions & self-heal controller state"| Changes
    Platform -->|"Sends sanitized context, validates structured JSON"| LLM
    Platform -->|"Executes dry-run / idempotent action / revert PR"| Mesh
```

---

## 2. C4 Container Diagram

```mermaid
flowchart TB
    User["Operator Browser"] -->|"HTTPS / REST + HttpOnly JWT"| Web["Next.js App Router UI\n(TypeScript, Tailwind v4, Recharts, Zod)"]
    Web -->|"HTTP :8080"| LB["Nginx Load Balancer\n(core profile)"]
    LB -->|"Round-Robin"| API1["FastAPI Instance 1 (api-1)\nDomain + Application + Auth + Agent"]
    LB -->|"Round-Robin"| API2["FastAPI Instance 2 (api-2)\nDomain + Application + Auth + Agent"]

    API1 -->|"SQLAlchemy 2.0 / psycopg"| PG[("PostgreSQL 16\nEvents, Projections, Outbox,\nIdempotency, RBAC Auth")]
    API2 -->|"SQLAlchemy 2.0 / psycopg"| PG
    Worker["Background Worker (worker-1)\nOutbox SKIP LOCKED + Verify + Notify"] -->|"Polls & Updates"| PG

    API1 -->|"ReasoningPort + Breaker"| LLM["Gemini / Rules / Fault"]
    API1 -->|"Telemetry Ports"| OTel["OTel Collector\n(Prom / Loki / Tempo) or Fixtures"]
    Worker -->|"Self-Telemetry OTLP"| OTel
```

---

## 3. Database ER Diagram

```mermaid
erDiagram
    ROLES ||--o{ USERS : assigns
    ROLES ||--o{ ROLE_PERMISSIONS : grants
    PERMISSIONS ||--o{ ROLE_PERMISSIONS : mapped
    USERS ||--o{ REFRESH_TOKENS : holds
    USERS ||--o{ LOGIN_AUDIT_LOGS : logs

    INCIDENTS ||--o{ SLO_EVALUATIONS : measured_by
    SLO_DEFINITIONS ||--o{ SLO_EVALUATIONS : defines
    INCIDENTS ||--o{ EVIDENCE_ITEMS : collects
    INCIDENTS ||--o{ CHANGE_EVENTS : correlates
    INCIDENTS ||--o{ ATTRIBUTIONS : explains
    CHANGE_EVENTS ||--o{ ATTRIBUTIONS : referenced_by
    INCIDENTS ||--o{ REMEDIATION_PLANS : proposes
    REMEDIATION_PLANS ||--o{ REMEDIATION_ACTIONS : contains
    INCIDENTS ||--o{ AGENT_RUNS : runs
    AGENT_RUNS ||--o{ AGENT_TRAJECTORY_STEPS : records
    INCIDENTS ||--o{ OPERATOR_CORRECTIONS : learns_from
    INCIDENTS ||--o| POST_INCIDENT_REVIEWS : summarizes

    DOMAIN_EVENTS {
        uuid id PK
        string stream_type
        uuid stream_id
        int sequence_no
        string event_type
        jsonb payload
        timestamptz occurred_at
    }
    IDEMPOTENCY_RECORDS {
        uuid id PK
        string idempotency_key UK
        int status_code
        jsonb response_body
        int replay_count
    }
    OUTBOX_EVENTS {
        uuid id PK
        string aggregate_type
        uuid aggregate_id
        string event_type
        string status
        timestamptz available_at
    }
```

---

## 4. Agent Workflow & 5-Layer Guardrails Diagram

```mermaid
flowchart LR
    Raw["Untrusted Logs, Commits, Spans"] --> L1["Layer 1: Input Guardrail\n(Detect & Flag Prompt Injection)"]
    L1 --> Obs["OBSERVE\n(Read-Only Context + Digest)"]
    Obs --> Plan["PLAN\n(ReasoningPort: LLM / Rules / Fault)"]
    Plan --> L3["Layer 3: Output Guardrail\n(Strict JSON + Existing Evidence IDs)"]
    L3 --> L2["Layer 2: Tool Guardrail\n(Allowlist + Schema + Dry-Run/Key)"]
    L2 --> Act["ACT\n(Typed Tool Execution)"]
    Act --> L4["Layer 4: Policy Guardrail\n(8-Guard Safety Chain + No Autonomy Raise)"]
    L4 --> L5["Layer 5: Budget Guardrail\n(Steps, Tokens, Wall-Clock, Loop Halt)"]
    L5 -->|"Within Budget"| Reflect["REFLECT & Record Trajectory"]
    Reflect -->|"More Steps"| Obs
    L5 -->|"Breach / Kill Switch"| Esc["Halt & Escalate / Drop to L0"]
    L4 -->|"Needs Human"| Checkpoint["Human Checkpoint\n(Approve / Edit / Takeover)"]
```

---

## 5. Incident State Machine Diagram

```mermaid
stateDiagram-v2
    [*] --> DETECTED
    DETECTED --> ATTRIBUTING : start_pipeline
    DETECTED --> ESCALATED : fatal_fault

    ATTRIBUTING --> ATTRIBUTED : evidence_sufficient
    ATTRIBUTING --> NEEDS_REVIEW : thin_evidence_or_fault
    ATTRIBUTING --> ESCALATED : budget_or_loop_halt

    NEEDS_REVIEW --> ATTRIBUTING : operator_context
    NEEDS_REVIEW --> ATTRIBUTED : operator_override
    NEEDS_REVIEW --> PLANNING : operator_confirms_plan
    NEEDS_REVIEW --> ESCALATED : operator_escalates

    ATTRIBUTED --> PLANNING : generate_plan
    ATTRIBUTED --> NEEDS_REVIEW : decline_attribution
    ATTRIBUTED --> ESCALATED : unrecoverable

    PLANNING --> AWAITING_APPROVAL : l1_or_l2_or_human_guard
    PLANNING --> EXECUTING : l3_and_safety_pass
    PLANNING --> ESCALATED : self_heal_or_blocked

    AWAITING_APPROVAL --> EXECUTING : human_approved
    AWAITING_APPROVAL --> PLANNING : human_edited_or_rejected
    AWAITING_APPROVAL --> ESCALATED : approval_timeout

    EXECUTING --> VERIFYING : action_completed
    EXECUTING --> ESCALATED : execution_or_saga_failed

    VERIFYING --> RESOLVED : human_closes_verified
    VERIFYING --> PLANNING : verification_failed
    VERIFYING --> ESCALATED : retry_storm_or_exhausted

    ESCALATED --> PLANNING : authorized_human_resume
    ESCALATED --> ATTRIBUTING : reinvestigate
    ESCALATED --> RESOLVED : verified_manual_closure

    RESOLVED --> ATTRIBUTING : reopen_preserving_history
```

---

## 6. Remediation Saga & Safety Chain Diagram

```mermaid
flowchart LR
    Req["Action Request"] --> G1["1. Human Recency (30m)"]
    G1 --> G2["2. Emergency (^EMERGENCY-)"]
    G2 --> G3["3. Self-Heal Ownership"]
    G3 --> G4["4. Sync Window / Flux 10m"]
    G4 --> G5["5. Idempotency & Reversibility"]
    G5 --> G6["6. Blast Radius Check"]
    G6 --> G7["7. Autonomy Level (L0-L3)"]
    G7 --> G8["8. Human Approval"]

    G8 -->|"All Pass"| S1["Saga Step 1: Open Revert PR"]
    S1 --> S2["Saga Step 2: Human Approval & CI"]
    S2 --> S3["Saga Step 3: Confirm GitOps Sync"]
    S3 --> S4["Saga Step 4: Two-Part Verify"]

    S2 -->|"CI / Conflict Fail"| C2["Compensate: Close PR & Log Conflict"]
    S3 -->|"Sync Timeout / Drift"| C3["Compensate: Abort & Escalate"]
    C2 --> Esc["Transition to ESCALATED"]
    C3 --> Esc
```

---

## 7. Deployment Architecture Diagram

```mermaid
flowchart TB
    subgraph DevMode["Normal Dev Mode (8 GB RAM)"]
        LocalNext["Next.js :3000 (Native)"] --> LocalAPI["FastAPI :8000 (Native)"]
        LocalWorker["Worker (Native)"] --> DockerPG["Docker: postgres:16-alpine (256m)"]
        LocalAPI --> DockerPG
    end

    subgraph FullDemo["Full HA + Observability Profiles"]
        Nginx["nginx:1.27 (:8080, 64m)"] --> Api1["api-1 (:8000, 256m)"]
        Nginx --> Api2["api-2 (:8000, 256m)"]
        Api1 --> PGFull["postgres (256m)"]
        Api2 --> PGFull
        WorkerFull["worker (256m)"] --> PGFull
        Api1 -.->|"OTLP :4318"| Collector["otel-collector (384m)"]
        WorkerFull -.->|"OTLP :4318"| Collector
        Collector --> Prom["prometheus (384m)"]
        Collector --> Loki["loki (384m)"]
        Collector --> Tempo["tempo (384m)"]
    end
```
