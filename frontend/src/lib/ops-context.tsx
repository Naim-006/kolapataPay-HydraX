"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import type { AutonomyLevel, BurnTier, Incident, Role, ServiceSLOStatus, ViewMode } from "./schemas";
import { BURN_TIERS_FIXTURE, INCIDENTS_FIXTURE, SERVICES_SLO_FIXTURE } from "./mock-data";
import {
  ApiError,
  getAgentPolicyRequest,
  getIncidentDetailRequest,
  getMeRequest,
  getSloServicesRequest,
  getTrajectoryRequest,
  hasSessionHint,
  listIncidentsRequest,
  loginRequest,
  logoutRequest,
  mapBackendIncidentToUi,
  mapSloServicesToUi,
  mapTrajectorySteps,
  setSessionHint,
  signupRequest,
  switchRoleRequest,
  toggleKillSwitchRequest,
  verifyEmailRequest,
  type AuthUser,
  type SignupResponse,
} from "./api-client";

export interface PolicyConfig {
  defaultAutonomy: AutonomyLevel;
  humanRecencyMinutes: number;
  emergencyPrefix: string;
  maxAgentSteps: number;
  maxToolCalls: number;
  maxActionsPerHour: number;
  exclusions: {
    canary_route: boolean;
    local_rate_limiter: boolean;
    retried_attempts: boolean;
  };
}

interface OpsContextValue {
  user: AuthUser | null;
  authChecked: boolean;
  role: Role;
  setRole: (role: Role) => void;
  killSwitchActive: boolean;
  toggleKillSwitch: () => Promise<string | null>;
  degradedReason: string | null;
  setDegradedReason: (reason: string | null) => void;
  dataMode: "fixture" | "live";
  setDataMode: (mode: "fixture" | "live") => void;
  viewModeOverride: ViewMode | null;
  setViewModeOverride: (mode: ViewMode | null) => void;
  services: ServiceSLOStatus[];
  setServices: React.Dispatch<React.SetStateAction<ServiceSLOStatus[]>>;
  burnTiers: BurnTier[];
  incidents: Incident[];
  setIncidents: React.Dispatch<React.SetStateAction<Incident[]>>;
  policy: PolicyConfig;
  setPolicy: React.Dispatch<React.SetStateAction<PolicyConfig>>;
  lastSyncedAt: string | null;
  refreshLiveIncidents: () => Promise<void>;
  upsertIncident: (incident: Incident) => void;
  signIn: (email: string, password: string, role?: string) => Promise<AuthUser>;
  signUp: (payload: {
    email: string;
    display_name: string;
    password: string;
    role?: string;
    roles?: string[];
  }) => Promise<SignupResponse>;
  verifyEmail: (email: string, code: string) => Promise<AuthUser>;
  switchRole: (role: string) => Promise<AuthUser>;
  adoptCookieSession: () => Promise<AuthUser>;
  signOut: () => Promise<void>;
}

const DEFAULT_POLICY: PolicyConfig = {
  defaultAutonomy: "L2",
  humanRecencyMinutes: 30,
  emergencyPrefix: "EMERGENCY-",
  maxAgentSteps: 12,
  maxToolCalls: 16,
  maxActionsPerHour: 4,
  exclusions: {
    canary_route: true,
    local_rate_limiter: true,
    retried_attempts: true,
  },
};

const OpsContext = createContext<OpsContextValue | null>(null);

export function OpsProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [role, setRole] = useState<Role>("SRE On-Call");
  const [killSwitchActive, setKillSwitchActive] = useState(false);
  const [degradedReason, setDegradedReason] = useState<string | null>(null);
  const [dataMode, setDataMode] = useState<"fixture" | "live">("fixture");
  const [viewModeOverride, setViewModeOverride] = useState<ViewMode | null>(null);
  const [services, setServices] = useState<ServiceSLOStatus[]>(SERVICES_SLO_FIXTURE);
  const [burnTiers, setBurnTiers] = useState<BurnTier[]>(BURN_TIERS_FIXTURE);
  const [incidents, setIncidents] = useState<Incident[]>(INCIDENTS_FIXTURE);
  const [policy, setPolicy] = useState<PolicyConfig>(DEFAULT_POLICY);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);

  const upsertIncident = useCallback((inc: Incident) => {
    setIncidents((prev) => {
      const idx = prev.findIndex((p) => p.id === inc.id);
      if (idx === -1) return [inc, ...prev];
      const next = [...prev];
      next[idx] = inc;
      return next;
    });
  }, []);

  const refreshLiveIncidents = useCallback(async () => {
    try {
      const [listed, sloRaw, policyRaw] = await Promise.all([
        listIncidentsRequest(),
        getSloServicesRequest().catch(() => null),
        getAgentPolicyRequest().catch(() => null),
      ]);
      const rows = listed.incidents || [];
      if (rows.length > 0) {
        const detailed = await Promise.all(
          rows.slice(0, 12).map(async (r) => {
            const id = String(r.id);
            const [detail, trajRes] = await Promise.all([
              getIncidentDetailRequest(id),
              getTrajectoryRequest(id).catch(() => ({ steps: [] })),
            ]);
            const rawSteps = Array.isArray(trajRes.steps)
              ? (trajRes.steps as Record<string, unknown>[])
              : [];
            return mapBackendIncidentToUi(detail, mapTrajectorySteps(rawSteps));
          })
        );
        setIncidents(detailed);
      } else {
        setIncidents([]);
      }
      if (sloRaw) {
        const mapped = mapSloServicesToUi(sloRaw);
        if (mapped.services.length > 0) {
          setServices(mapped.services);
        }
        if (mapped.burnTiers.length > 0) {
          setBurnTiers(mapped.burnTiers);
        }
      }
      if (policyRaw) {
        setKillSwitchActive(Boolean(policyRaw.kill_switch_active));
        const budgets = (policyRaw.budgets || {}) as Record<string, unknown>;
        const defAuto = String(policyRaw.default_autonomy || "L2") as AutonomyLevel;
        setPolicy((prev) => ({
          ...prev,
          defaultAutonomy: defAuto,
          maxAgentSteps: Number(budgets.max_agent_steps ?? prev.maxAgentSteps),
          maxToolCalls: Number(budgets.max_tool_calls ?? prev.maxToolCalls),
          maxActionsPerHour: Number(budgets.max_actions_per_hour ?? prev.maxActionsPerHour),
        }));
      }
      setDataMode("live");
      setLastSyncedAt(new Date().toISOString());
    } catch {
      // Keep existing cached data if backend temporarily unreachable
    }
  }, []);

  // Real-time 5-second background sync when authenticated and tab is visible
  useEffect(() => {
    if (!user) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void refreshLiveIncidents();
      }
    }, 5000);
    return () => window.clearInterval(timer);
  }, [user, refreshLiveIncidents]);

  useEffect(() => {
    let active = true;
    if (!hasSessionHint()) {
      setAuthChecked(true);
      return;
    }
    (async () => {
      try {
        const me = await getMeRequest();
        if (!active) return;
        setUser(me);
        setRole(me.uiRole);
        setDataMode("live");
        await refreshLiveIncidents();
      } catch {
        if (!active) return;
        setSessionHint(false);
        setUser(null);
      } finally {
        if (active) setAuthChecked(true);
      }
    })();
    return () => {
      active = false;
    };
  }, [refreshLiveIncidents]);

  const signIn = useCallback(
    async (email: string, password: string, selectedRole?: string) => {
      const loggedIn = await loginRequest(email, password, selectedRole);
      setUser(loggedIn);
      setRole(loggedIn.uiRole);
      setDataMode("live");
      await refreshLiveIncidents();
      return loggedIn;
    },
    [refreshLiveIncidents]
  );

  const signUp = useCallback(
    async (payload: {
      email: string;
      display_name: string;
      password: string;
      role?: string;
      roles?: string[];
    }) => {
      const res = await signupRequest({ ...payload, require_verification: true });
      if (!res.verificationRequired) {
        setUser(res.user);
        setRole(res.user.uiRole);
        setDataMode("live");
        await refreshLiveIncidents();
      }
      return res;
    },
    [refreshLiveIncidents]
  );

  const verifyEmail = useCallback(
    async (email: string, code: string) => {
      const verifiedUser = await verifyEmailRequest(email, code);
      setUser(verifiedUser);
      setRole(verifiedUser.uiRole);
      setDataMode("live");
      await refreshLiveIncidents();
      return verifiedUser;
    },
    [refreshLiveIncidents]
  );

  const switchRole = useCallback(
    async (nextRole: string) => {
      const updated = await switchRoleRequest(nextRole);
      setUser(updated);
      setRole(updated.uiRole);
      await refreshLiveIncidents();
      return updated;
    },
    [refreshLiveIncidents]
  );

  const adoptCookieSession = useCallback(async () => {
    setSessionHint(true);
    const me = await getMeRequest();
    setUser(me);
    setRole(me.uiRole);
    setDataMode("live");
    await refreshLiveIncidents();
    return me;
  }, [refreshLiveIncidents]);

  const signOut = useCallback(async () => {
    try {
      await logoutRequest();
    } catch {
      // Ignore network errors on sign out
    }
    setUser(null);
    setDataMode("fixture");
    setServices(SERVICES_SLO_FIXTURE);
    setBurnTiers(BURN_TIERS_FIXTURE);
    setIncidents(INCIDENTS_FIXTURE);
    setLastSyncedAt(null);
  }, []);

  const toggleKillSwitch = useCallback(async (): Promise<string | null> => {
    const next = !killSwitchActive;
    if (user) {
      try {
        await toggleKillSwitchRequest(
          next,
          next
            ? `Global kill switch activated by ${user.email}`
            : `Global kill switch cleared by ${user.email}`
        );
      } catch (err) {
        if (err instanceof ApiError) {
          return `${err.code}: ${err.message}`;
        }
        return "Failed to toggle kill switch on backend.";
      }
    }
    setKillSwitchActive(next);
    if (next) {
      setIncidents((curr) =>
        curr.map((inc) => ({
          ...inc,
          autonomyLevel: "L0",
        }))
      );
    }
    return null;
  }, [killSwitchActive, user]);

  return (
    <OpsContext.Provider
      value={{
        user,
        authChecked,
        role,
        setRole,
        killSwitchActive,
        toggleKillSwitch,
        degradedReason,
        setDegradedReason,
        dataMode,
        setDataMode,
        viewModeOverride,
        setViewModeOverride,
        services,
        setServices,
        burnTiers,
        incidents,
        setIncidents,
        policy,
        setPolicy,
        lastSyncedAt,
        refreshLiveIncidents,
        upsertIncident,
        signIn,
        signUp,
        verifyEmail,
        switchRole,
        adoptCookieSession,
        signOut,
      }}
    >
      {children}
    </OpsContext.Provider>
  );
}

export function useOps() {
  const ctx = useContext(OpsContext);
  if (!ctx) throw new Error("useOps must be used inside OpsProvider");
  return ctx;
}
