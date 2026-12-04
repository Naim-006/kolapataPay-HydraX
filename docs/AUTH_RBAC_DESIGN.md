# Authentication & RBAC Design — CHA-BAGAN OPS AI

---

## 1. Security Architecture

Authentication is implemented natively in `backend/auth/` (no Supabase, Firebase, or external identity provider):
- **Password Hashing:** Argon2id (`argon2-cffi`, memory-hard KDF; plaintext passwords never logged or stored).
- **Access Token:** Short-lived signed JWT (`HS256` with server secret from `JWT_SECRET_KEY`, 15-minute TTL) stored in `HttpOnly`, `SameSite=Lax`, `Secure` (in production) cookie `chabagan_access` (and accepted via `Authorization: Bearer` for API/CLI tests).
- **Refresh Token Rotation:** 7-day opaque high-entropy token stored hashed (`SHA-256`) in `refresh_tokens` with `token_family_id`. Every `/auth/refresh` revokes the presented token and issues a successor. Reusing a revoked token revokes the entire token family immediately and logs a security event.
- **Login & Security Audit:** Every login success, login failure, refresh rotation, reuse detection, and logout writes an immutable row to `login_audit_logs` (`user_id`, `email`, `event_type`, `ip_address`, `user_agent`, `occurred_at`).
- **Backend RBAC Enforcement:** Frontend role navigation only adapts UI visibility; **every protected FastAPI route validates the JWT and checks backend permission codes**. Switching roles in UI without authenticated backend credentials must never bypass authorization.

---

## 2. Four Seeded Demo Roles & Accounts

| Role | Seeded Email | Default Dev Password (env-seeded) | Primary Responsibility |
| :--- | :--- | :--- | :--- |
| **SRE On-Call** | `sre@kolapatapay.demo` | `ChaBagan!SRE2026` (dev seed only) | Triage incidents, run SLO recomputes, run agent, confirm attribution, approve L2 operational actions, trigger kill switch, verify & close incidents. |
| **Platform Engineer (Mesh/GitOps)** | `platform@kolapatapay.demo` | `ChaBagan!Plat2026` (dev seed only) | Configure SLO targets/exclusions, inspect/approve mesh & GitOps revert PRs, adjust autonomy policy (`L0–L3`), inspect OTel pipeline & platform health. |
| **Service Owner** | `owner@kolapatapay.demo` | `ChaBagan!Owner2026` (dev seed only) | View service SLOs/incidents, confirm or correct service attribution, provide domain overrides/corrections, review PIRs. Cannot alter mesh GitOps policy or global kill switch. |
| **Engineering Manager** | `manager@kolapatapay.demo` | `ChaBagan!Mgr2026` (dev seed only) | Executive oversight, SEV-1 second-tier approval, emergency override approvals, reopen/close authority, global kill switch, view calibration & PIRs. |

*(Passwords are seeded via CLI/migration seed script using `DEMO_SEED_PASSWORD` or dev defaults, hashed with Argon2id; never hardcoded in production.)*

---

## 3. RBAC Permission Matrix

| Capability / Permission Code | SRE On-Call | Platform Engineer | Service Owner | Engineering Manager |
| :--- | :---: | :---: | :---: | :---: |
| `incidents:read` (View SLO, Incidents, Evidence, Trajectory, History) | Yes | Yes | Yes | Yes |
| `scenarios:run` (Trigger scenario replay / OTLP replay) | Yes | Yes | No | No |
| `slo:configure` (Update SLO target / exclusions / recompute) | Yes (recompute) | Yes | No | No |
| `attribution:confirm_or_correct` (Confirm, override, or request review) | Yes | Yes | Yes | Yes |
| `plans:propose` (Create or edit remediation plan) | Yes | Yes | No | No |
| `actions:approve_standard` (Approve L2 operational action) | Yes | Yes | No | Yes |
| `actions:approve_gitops` (Approve GitOps revert PR / mesh config change) | No | Yes | No | Yes |
| `actions:approve_sev1_or_override` (Approve SEV-1 / recent-human override) | No | No | No | Yes |
| `actions:execute` (Execute approved action / dry-run) | Yes | Yes | No | Yes |
| `agent:run` (Start bounded agent investigation) | Yes | Yes | No | No |
| `agent:autonomy_manage` (Change autonomy L0–L3) | No | Yes | No | Yes |
| `agent:kill_switch` (Activate global L0 kill switch) | Yes | Yes | No | Yes |
| `incidents:verify_and_close` (Record verification / close / reopen) | Yes | No | No | Yes |
| `learning:pir_generate` (Generate / edit PIR) | Yes | Yes | Yes | Yes |
| `platform:health_read` (Inspect HA instances, outbox, 14B alerts) | Yes | Yes | Yes | Yes |
