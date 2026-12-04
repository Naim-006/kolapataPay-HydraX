-- ============================================================================
-- CHA-BAGAN OPS AI — 02_master_setup.sql
-- Purpose: Complete PostgreSQL Schema + Clean Initial Seed (NO dummy incidents)
-- Tables: 22 tables (Event Sourcing, CQRS, Outbox, SLOs, RBAC Auth)
-- Usage (PowerShell):
--   & "C:\Program Files\PostgreSQL\19\bin\psql.exe" -U chabagan -d chabagan_ops -f docs/sql/02_master_setup.sql
-- ============================================================================

--
-- PostgreSQL database dump
--


-- Dumped from database version 19.0
-- Dumped by pg_dump version 19.0

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: agent_runs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.agent_runs (
    id uuid NOT NULL,
    incident_id uuid NOT NULL,
    adapter_name character varying(64) NOT NULL,
    autonomy_level character varying(8) NOT NULL,
    status character varying(32) NOT NULL,
    total_steps integer NOT NULL,
    total_tool_calls integer NOT NULL,
    total_tokens integer NOT NULL,
    halt_reason character varying(256),
    started_at timestamp with time zone NOT NULL,
    finished_at timestamp with time zone
);


--
-- Name: agent_trajectory_steps; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.agent_trajectory_steps (
    id uuid NOT NULL,
    run_id uuid NOT NULL,
    step_index integer NOT NULL,
    phase character varying(32) NOT NULL,
    input_digest character varying(128) NOT NULL,
    reasoning_summary text NOT NULL,
    tool_name character varying(64),
    tool_args jsonb NOT NULL,
    tool_result jsonb NOT NULL,
    guardrail_verdicts jsonb NOT NULL,
    duration_ms integer NOT NULL,
    tokens integer NOT NULL,
    created_at timestamp with time zone NOT NULL
);


--
-- Name: alembic_version; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.alembic_version (
    version_num character varying(32) NOT NULL
);


--
-- Name: attributions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.attributions (
    id uuid NOT NULL,
    incident_id uuid NOT NULL,
    object_kind character varying(64),
    object_name character varying(128),
    field character varying(256),
    previous_value character varying(256),
    current_value character varying(256),
    change_event_id uuid,
    mechanism_summary text NOT NULL,
    evidence_refs jsonb NOT NULL,
    ruled_out jsonb NOT NULL,
    missing_evidence jsonb NOT NULL,
    abstained boolean NOT NULL,
    confirmed_by_human boolean NOT NULL,
    created_at timestamp with time zone NOT NULL
);


--
-- Name: change_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.change_events (
    id uuid NOT NULL,
    incident_id uuid NOT NULL,
    change_ref character varying(128) NOT NULL,
    source character varying(32) NOT NULL,
    object_kind character varying(64) NOT NULL,
    object_name character varying(128) NOT NULL,
    field character varying(256) NOT NULL,
    previous_value character varying(256),
    current_value character varying(256),
    commit_sha character varying(64),
    author character varying(128) NOT NULL,
    merged_by character varying(128),
    service_account character varying(128),
    is_emergency boolean NOT NULL,
    change_record_id character varying(64),
    committed_at timestamp with time zone NOT NULL,
    merged_at timestamp with time zone,
    synced_at timestamp with time zone,
    raw_payload jsonb NOT NULL
);


--
-- Name: domain_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.domain_events (
    id uuid NOT NULL,
    stream_type character varying(64) NOT NULL,
    stream_id uuid NOT NULL,
    sequence_no integer NOT NULL,
    event_type character varying(128) NOT NULL,
    actor character varying(128) NOT NULL,
    actor_role character varying(64) NOT NULL,
    payload jsonb NOT NULL,
    occurred_at timestamp with time zone NOT NULL,
    recorded_at timestamp with time zone NOT NULL
);


--
-- Name: evidence_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.evidence_items (
    id uuid NOT NULL,
    incident_id uuid NOT NULL,
    evidence_ref character varying(128) NOT NULL,
    signal_type character varying(32) NOT NULL,
    source_query text,
    labels jsonb NOT NULL,
    summary jsonb NOT NULL,
    is_tainted boolean NOT NULL,
    collected_at timestamp with time zone NOT NULL
);


--
-- Name: idempotency_records; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.idempotency_records (
    id uuid NOT NULL,
    idempotency_key character varying(128) NOT NULL,
    scope character varying(64) NOT NULL,
    request_hash character varying(128) NOT NULL,
    status_code integer NOT NULL,
    response_body jsonb NOT NULL,
    replay_count integer NOT NULL,
    created_at timestamp with time zone NOT NULL,
    last_replayed_at timestamp with time zone
);


--
-- Name: incidents; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.incidents (
    id uuid NOT NULL,
    incident_key character varying(64) NOT NULL,
    scenario_ref character varying(64),
    title character varying(256) NOT NULL,
    service character varying(128) NOT NULL,
    status character varying(32) NOT NULL,
    review_status character varying(32) NOT NULL,
    severity character varying(32) NOT NULL,
    autonomy_level character varying(8) NOT NULL,
    cause_removed boolean NOT NULL,
    symptom_resolved boolean NOT NULL,
    budget_consumed_pct double precision,
    blast_radius jsonb NOT NULL,
    opened_at timestamp with time zone NOT NULL,
    closed_at timestamp with time zone,
    updated_at timestamp with time zone NOT NULL
);


--
-- Name: login_audit_logs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.login_audit_logs (
    id uuid NOT NULL,
    user_id uuid,
    email character varying(192) NOT NULL,
    event_type character varying(64) NOT NULL,
    ip_address character varying(64),
    user_agent character varying(256),
    detail character varying(256) NOT NULL,
    occurred_at timestamp with time zone NOT NULL
);


--
-- Name: operator_corrections; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.operator_corrections (
    id uuid NOT NULL,
    incident_id uuid NOT NULL,
    correction_type character varying(64) NOT NULL,
    original_claim jsonb NOT NULL,
    corrected_claim jsonb NOT NULL,
    operator_name character varying(128) NOT NULL,
    operator_role character varying(64) NOT NULL,
    reason text NOT NULL,
    reused_count integer NOT NULL,
    created_at timestamp with time zone NOT NULL
);


--
-- Name: outbox_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.outbox_events (
    id uuid NOT NULL,
    aggregate_type character varying(64) NOT NULL,
    aggregate_id uuid NOT NULL,
    event_type character varying(128) NOT NULL,
    payload jsonb NOT NULL,
    status character varying(32) NOT NULL,
    attempts integer NOT NULL,
    available_at timestamp with time zone NOT NULL,
    locked_by character varying(64),
    locked_at timestamp with time zone,
    dispatched_at timestamp with time zone
);


--
-- Name: permissions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.permissions (
    id uuid NOT NULL,
    code character varying(64) NOT NULL,
    description character varying(256) NOT NULL
);


--
-- Name: post_incident_reviews; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.post_incident_reviews (
    id uuid NOT NULL,
    incident_id uuid NOT NULL,
    summary text NOT NULL,
    timeline jsonb NOT NULL,
    root_cause jsonb NOT NULL,
    impact jsonb NOT NULL,
    lessons_learned jsonb NOT NULL,
    calibration_snapshot jsonb NOT NULL,
    generated_at timestamp with time zone NOT NULL
);


--
-- Name: refresh_tokens; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.refresh_tokens (
    id uuid NOT NULL,
    user_id uuid NOT NULL,
    token_family_id uuid NOT NULL,
    token_hash character varying(128) NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    revoked_at timestamp with time zone,
    replaced_by_id uuid,
    created_at timestamp with time zone NOT NULL
);


--
-- Name: remediation_actions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.remediation_actions (
    id uuid NOT NULL,
    plan_id uuid NOT NULL,
    incident_id uuid NOT NULL,
    action_type character varying(64) NOT NULL,
    target character varying(256) NOT NULL,
    parameters jsonb NOT NULL,
    idempotency_key character varying(128) NOT NULL,
    is_idempotent boolean NOT NULL,
    is_reversible boolean NOT NULL,
    dry_run boolean NOT NULL,
    approval_status character varying(32) NOT NULL,
    approved_by character varying(128),
    execution_status character varying(32) NOT NULL,
    saga_state jsonb NOT NULL,
    result_payload jsonb NOT NULL,
    created_at timestamp with time zone NOT NULL,
    executed_at timestamp with time zone
);


--
-- Name: remediation_plans; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.remediation_plans (
    id uuid NOT NULL,
    incident_id uuid NOT NULL,
    ladder_step character varying(64) NOT NULL,
    ladder_rank integer NOT NULL,
    safety_verdicts jsonb NOT NULL,
    blocked_by_guard character varying(64),
    status character varying(32) NOT NULL,
    created_at timestamp with time zone NOT NULL
);


--
-- Name: role_permissions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.role_permissions (
    id uuid NOT NULL,
    role_id uuid NOT NULL,
    permission_id uuid NOT NULL
);


--
-- Name: roles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.roles (
    id uuid NOT NULL,
    name character varying(64) NOT NULL,
    description character varying(256) NOT NULL,
    created_at timestamp with time zone NOT NULL
);


--
-- Name: slo_definitions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.slo_definitions (
    id uuid NOT NULL,
    service character varying(128) NOT NULL,
    measured_at character varying(128) NOT NULL,
    objective double precision NOT NULL,
    window_days integer NOT NULL,
    budgeting_method character varying(32) NOT NULL,
    exclusions_config jsonb NOT NULL,
    burn_tiers jsonb NOT NULL,
    updated_at timestamp with time zone NOT NULL
);


--
-- Name: slo_evaluations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.slo_evaluations (
    id uuid NOT NULL,
    incident_id uuid,
    slo_definition_id uuid,
    evaluation_mode character varying(32) NOT NULL,
    raw_total integer NOT NULL,
    raw_errors integer NOT NULL,
    excluded_counts jsonb NOT NULL,
    user_visible_total integer NOT NULL,
    user_visible_errors integer NOT NULL,
    user_visible_sli double precision NOT NULL,
    metric_path_sli double precision,
    discrepancy_pct double precision NOT NULL,
    burn_rates_by_tier jsonb NOT NULL,
    long_window_assumption jsonb NOT NULL,
    budget_remaining_pct double precision NOT NULL,
    evaluated_at timestamp with time zone NOT NULL
);


--
-- Name: users; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.users (
    id uuid NOT NULL,
    email character varying(192) NOT NULL,
    display_name character varying(128) NOT NULL,
    password_hash character varying(256) NOT NULL,
    role_id uuid NOT NULL,
    is_active boolean NOT NULL,
    created_at timestamp with time zone NOT NULL,
    updated_at timestamp with time zone NOT NULL
);


--
-- Name: agent_runs agent_runs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agent_runs
    ADD CONSTRAINT agent_runs_pkey PRIMARY KEY (id);


--
-- Name: agent_trajectory_steps agent_trajectory_steps_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agent_trajectory_steps
    ADD CONSTRAINT agent_trajectory_steps_pkey PRIMARY KEY (id);


--
-- Name: alembic_version alembic_version_pkc; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.alembic_version
    ADD CONSTRAINT alembic_version_pkc PRIMARY KEY (version_num);


--
-- Name: attributions attributions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attributions
    ADD CONSTRAINT attributions_pkey PRIMARY KEY (id);


--
-- Name: change_events change_events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.change_events
    ADD CONSTRAINT change_events_pkey PRIMARY KEY (id);


--
-- Name: domain_events domain_events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.domain_events
    ADD CONSTRAINT domain_events_pkey PRIMARY KEY (id);


--
-- Name: evidence_items evidence_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.evidence_items
    ADD CONSTRAINT evidence_items_pkey PRIMARY KEY (id);


--
-- Name: idempotency_records idempotency_records_idempotency_key_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.idempotency_records
    ADD CONSTRAINT idempotency_records_idempotency_key_key UNIQUE (idempotency_key);


--
-- Name: idempotency_records idempotency_records_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.idempotency_records
    ADD CONSTRAINT idempotency_records_pkey PRIMARY KEY (id);


--
-- Name: incidents incidents_incident_key_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.incidents
    ADD CONSTRAINT incidents_incident_key_key UNIQUE (incident_key);


--
-- Name: incidents incidents_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.incidents
    ADD CONSTRAINT incidents_pkey PRIMARY KEY (id);


--
-- Name: login_audit_logs login_audit_logs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.login_audit_logs
    ADD CONSTRAINT login_audit_logs_pkey PRIMARY KEY (id);


--
-- Name: operator_corrections operator_corrections_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.operator_corrections
    ADD CONSTRAINT operator_corrections_pkey PRIMARY KEY (id);


--
-- Name: outbox_events outbox_events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.outbox_events
    ADD CONSTRAINT outbox_events_pkey PRIMARY KEY (id);


--
-- Name: permissions permissions_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.permissions
    ADD CONSTRAINT permissions_code_key UNIQUE (code);


--
-- Name: permissions permissions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.permissions
    ADD CONSTRAINT permissions_pkey PRIMARY KEY (id);


--
-- Name: post_incident_reviews post_incident_reviews_incident_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.post_incident_reviews
    ADD CONSTRAINT post_incident_reviews_incident_id_key UNIQUE (incident_id);


--
-- Name: post_incident_reviews post_incident_reviews_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.post_incident_reviews
    ADD CONSTRAINT post_incident_reviews_pkey PRIMARY KEY (id);


--
-- Name: refresh_tokens refresh_tokens_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.refresh_tokens
    ADD CONSTRAINT refresh_tokens_pkey PRIMARY KEY (id);


--
-- Name: refresh_tokens refresh_tokens_token_hash_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.refresh_tokens
    ADD CONSTRAINT refresh_tokens_token_hash_key UNIQUE (token_hash);


--
-- Name: remediation_actions remediation_actions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.remediation_actions
    ADD CONSTRAINT remediation_actions_pkey PRIMARY KEY (id);


--
-- Name: remediation_plans remediation_plans_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.remediation_plans
    ADD CONSTRAINT remediation_plans_pkey PRIMARY KEY (id);


--
-- Name: role_permissions role_permissions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.role_permissions
    ADD CONSTRAINT role_permissions_pkey PRIMARY KEY (id);


--
-- Name: roles roles_name_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.roles
    ADD CONSTRAINT roles_name_key UNIQUE (name);


--
-- Name: roles roles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.roles
    ADD CONSTRAINT roles_pkey PRIMARY KEY (id);


--
-- Name: slo_definitions slo_definitions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.slo_definitions
    ADD CONSTRAINT slo_definitions_pkey PRIMARY KEY (id);


--
-- Name: slo_definitions slo_definitions_service_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.slo_definitions
    ADD CONSTRAINT slo_definitions_service_key UNIQUE (service);


--
-- Name: slo_evaluations slo_evaluations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.slo_evaluations
    ADD CONSTRAINT slo_evaluations_pkey PRIMARY KEY (id);


--
-- Name: domain_events uq_domain_events_stream_seq; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.domain_events
    ADD CONSTRAINT uq_domain_events_stream_seq UNIQUE (stream_type, stream_id, sequence_no);


--
-- Name: role_permissions uq_role_permission; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.role_permissions
    ADD CONSTRAINT uq_role_permission UNIQUE (role_id, permission_id);


--
-- Name: users users_email_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_email_key UNIQUE (email);


--
-- Name: users users_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (id);


--
-- Name: ix_change_events_incident; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_change_events_incident ON public.change_events USING btree (incident_id);


--
-- Name: ix_domain_events_stream; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_domain_events_stream ON public.domain_events USING btree (stream_type, stream_id);


--
-- Name: ix_evidence_incident_ref; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_evidence_incident_ref ON public.evidence_items USING btree (incident_id, evidence_ref);


--
-- Name: ix_incidents_service; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_incidents_service ON public.incidents USING btree (service);


--
-- Name: ix_incidents_status_severity; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_incidents_status_severity ON public.incidents USING btree (status, severity);


--
-- Name: ix_login_audit_occurred; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_login_audit_occurred ON public.login_audit_logs USING btree (occurred_at);


--
-- Name: ix_outbox_status_available; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_outbox_status_available ON public.outbox_events USING btree (status, available_at);


--
-- Name: ix_refresh_tokens_family; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_refresh_tokens_family ON public.refresh_tokens USING btree (token_family_id);


--
-- Name: agent_runs agent_runs_incident_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agent_runs
    ADD CONSTRAINT agent_runs_incident_id_fkey FOREIGN KEY (incident_id) REFERENCES public.incidents(id) ON DELETE CASCADE;


--
-- Name: agent_trajectory_steps agent_trajectory_steps_run_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agent_trajectory_steps
    ADD CONSTRAINT agent_trajectory_steps_run_id_fkey FOREIGN KEY (run_id) REFERENCES public.agent_runs(id) ON DELETE CASCADE;


--
-- Name: attributions attributions_change_event_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attributions
    ADD CONSTRAINT attributions_change_event_id_fkey FOREIGN KEY (change_event_id) REFERENCES public.change_events(id) ON DELETE SET NULL;


--
-- Name: attributions attributions_incident_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attributions
    ADD CONSTRAINT attributions_incident_id_fkey FOREIGN KEY (incident_id) REFERENCES public.incidents(id) ON DELETE CASCADE;


--
-- Name: change_events change_events_incident_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.change_events
    ADD CONSTRAINT change_events_incident_id_fkey FOREIGN KEY (incident_id) REFERENCES public.incidents(id) ON DELETE CASCADE;


--
-- Name: evidence_items evidence_items_incident_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.evidence_items
    ADD CONSTRAINT evidence_items_incident_id_fkey FOREIGN KEY (incident_id) REFERENCES public.incidents(id) ON DELETE CASCADE;


--
-- Name: login_audit_logs login_audit_logs_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.login_audit_logs
    ADD CONSTRAINT login_audit_logs_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: operator_corrections operator_corrections_incident_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.operator_corrections
    ADD CONSTRAINT operator_corrections_incident_id_fkey FOREIGN KEY (incident_id) REFERENCES public.incidents(id) ON DELETE CASCADE;


--
-- Name: post_incident_reviews post_incident_reviews_incident_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.post_incident_reviews
    ADD CONSTRAINT post_incident_reviews_incident_id_fkey FOREIGN KEY (incident_id) REFERENCES public.incidents(id) ON DELETE CASCADE;


--
-- Name: refresh_tokens refresh_tokens_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.refresh_tokens
    ADD CONSTRAINT refresh_tokens_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: remediation_actions remediation_actions_incident_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.remediation_actions
    ADD CONSTRAINT remediation_actions_incident_id_fkey FOREIGN KEY (incident_id) REFERENCES public.incidents(id) ON DELETE CASCADE;


--
-- Name: remediation_actions remediation_actions_plan_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.remediation_actions
    ADD CONSTRAINT remediation_actions_plan_id_fkey FOREIGN KEY (plan_id) REFERENCES public.remediation_plans(id) ON DELETE CASCADE;


--
-- Name: remediation_plans remediation_plans_incident_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.remediation_plans
    ADD CONSTRAINT remediation_plans_incident_id_fkey FOREIGN KEY (incident_id) REFERENCES public.incidents(id) ON DELETE CASCADE;


--
-- Name: role_permissions role_permissions_permission_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.role_permissions
    ADD CONSTRAINT role_permissions_permission_id_fkey FOREIGN KEY (permission_id) REFERENCES public.permissions(id) ON DELETE CASCADE;


--
-- Name: role_permissions role_permissions_role_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.role_permissions
    ADD CONSTRAINT role_permissions_role_id_fkey FOREIGN KEY (role_id) REFERENCES public.roles(id) ON DELETE CASCADE;


--
-- Name: slo_evaluations slo_evaluations_incident_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.slo_evaluations
    ADD CONSTRAINT slo_evaluations_incident_id_fkey FOREIGN KEY (incident_id) REFERENCES public.incidents(id) ON DELETE CASCADE;


--
-- Name: slo_evaluations slo_evaluations_slo_definition_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.slo_evaluations
    ADD CONSTRAINT slo_evaluations_slo_definition_id_fkey FOREIGN KEY (slo_definition_id) REFERENCES public.slo_definitions(id) ON DELETE SET NULL;


--
-- Name: users users_role_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_role_id_fkey FOREIGN KEY (role_id) REFERENCES public.roles(id) ON DELETE RESTRICT;


--
-- PostgreSQL database dump complete
--



-- ============================================================================
-- CLEAN BASELINE SEED DATA (Roles, Permissions, 8 SLO Services, 4 Demo Users)
-- ============================================================================

--
-- PostgreSQL database dump
--


-- Dumped from database version 19.0
-- Dumped by pg_dump version 19.0


--
-- Data for Name: alembic_version; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.alembic_version VALUES ('0002_auth_rbac');


--
-- Data for Name: permissions; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.permissions VALUES ('12362548-cdf4-4981-af51-0dcca24b5fb2', 'actions:approve_gitops', 'Permission actions:approve_gitops');
INSERT INTO public.permissions VALUES ('dc6c82e9-a7c2-45e7-9ddd-f26142f08af3', 'actions:approve_sev1_or_override', 'Permission actions:approve_sev1_or_override');
INSERT INTO public.permissions VALUES ('ae2ad828-4782-40c2-b976-08eb7c44aba5', 'actions:approve_standard', 'Permission actions:approve_standard');
INSERT INTO public.permissions VALUES ('37d38485-e149-4762-a5e2-281aaf8c5a9c', 'actions:execute', 'Permission actions:execute');
INSERT INTO public.permissions VALUES ('df76fdc4-230f-444c-8067-137ab5a84d8f', 'agent:autonomy_manage', 'Permission agent:autonomy_manage');
INSERT INTO public.permissions VALUES ('d59fe08f-0dfd-4984-8675-a33247472323', 'agent:kill_switch', 'Permission agent:kill_switch');
INSERT INTO public.permissions VALUES ('9209b11d-4c5a-40b6-8d1f-2186a57acd4f', 'agent:run', 'Permission agent:run');
INSERT INTO public.permissions VALUES ('422dbe44-1058-4da1-8de8-ee375ee451ce', 'attribution:confirm_or_correct', 'Permission attribution:confirm_or_correct');
INSERT INTO public.permissions VALUES ('771907d3-3af8-4fe8-a6e8-82cb4af235da', 'incidents:read', 'Permission incidents:read');
INSERT INTO public.permissions VALUES ('411a9422-2aa3-4640-b88e-6bf6bf9a887c', 'incidents:verify_and_close', 'Permission incidents:verify_and_close');
INSERT INTO public.permissions VALUES ('2ee93509-5867-4b82-9652-0794fe2f0d45', 'learning:pir_generate', 'Permission learning:pir_generate');
INSERT INTO public.permissions VALUES ('82104c64-1569-443f-ac3b-eaeb7b6fe498', 'plans:propose', 'Permission plans:propose');
INSERT INTO public.permissions VALUES ('afea1083-dc87-4960-b433-5f08e918edbe', 'platform:health_read', 'Permission platform:health_read');
INSERT INTO public.permissions VALUES ('791d9cd1-31cd-4f8e-8c80-cbac1c2c8fc0', 'scenarios:run', 'Permission scenarios:run');
INSERT INTO public.permissions VALUES ('758aada5-2f60-48c1-90cd-56626714d645', 'slo:configure', 'Permission slo:configure');
INSERT INTO public.permissions VALUES ('1ec8e81a-3d45-4d28-88a2-e074f15525bb', 'slo:recompute', 'Permission slo:recompute');


--
-- Data for Name: roles; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.roles VALUES ('5f4acef0-ca12-422e-a302-090da1214fa5', 'SRE On-Call', 'Seeded role SRE On-Call', '2026-12-04 17:05:56.178968+06');
INSERT INTO public.roles VALUES ('2266dd97-a027-4734-87ba-638462b09191', 'Platform Engineer (Mesh/GitOps)', 'Seeded role Platform Engineer (Mesh/GitOps)', '2026-12-04 17:05:56.178968+06');
INSERT INTO public.roles VALUES ('6cd7cfeb-0c9f-449a-98f7-6be90053f68e', 'Service Owner', 'Seeded role Service Owner', '2026-12-04 17:05:56.178968+06');
INSERT INTO public.roles VALUES ('17cb69b3-78b0-4797-a9f0-8fcc45cd5d06', 'Engineering Manager', 'Seeded role Engineering Manager', '2026-12-04 17:05:56.178968+06');


--
-- Data for Name: role_permissions; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.role_permissions VALUES ('1392ab34-55d2-438a-a468-89cccbaae896', '5f4acef0-ca12-422e-a302-090da1214fa5', 'ae2ad828-4782-40c2-b976-08eb7c44aba5');
INSERT INTO public.role_permissions VALUES ('412c5cfa-29a6-454f-827a-922ad4ea137e', '5f4acef0-ca12-422e-a302-090da1214fa5', '37d38485-e149-4762-a5e2-281aaf8c5a9c');
INSERT INTO public.role_permissions VALUES ('f0c62d42-6813-4d27-b992-befe4ef694d4', '5f4acef0-ca12-422e-a302-090da1214fa5', 'd59fe08f-0dfd-4984-8675-a33247472323');
INSERT INTO public.role_permissions VALUES ('7e8d253c-b9af-478a-8573-b245bf495e32', '5f4acef0-ca12-422e-a302-090da1214fa5', '9209b11d-4c5a-40b6-8d1f-2186a57acd4f');
INSERT INTO public.role_permissions VALUES ('06fd3158-63ff-4dd1-bcf0-87e7a0bf688c', '5f4acef0-ca12-422e-a302-090da1214fa5', '422dbe44-1058-4da1-8de8-ee375ee451ce');
INSERT INTO public.role_permissions VALUES ('3c633917-871b-49f0-9936-934d1fe5b240', '5f4acef0-ca12-422e-a302-090da1214fa5', '771907d3-3af8-4fe8-a6e8-82cb4af235da');
INSERT INTO public.role_permissions VALUES ('6420f5d9-dab4-47e1-b9f5-773da90bacc3', '5f4acef0-ca12-422e-a302-090da1214fa5', '411a9422-2aa3-4640-b88e-6bf6bf9a887c');
INSERT INTO public.role_permissions VALUES ('09a59da1-c9f5-4246-ba39-9cc73ef7f81d', '5f4acef0-ca12-422e-a302-090da1214fa5', '2ee93509-5867-4b82-9652-0794fe2f0d45');
INSERT INTO public.role_permissions VALUES ('55aa255f-ee4d-4abe-9aee-0a1deb0b2eec', '5f4acef0-ca12-422e-a302-090da1214fa5', '82104c64-1569-443f-ac3b-eaeb7b6fe498');
INSERT INTO public.role_permissions VALUES ('836f0867-2798-45d7-aecc-e828ed263152', '5f4acef0-ca12-422e-a302-090da1214fa5', 'afea1083-dc87-4960-b433-5f08e918edbe');
INSERT INTO public.role_permissions VALUES ('a1f2256b-4fc2-4aba-98fe-fefde1706574', '5f4acef0-ca12-422e-a302-090da1214fa5', '791d9cd1-31cd-4f8e-8c80-cbac1c2c8fc0');
INSERT INTO public.role_permissions VALUES ('b42a1631-d7e0-43ef-9526-11f7f2e037e8', '5f4acef0-ca12-422e-a302-090da1214fa5', '1ec8e81a-3d45-4d28-88a2-e074f15525bb');
INSERT INTO public.role_permissions VALUES ('af6ba05d-e3c3-4bce-bd90-fe1ff5f514a9', '2266dd97-a027-4734-87ba-638462b09191', '12362548-cdf4-4981-af51-0dcca24b5fb2');
INSERT INTO public.role_permissions VALUES ('fa154218-1dc2-4037-9bc5-aa07ee5d3552', '2266dd97-a027-4734-87ba-638462b09191', 'ae2ad828-4782-40c2-b976-08eb7c44aba5');
INSERT INTO public.role_permissions VALUES ('ba74424e-0eae-46f1-b9fe-d72cfa71452b', '2266dd97-a027-4734-87ba-638462b09191', '37d38485-e149-4762-a5e2-281aaf8c5a9c');
INSERT INTO public.role_permissions VALUES ('3bb1556d-88c9-4b8a-b5f9-3ebe542cead9', '2266dd97-a027-4734-87ba-638462b09191', 'df76fdc4-230f-444c-8067-137ab5a84d8f');
INSERT INTO public.role_permissions VALUES ('af56ba5b-0ddc-41d4-85c1-4e915acf1120', '2266dd97-a027-4734-87ba-638462b09191', 'd59fe08f-0dfd-4984-8675-a33247472323');
INSERT INTO public.role_permissions VALUES ('67b39057-6a45-4548-8563-dfff5d832231', '2266dd97-a027-4734-87ba-638462b09191', '9209b11d-4c5a-40b6-8d1f-2186a57acd4f');
INSERT INTO public.role_permissions VALUES ('470ad62a-c800-4909-ac08-d2b517b68b0f', '2266dd97-a027-4734-87ba-638462b09191', '422dbe44-1058-4da1-8de8-ee375ee451ce');
INSERT INTO public.role_permissions VALUES ('2d6a23a2-201f-4138-81da-dbaa86405d49', '2266dd97-a027-4734-87ba-638462b09191', '771907d3-3af8-4fe8-a6e8-82cb4af235da');
INSERT INTO public.role_permissions VALUES ('50562032-afda-42d9-845d-a9d57ce5a5e9', '2266dd97-a027-4734-87ba-638462b09191', '2ee93509-5867-4b82-9652-0794fe2f0d45');
INSERT INTO public.role_permissions VALUES ('ea300c2c-d397-4c4a-801a-fee322325eea', '2266dd97-a027-4734-87ba-638462b09191', '82104c64-1569-443f-ac3b-eaeb7b6fe498');
INSERT INTO public.role_permissions VALUES ('8ebcf183-e926-4089-986e-73dc867040bb', '2266dd97-a027-4734-87ba-638462b09191', 'afea1083-dc87-4960-b433-5f08e918edbe');
INSERT INTO public.role_permissions VALUES ('ff1847ef-d529-4dc7-a70d-c481cba3d6d1', '2266dd97-a027-4734-87ba-638462b09191', '791d9cd1-31cd-4f8e-8c80-cbac1c2c8fc0');
INSERT INTO public.role_permissions VALUES ('e401a7db-bca3-441a-a701-48a4ecda62ec', '2266dd97-a027-4734-87ba-638462b09191', '758aada5-2f60-48c1-90cd-56626714d645');
INSERT INTO public.role_permissions VALUES ('a354d53e-ab24-4cc9-9627-ad00e850b525', '2266dd97-a027-4734-87ba-638462b09191', '1ec8e81a-3d45-4d28-88a2-e074f15525bb');
INSERT INTO public.role_permissions VALUES ('93a4d220-7a60-405a-9744-c7e48f85d546', '6cd7cfeb-0c9f-449a-98f7-6be90053f68e', '422dbe44-1058-4da1-8de8-ee375ee451ce');
INSERT INTO public.role_permissions VALUES ('074781e5-84a3-442e-89aa-a9e041b01116', '6cd7cfeb-0c9f-449a-98f7-6be90053f68e', '771907d3-3af8-4fe8-a6e8-82cb4af235da');
INSERT INTO public.role_permissions VALUES ('adace4a3-b45a-4795-ab59-6c1236ad8396', '6cd7cfeb-0c9f-449a-98f7-6be90053f68e', '2ee93509-5867-4b82-9652-0794fe2f0d45');
INSERT INTO public.role_permissions VALUES ('301a0b53-a432-49eb-87ab-9c6b2b383e2c', '6cd7cfeb-0c9f-449a-98f7-6be90053f68e', 'afea1083-dc87-4960-b433-5f08e918edbe');
INSERT INTO public.role_permissions VALUES ('121b66e8-b443-4388-875a-ac5109421e12', '17cb69b3-78b0-4797-a9f0-8fcc45cd5d06', '12362548-cdf4-4981-af51-0dcca24b5fb2');
INSERT INTO public.role_permissions VALUES ('a67a0f63-80ce-4fc1-bfd6-e64ba957b8ec', '17cb69b3-78b0-4797-a9f0-8fcc45cd5d06', 'dc6c82e9-a7c2-45e7-9ddd-f26142f08af3');
INSERT INTO public.role_permissions VALUES ('7601a1f7-e704-456c-b988-f04431167023', '17cb69b3-78b0-4797-a9f0-8fcc45cd5d06', 'ae2ad828-4782-40c2-b976-08eb7c44aba5');
INSERT INTO public.role_permissions VALUES ('dae49549-2ec8-43f0-8cf8-09a2d66744e1', '17cb69b3-78b0-4797-a9f0-8fcc45cd5d06', '37d38485-e149-4762-a5e2-281aaf8c5a9c');
INSERT INTO public.role_permissions VALUES ('df4a7330-667d-413c-abcf-30651f02ba3a', '17cb69b3-78b0-4797-a9f0-8fcc45cd5d06', 'df76fdc4-230f-444c-8067-137ab5a84d8f');
INSERT INTO public.role_permissions VALUES ('070d8b01-b91b-4de5-b864-00f999ba61d1', '17cb69b3-78b0-4797-a9f0-8fcc45cd5d06', 'd59fe08f-0dfd-4984-8675-a33247472323');
INSERT INTO public.role_permissions VALUES ('98a4bf63-52ad-43a6-b392-e4a4d8f3063e', '17cb69b3-78b0-4797-a9f0-8fcc45cd5d06', '422dbe44-1058-4da1-8de8-ee375ee451ce');
INSERT INTO public.role_permissions VALUES ('d7bdd201-5507-474f-bf52-b224b2fb0b6c', '17cb69b3-78b0-4797-a9f0-8fcc45cd5d06', '771907d3-3af8-4fe8-a6e8-82cb4af235da');
INSERT INTO public.role_permissions VALUES ('4e3bec75-4995-4bc7-86a6-0a55e3830cf9', '17cb69b3-78b0-4797-a9f0-8fcc45cd5d06', '411a9422-2aa3-4640-b88e-6bf6bf9a887c');
INSERT INTO public.role_permissions VALUES ('1fd92ac9-8184-48b6-85bd-e4da71372b1d', '17cb69b3-78b0-4797-a9f0-8fcc45cd5d06', '2ee93509-5867-4b82-9652-0794fe2f0d45');
INSERT INTO public.role_permissions VALUES ('f6d3cd72-3375-4b7e-8ae5-9ef990ae88e8', '17cb69b3-78b0-4797-a9f0-8fcc45cd5d06', 'afea1083-dc87-4960-b433-5f08e918edbe');


--
-- Data for Name: slo_definitions; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.slo_definitions VALUES ('f9aa356f-249e-4ef5-aebd-da781b731343', 'gateway-edge', 'gateway-edge', 0.999, 30, 'occurrences', '[{"id": "canary-route", "match": {"is_canary": true}, "enabled": true, "description": "Exclude canary rollout traffic from user-visible SLO burn"}, {"id": "mesh-local-rate-limit", "match": {"mesh_rejected": true}, "enabled": true, "description": "Exclude Envoy local rate-limiter 429/RL rejections"}, {"id": "retried-attempt", "match": {"attempt_number_gt": 1}, "enabled": true, "description": "Exclude internal retry attempts (attempt_number > 1); charge user-visible outcome"}]', '[{"long": "1h", "tier": 1, "short": "5m", "action": "page", "factor": 14.4, "long_minutes": 60, "short_minutes": 5}, {"long": "6h", "tier": 2, "short": "30m", "action": "page", "factor": 6.0, "long_minutes": 360, "short_minutes": 30}, {"long": "1d", "tier": 3, "short": "2h", "action": "page", "factor": 3.0, "long_minutes": 1440, "short_minutes": 120}, {"long": "3d", "tier": 4, "short": "6h", "action": "page", "factor": 1.0, "long_minutes": 4320, "short_minutes": 360}]', '2026-12-04 17:05:56.869451+06');
INSERT INTO public.slo_definitions VALUES ('95be9eef-e6b9-4982-a1b9-4d9c0b9c4846', 'ledger-service', 'payments-api', 0.999, 30, 'occurrences', '[{"id": "canary-route", "match": {"is_canary": true}, "enabled": true, "description": "Exclude canary rollout traffic from user-visible SLO burn"}, {"id": "mesh-local-rate-limit", "match": {"mesh_rejected": true}, "enabled": true, "description": "Exclude Envoy local rate-limiter 429/RL rejections"}, {"id": "retried-attempt", "match": {"attempt_number_gt": 1}, "enabled": true, "description": "Exclude internal retry attempts (attempt_number > 1); charge user-visible outcome"}]', '[{"long": "1h", "tier": 1, "short": "5m", "action": "page", "factor": 14.4, "long_minutes": 60, "short_minutes": 5}, {"long": "6h", "tier": 2, "short": "30m", "action": "page", "factor": 6.0, "long_minutes": 360, "short_minutes": 30}, {"long": "1d", "tier": 3, "short": "2h", "action": "page", "factor": 3.0, "long_minutes": 1440, "short_minutes": 120}, {"long": "3d", "tier": 4, "short": "6h", "action": "page", "factor": 1.0, "long_minutes": 4320, "short_minutes": 360}]', '2026-12-04 17:05:56.869451+06');
INSERT INTO public.slo_definitions VALUES ('c317dee9-b8b8-4938-8c14-448b3764b0ea', 'kyc-service', 'payments-api', 0.999, 30, 'occurrences', '[{"id": "canary-route", "match": {"is_canary": true}, "enabled": true, "description": "Exclude canary rollout traffic from user-visible SLO burn"}, {"id": "mesh-local-rate-limit", "match": {"mesh_rejected": true}, "enabled": true, "description": "Exclude Envoy local rate-limiter 429/RL rejections"}, {"id": "retried-attempt", "match": {"attempt_number_gt": 1}, "enabled": true, "description": "Exclude internal retry attempts (attempt_number > 1); charge user-visible outcome"}]', '[{"long": "1h", "tier": 1, "short": "5m", "action": "page", "factor": 14.4, "long_minutes": 60, "short_minutes": 5}, {"long": "6h", "tier": 2, "short": "30m", "action": "page", "factor": 6.0, "long_minutes": 360, "short_minutes": 30}, {"long": "1d", "tier": 3, "short": "2h", "action": "page", "factor": 3.0, "long_minutes": 1440, "short_minutes": 120}, {"long": "3d", "tier": 4, "short": "6h", "action": "page", "factor": 1.0, "long_minutes": 4320, "short_minutes": 360}]', '2026-12-04 17:05:56.869451+06');
INSERT INTO public.slo_definitions VALUES ('5eef8091-ce21-4065-8272-caf903b80bf5', 'fx-rates-service', 'payments-api', 0.999, 30, 'occurrences', '[{"id": "canary-route", "match": {"is_canary": true}, "enabled": true, "description": "Exclude canary rollout traffic from user-visible SLO burn"}, {"id": "mesh-local-rate-limit", "match": {"mesh_rejected": true}, "enabled": true, "description": "Exclude Envoy local rate-limiter 429/RL rejections"}, {"id": "retried-attempt", "match": {"attempt_number_gt": 1}, "enabled": true, "description": "Exclude internal retry attempts (attempt_number > 1); charge user-visible outcome"}]', '[{"long": "1h", "tier": 1, "short": "5m", "action": "page", "factor": 14.4, "long_minutes": 60, "short_minutes": 5}, {"long": "6h", "tier": 2, "short": "30m", "action": "page", "factor": 6.0, "long_minutes": 360, "short_minutes": 30}, {"long": "1d", "tier": 3, "short": "2h", "action": "page", "factor": 3.0, "long_minutes": 1440, "short_minutes": 120}, {"long": "3d", "tier": 4, "short": "6h", "action": "page", "factor": 1.0, "long_minutes": 4320, "short_minutes": 360}]', '2026-12-04 17:05:56.869451+06');
INSERT INTO public.slo_definitions VALUES ('0c81b84e-030e-4087-b397-706143a9baed', 'fx-rates-cache', 'internal', 0.99, 30, 'occurrences', '[{"id": "canary-route", "match": {"is_canary": true}, "enabled": true, "description": "Exclude canary rollout traffic from user-visible SLO burn"}, {"id": "mesh-local-rate-limit", "match": {"mesh_rejected": true}, "enabled": true, "description": "Exclude Envoy local rate-limiter 429/RL rejections"}, {"id": "retried-attempt", "match": {"attempt_number_gt": 1}, "enabled": true, "description": "Exclude internal retry attempts (attempt_number > 1); charge user-visible outcome"}]', '[{"long": "1h", "tier": 1, "short": "5m", "action": "page", "factor": 14.4, "long_minutes": 60, "short_minutes": 5}, {"long": "6h", "tier": 2, "short": "30m", "action": "page", "factor": 6.0, "long_minutes": 360, "short_minutes": 30}, {"long": "1d", "tier": 3, "short": "2h", "action": "page", "factor": 3.0, "long_minutes": 1440, "short_minutes": 120}, {"long": "3d", "tier": 4, "short": "6h", "action": "page", "factor": 1.0, "long_minutes": 4320, "short_minutes": 360}]', '2026-12-04 17:05:56.869451+06');
INSERT INTO public.slo_definitions VALUES ('42c26575-2d3a-4a7d-b99b-c7562535987e', 'settlement-service', 'internal', 0.99, 30, 'occurrences', '[{"id": "canary-route", "match": {"is_canary": true}, "enabled": true, "description": "Exclude canary rollout traffic from user-visible SLO burn"}, {"id": "mesh-local-rate-limit", "match": {"mesh_rejected": true}, "enabled": true, "description": "Exclude Envoy local rate-limiter 429/RL rejections"}, {"id": "retried-attempt", "match": {"attempt_number_gt": 1}, "enabled": true, "description": "Exclude internal retry attempts (attempt_number > 1); charge user-visible outcome"}]', '[{"long": "1h", "tier": 1, "short": "5m", "action": "page", "factor": 14.4, "long_minutes": 60, "short_minutes": 5}, {"long": "6h", "tier": 2, "short": "30m", "action": "page", "factor": 6.0, "long_minutes": 360, "short_minutes": 30}, {"long": "1d", "tier": 3, "short": "2h", "action": "page", "factor": 3.0, "long_minutes": 1440, "short_minutes": 120}, {"long": "3d", "tier": 4, "short": "6h", "action": "page", "factor": 1.0, "long_minutes": 4320, "short_minutes": 360}]', '2026-12-04 17:05:56.869451+06');
INSERT INTO public.slo_definitions VALUES ('11858191-1c0e-4c17-ab7d-a2d657e26d3e', 'notification-service', 'internal', 0.99, 30, 'occurrences', '[{"id": "canary-route", "match": {"is_canary": true}, "enabled": true, "description": "Exclude canary rollout traffic from user-visible SLO burn"}, {"id": "mesh-local-rate-limit", "match": {"mesh_rejected": true}, "enabled": true, "description": "Exclude Envoy local rate-limiter 429/RL rejections"}, {"id": "retried-attempt", "match": {"attempt_number_gt": 1}, "enabled": true, "description": "Exclude internal retry attempts (attempt_number > 1); charge user-visible outcome"}]', '[{"long": "1h", "tier": 1, "short": "5m", "action": "page", "factor": 14.4, "long_minutes": 60, "short_minutes": 5}, {"long": "6h", "tier": 2, "short": "30m", "action": "page", "factor": 6.0, "long_minutes": 360, "short_minutes": 30}, {"long": "1d", "tier": 3, "short": "2h", "action": "page", "factor": 3.0, "long_minutes": 1440, "short_minutes": 120}, {"long": "3d", "tier": 4, "short": "6h", "action": "page", "factor": 1.0, "long_minutes": 4320, "short_minutes": 360}]', '2026-12-04 17:05:56.869451+06');
INSERT INTO public.slo_definitions VALUES ('1348f548-2514-4feb-8542-498689f46903', 'payments-api', 'gateway-edge', 0.99, 30, 'occurrences', '[{"id": "canary-route", "match": {"is_canary": true}, "enabled": true, "description": "Exclude canary rollout traffic from user-visible SLO burn"}, {"id": "mesh-local-rate-limit", "match": {"mesh_rejected": true}, "enabled": true, "description": "Exclude Envoy local rate-limiter 429/RL rejections"}, {"id": "retried-attempt", "match": {"attempt_number_gt": 1}, "enabled": true, "description": "Exclude internal retry attempts (attempt_number > 1); charge user-visible outcome"}]', '[{"long": "1h", "tier": 1, "short": "5m", "action": "page", "factor": 14.4, "long_minutes": 60, "short_minutes": 5}, {"long": "6h", "tier": 2, "short": "30m", "action": "page", "factor": 6.0, "long_minutes": 360, "short_minutes": 30}, {"long": "1d", "tier": 3, "short": "2h", "action": "page", "factor": 3.0, "long_minutes": 1440, "short_minutes": 120}, {"long": "3d", "tier": 4, "short": "6h", "action": "page", "factor": 1.0, "long_minutes": 4320, "short_minutes": 360}]', '2026-12-04 22:50:15.890319+06');


--
-- PostgreSQL database dump complete
--



-- 4 Seeded Demo RBAC Users (Passwords: ChaBagan!SRE2026 / Plat2026 / Owner2026 / Mgr2026)
INSERT INTO public.users (id, email, display_name, password_hash, role_id, is_active, created_at, updated_at) VALUES ('571b248e-9d57-4f0b-860c-828aa60e4164', 'manager@kolapatapay.demo', 'Faisal Chowdhury (Eng Mgr)', '$argon2id$v=19$m=65536,t=3,p=4$kNA7tJCA91JE1nHnGbdggg$0pj8zAENSdgZMsY3372PwsifpW97m4CrMVfnK/uXQ+I', '17cb69b3-78b0-4797-a9f0-8fcc45cd5d06', true, '2026-12-04T17:05:56.178968+06:00', '2026-12-04T17:05:56.178968+06:00');
INSERT INTO public.users (id, email, display_name, password_hash, role_id, is_active, created_at, updated_at) VALUES ('31739759-4731-4432-bd91-dbef328cb21e', 'owner@kolapatapay.demo', 'Nadia Karim (Service Owner)', '$argon2id$v=19$m=65536,t=3,p=4$VHEQxOVi+dM5NsljXxuVRg$rHmslcmUAyrLAbny5/Src6BpOE4mN82akyU0XISSZsA', '6cd7cfeb-0c9f-449a-98f7-6be90053f68e', true, '2026-12-04T17:05:56.178968+06:00', '2026-12-04T17:05:56.178968+06:00');
INSERT INTO public.users (id, email, display_name, password_hash, role_id, is_active, created_at, updated_at) VALUES ('6b0d000a-e21c-4d85-9234-a316a7ea4e7d', 'platform@kolapatapay.demo', 'Tariq Mahmud (Platform)', '$argon2id$v=19$m=65536,t=3,p=4$Rfy8kZaLWx9Am4SRuoz+5Q$wRGkW32f/Wa0GqrnBANNRy69m0QnLMbISdIossTfxvs', '2266dd97-a027-4734-87ba-638462b09191', true, '2026-12-04T17:05:56.178968+06:00', '2026-12-04T17:05:56.178968+06:00');
INSERT INTO public.users (id, email, display_name, password_hash, role_id, is_active, created_at, updated_at) VALUES ('f76abe09-7892-4669-9c2b-8598fc4d7cb0', 'sre@kolapatapay.demo', 'Amina Rahman (SRE)', '$argon2id$v=19$m=65536,t=3,p=4$/7nco3EjdXztuK5Z07ssXA$MfuPxel6iBTA7nM+w/9eVrOfuo0kFleF1viLm/GHnVY', '5f4acef0-ca12-422e-a302-090da1214fa5', true, '2026-12-04T17:05:56.178968+06:00', '2026-12-04T17:05:56.178968+06:00');
