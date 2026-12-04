"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import type { AutonomyLevel, Incident, Role, ServiceSLOStatus, ViewMode } from "./schemas";
import { INCIDENTS_FIXTURE, SERVICES_SLO_FIXTURE } from "./mock-data";
import {
  ApiError,
  getIncidentDetailRequest,
  getMeRequest,
  getTrajectoryRequest,
  hasSessionHint,
  listIncidentsRequest,
  loginRequest,
  logoutRequest,
  mapBackendIncidentToUi,
  mapTrajectorySteps,
  setSessionHint,
  signupRequest,
  toggleKillSwitchRequest,
  type AuthUser,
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
  incidents: Incident[];
  setIncidents: React.Dispatch<React.SetStateAction<Incident[]>>;
  policy: PolicyConfig;
  setPolicy: React.Dispatch<React.SetStateAction<PolicyConfig>>;
  refreshLiveIncidents: () => Promise<void>;
  upsertIncident: (incident: Incident) => void;
  signIn: (email: string, password: string) => Promise<AuthUser>;
  signUp: (payload: {
    email: string;
    display_name: string;
    password: string;
    role?: string;
  }) => Promise<AuthUser>;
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
  const [incidents, setIncidents] = useState<Incident[]>(INCIDENTS_FIXTURE);
  const [policy, setPolicy] = useState<PolicyConfig>(DEFAULT_POLICY);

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
      const listed = await listIncidentsRequest();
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
      setServices((prev) => prev.map((s) => ({ ...s, provenance: "measured" })));
      setDataMode("live");
    } catch {
      // Keep existing fixture/cached data if backend unavailable or unauthenticated
    }
  }, []);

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
    async (email: string, password: string) => {
      const loggedIn = await loginRequest(email, password);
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
    }) => {
      const created = await signupRequest(payload);
      setUser(created);
      setRole(created.uiRole);
      setDataMode("live");
      await refreshLiveIncidents();
      return created;
    },
    [refreshLiveIncidents]
  );

  const signOut = useCallback(async () => {
    try {
      await logoutRequest();
    } catch {
      // Ignore network errors on sign out
    }
    setUser(null);
    setDataMode("fixture");
    setServices(SERVICES_SLO_FIXTURE);
    setIncidents(INCIDENTS_FIXTURE);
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
        incidents,
        setIncidents,
        policy,
        setPolicy,
        refreshLiveIncidents,
        upsertIncident,
        signIn,
        signUp,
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
