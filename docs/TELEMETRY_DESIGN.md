# Telemetry, SLI/SLO & Observability Design — CHA-BAGAN OPS AI

> **Requirements:** R1, R7, R8, R9, R10, R13 + Section 17 Errata.

---

## 1. Service Mesh Topology & Edge-Path Boundary

```text
User Traffic ──► gateway-edge ──► payments-api ──► ledger-service
                                        ├──► kyc-service
                                        └──► fx-rates-service
```

- **Edge Path (charged to user-visible SLO):** `gateway-edge`, `payments-api`, `ledger-service`, `kyc-service`, `fx-rates-service`.
- **Internal-Only (never auto-charged to edge error budget):** `settlement-service`, `notification-service`, `fx-rates-cache`.
- **Name-Collision Rule:** `fx-rates-service` (edge) vs `fx-rates-cache` (internal) must be disambiguated via explicit service registry & normalized labels, never substring matching.

---

## 2. Dual-Path SLI, Exclusions & Burn-Rate Ladder (R1)

- **Dual-Path Computation:**
  1. **Request Observation Path:** Evaluates raw `RequestObservation` rows, applying Strategy/Specification exclusions (`canary-route`, `mesh-local-rate-limit`, `retried-attempt`) and recording exact removed counts per rule.
  2. **Metric Series Path:** Computes SLI from aggregate counters (`istio_requests_total`, `upstream_rq_total`, `upstream_rq_retry`) and flags any discrepancy (`discrepancy_pct`) between paths.
- **Recomputation Without Re-Ingest:** Changing `objective` (e.g., `99.9% → 99%`) or toggling an exclusion rule recomputes SLI, remaining 30-day error budget, and all 4 burn-rate tiers immediately from stored database observations.
- **4-Tier Multi-Window Burn-Rate Ladder:**

| Tier | Long Window | Short Window | Burn Threshold | Action |
| :---: | :---: | :---: | :---: | :--- |
| 1 | `1h` | `5m` | `14.4x` | Page (both windows must exceed threshold) |
| 2 | `6h` | `30m` | `6.0x` | Page |
| 3 | `1d` | `2h` | `3.0x` | Page / Ticket |
| 4 | `3d` | `6h` | `1.0x` | Page / Ticket |

- **Long-Window Extrapolation Disclosure:** A 5-minute compact fixture lacks 55 prior minutes. With a clean prior 55m (`0%` error), Scenario A's `14.2%` 5m spike yields a 1h burn of `11.8x` (< `14.4x`). Both the 5m measured rate (`142x`) and the extrapolated 1h window (`11.8x`) + assumption label are displayed explicitly.

---

## 3. Advanced 72-Hour SLO Engine (R8)

- **4,320 1-minute counter points:** Handles cumulative counter resets (`curr < prev` → treat `curr` as delta, never negative drop) and `null` scrape gaps (emit explicit no-data alert without false error spike).
- **Latency SLI:** Computes p99 from `istio_request_duration_milliseconds_bucket` (`le=100, 300, 1000, +Inf`) to catch pre-503 queueing (`latency-queueing` variant, Scenario N).
- **Per-Merchant SLI & Low-Traffic Guard:** Tracks `payments_requests_total` per merchant (catching `M-1007` 100% failure hidden inside a healthy aggregate) and guards low-volume routes (`/v1/payments/payout`) against false high-burn pages.
- **Budgeting Modes & Export:** Supports `occurrences` and `timeslices` strategies + OpenSLO YAML and Prometheus alerting rule export.

---

## 4. Envoy Mechanics, Log/Trace Correlation & OTel Collector (R7, R9, R10)

- **Envoy Response Flags × Reporter:**
  - `504 UT` (upstream timeout), `503 UH` (outlier host ejection), `UC` (connection termination), `503 UO` (overflow), `URX` (retry exhaustion), `429 RL` (local rate limit).
  - `reporter="source"` (`UO` at caller sidecar) vs both `source` & `destination` (app/DB failure in Scenarios I, L) vs `reporter="waypoint"` (ambient mesh).
  - `upstream_cx_overflow` fires first (queueing); `upstream_rq_pending_overflow` counts fast `503 UO`.
- **Trace Semantics:** `CLIENT` span belongs to `payments-api`; a missing `ledger-service` `SERVER` span is treated as evidence of client-side breaker rejection. Handles `1%` sampling & trimmed Envoy stats honestly as `"evidence unavailable"`.
- **OTel Collector Pipeline (`infra/otel/otel-collector.yaml`):**
  `receivers (otlp, prometheus) → memory_limiter → resource → transform (normalizes http.status_code ↔ http.response.status_code) → tail_sampling (keeps errors) → batch → tempo / loki / prometheus`.

---

## 5. Platform Self-Observability & 14B Alerts (R13)

CHA-BAGAN OPS AI emits its own OTel spans per pipeline stage, tool call, and LLM call, exposes `/metrics`, runs a dead-man's switch, and evaluates the three required Section 14B alerts:
1. Platform own-SLO page burn threshold crossed.
2. Worker stalled / outbox queue age threshold exceeded.
3. Self-healing controller reverted a platform remediation action.
