import { describeUserAgent, formatDateTime } from "@mairie360/lib-components/primitives";

import type { SecurityAlert } from '@/modules/administration/lib/administration-api';

export type EventTone = "danger" | "warning" | "success" | "neutral" | "info";

/** « Tentative certaine » (the session was bound to its device) or « Tentative possible » (its address changed). */
export const alertLevels: Record<SecurityAlert["level"], { label: string; tone: EventTone }> = {
  certain: { label: "Tentative certaine", tone: "danger" },
  possible: { label: "Tentative possible", tone: "warning" },
};

/** The sign-in journal actions of Database (`session_action`), in French; an unknown one is shown as is. */
const connectionActions: Record<string, { label: string; tone: EventTone }> = {
  LOGIN: { label: "Connexion", tone: "success" },
  LOGOUT: { label: "Déconnexion", tone: "neutral" },
  REFRESH: { label: "Session renouvelée", tone: "neutral" },
  EXPIRED: { label: "Session expirée", tone: "neutral" },
  CLEANUP: { label: "Session nettoyée", tone: "neutral" },
  IP_CHANGE: { label: "Changement de réseau", tone: "info" },
  SUSPICIOUS_IP_CHANGE: { label: "Changement de réseau suspect", tone: "warning" },
  STOLEN_SESSION_ATTEMPT: { label: "Tentative de vol de session", tone: "danger" },
  REFRESH_REUSE: { label: "Réutilisation d’un jeton de session", tone: "danger" },
};
export const connectionAction = (action: string) => connectionActions[action] ?? { label: action, tone: "neutral" as const };

/** « Firefox · Windows · 92.184.12.4 »: the device, then the address; « Appareil inconnu » without either. */
export function deviceAndAddress(deviceInfo: string | null, ipAddress: string | null) {
  const parts: string[] = [];
  if (deviceInfo) { const device = describeUserAgent(deviceInfo); parts.push(`${device.browser} · ${device.os}`); }
  if (ipAddress) parts.push(ipAddress);
  return parts.length ? parts.join(" · ") : "Appareil inconnu";
}

/** « 16 nov. 2026, 22:14 », « — » for a date the BFF could not give. */
export const eventDate = (value: string | null) => (value ? formatDateTime(value, "medium") : null) ?? "—";
