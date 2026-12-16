import { formatDateTime } from "@mairie360/lib-components/primitives";

import type { AdministrationUser } from '@/modules/administration/lib/administration-api';

type Tone = "success" | "info" | "warning";

/**
 * The second factor of an agent as the artifact names it: a passkey (« Très fiable »), an application, both, or
 * nothing yet (« Non configurée »). Backup codes alone stand for an application whose codes are left.
 */
export function twoFactorBadge(twoFactor: AdministrationUser["two_factor"] | undefined): { label: string; tone: Tone } {
  const methods = twoFactor?.methods ?? [];
  const passkey = methods.includes("passkey");
  const application = methods.includes("totp");
  if (passkey && application) return { label: "Application + passkey", tone: "success" };
  if (passkey) return { label: "Passkey", tone: "success" };
  if (application) return { label: "Application", tone: "info" };
  if (methods.includes("backup_codes")) return { label: "Codes de secours", tone: "info" };
  return { label: "Non configurée", tone: "warning" };
}

/** « Dernière vérification »: the day of the last second-factor check, « — » without one. */
export const lastVerificationLabel = (twoFactor: AdministrationUser["two_factor"] | undefined) =>
  (twoFactor?.last_verified_at ? formatDateTime(twoFactor.last_verified_at, "dateOnly") : null) ?? "—";

/**
 * The reset removes the application and the backup codes (`DELETE /admin/users/{id}/2fa`), never the passkeys:
 * it is only offered when one of them is configured.
 */
export const canResetTwoFactor = (twoFactor: AdministrationUser["two_factor"] | undefined) =>
  (twoFactor?.methods ?? []).some((method) => method === "totp" || method === "backup_codes");
