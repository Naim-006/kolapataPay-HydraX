"use client";

import React, { createContext, useContext, useState } from "react";
import type { AutonomyLevel, Incident, Role, ServiceSLOStatus, ViewMode } from "./schemas";
import { INCIDENTS_FIXTURE, SERVICES_SLO_FIXTURE } from "./mock-data";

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
  role: Role;
  setRole: (role: Role) => void;
  killSwitchActive: boolean;
  toggleKillSwitch: () => void;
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
  const [role, setRole] = useState<Role>("SRE On-Call");
  const [killSwitchActive, setKillSwitchActive] = useState(false);
  const [degradedReason, setDegradedReason] = useState<string | null>(null);
  const [dataMode, setDataMode] = useState<"fixture" | "live">("fixture");
  const [viewModeOverride, setViewModeOverride] = useState<ViewMode | null>(null);
  const [services, setServices] = useState<ServiceSLOStatus[]>(SERVICES_SLO_FIXTURE);
  const [incidents, setIncidents] = useState<Incident[]>(INCIDENTS_FIXTURE);
  const [policy, setPolicy] = useState<PolicyConfig>(DEFAULT_POLICY);

  const toggleKillSwitch = () => {
    setKillSwitchActive((prev) => {
      const next = !prev;
      if (next) {
        setIncidents((curr) =>
          curr.map((inc) => ({
            ...inc,
            autonomyLevel: "L0",
          }))
        );
      }
      return next;
    });
  };

  return (
    <OpsContext.Provider
      value={{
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
