import { LayoutGrid, Lock, Shield, Users } from "lucide-react";

// The « Sessions » and « Services » tabs are gone (a user's sessions live in their record). MAIR-1383: the
// « Sécurité » tab is back, built on the routes the BFF serves (two-factor policy, second factor of the agents,
// security alerts); it has no count.
export type AdministrationTabId = "users" | "roles" | "groups" | "security";

// The artifact's pictograms: users, shield, grid, padlock.
export const administrationTabs = [
  { id: "users", label: "Utilisateurs", icon: Users },
  { id: "roles", label: "Rôles", icon: Shield },
  { id: "groups", label: "Groupes", icon: LayoutGrid },
  { id: "security", label: "Sécurité", icon: Lock },
] as const satisfies ReadonlyArray<{ id: AdministrationTabId; label: string; icon: typeof Users }>;

/** Count of each tab; `undefined` (or `null`) until a successful read, so no count is shown. */
export type AdministrationTabCounts = Partial<Record<AdministrationTabId, number | null | undefined>>;

export interface ConsoleMetric {
  tab: AdministrationTabId;
  label: string;
  value: number | string;
  caption: string;
  icon: typeof Users;
  /** The caption reads as a rising figure (« ↗ 12 actifs »). */
  trend?: "up";
}

/** Caption of a counter whose figure is read separately: « — » until it is known. */
const counted = (value: number | null | undefined, unit: string) => `${value ?? "—"} ${unit}`;

/**
 * The three counters; « — » until a successful read. The groups caption names the teams: the BFF gives
 * no member count with the groups list (the artifact's « N affectations » would cost one read per group on
 * every page), so the number of assignments is not shown.
 */
export const consoleMetrics = (counts: { users: number | null; activeUsers?: number | null; roles?: number; groups?: number }): ConsoleMetric[] => [
  { tab: "users", label: "Utilisateurs", value: counts.users ?? "—", caption: counted(counts.activeUsers, "actifs"), icon: Users, trend: "up" },
  { tab: "roles", label: "Rôles", value: counts.roles ?? "—", caption: "Modèles d’accès", icon: Shield },
  { tab: "groups", label: "Groupes", value: counts.groups ?? "—", caption: "Équipes de la mairie", icon: LayoutGrid },
];
