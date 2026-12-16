"use client";
import type { ReactNode } from "react";
import { Body, Button, Help, IconChip, Panel, ProgressMeter, SettingToggleGroup, StatusPill } from "@mairie360/lib-components/primitives";
import { Lock, MonitorSmartphone } from "lucide-react";

export interface ProtectionSectionProps {
  /** Second factor of the account, `null` while unknown. */
  twoFactorEnabled: boolean | null;
  /** Sign-in alerts by e-mail (`null` = the account default, off). */
  loginAlerts: boolean | null | undefined;
  /** Active sessions, `null` when they could not be read. */
  activeSessions: number | null;
  onManageSessions: () => void;
  /** The « Double authentification » sub-section (TwoFactorSection), first row of the settings. */
  twoFactor?: ReactNode;
  /** The « Alertes de connexion » switch (LoginAlertsSection), second row. */
  alertsToggle?: ReactNode;
}

export const MAX_ACTIVE_SESSIONS = 3;

/** The three criteria of the score (MAIR-1127, C19): second factor, sign-in alerts, at most three active sessions. */
export function protectionScore({ twoFactorEnabled, loginAlerts, activeSessions }: Pick<ProtectionSectionProps, 'twoFactorEnabled' | 'loginAlerts' | 'activeSessions'>) {
  return [twoFactorEnabled === true, loginAlerts === true, activeSessions !== null && activeSessions <= MAX_ACTIVE_SESSIONS].filter(Boolean).length;
}

// MAIR-1258 (29/11 pass): the artifact's pill tones, neutral → accent → success.
const verdicts = [
  { label: "À renforcer", tone: "neutral" },
  { label: "À renforcer", tone: "neutral" },
  { label: "Correct", tone: "primary" },
  { label: "Bien protégé", tone: "success" },
] as const;

/**
 * « Protection du compte » of the Security tab (MAIR-1127, C19 / C20; MAIR-1384, artifact): a score out of three
 * recalculated as the settings change, then the three settings it counts, one row each: the second factor, the
 * sign-in alerts and the connected devices with « Gérer », which opens the Sessions tab.
 */
export const ProtectionSection = (props: ProtectionSectionProps) => {
  const score = protectionScore(props);
  const verdict = verdicts[score];
  const sessions = props.activeSessions;
  return (
    <Panel icon={Lock} title="Protection du compte" description="Double authentification, alertes et appareils connectés." className="settings-protection" fill divider>
      <div className="settings-protection-body">
        {/* MAIR-1258 (29/11 pass): one score row « bar · 2/3 · pill », as in the artifact; the meter keeps its label for
            screen readers only (`.settings-protection-score` in settings.css). */}
        <div className="settings-protection-score flex items-center gap-3" data-protection-score={score}>
          <ProgressMeter size="s" className="min-w-0 flex-1" label={`Score de protection : ${score} sur 3`} value={Math.round((score / 3) * 100)} showValue={false} />
          <Body as="span" weight="semibold" aria-hidden="true">{score}/3</Body>
          <StatusPill label={verdict.label} tone={verdict.tone} dot />
        </div>
        <SettingToggleGroup aria-label="Réglages de protection" className="settings-protection-settings">
          {props.twoFactor}
          {props.alertsToggle}
          <div className="settings-protection-devices flex flex-wrap items-center gap-3" data-protection-devices>
            <IconChip icon={MonitorSmartphone} />
            <div className="min-w-0 flex-1">
              <Body as="span" weight="semibold" className="block">Appareils connectés</Body>
              <Help>
                {sessions === null ? "Sessions momentanément indisponibles."
                  : `${sessions} session${sessions > 1 ? "s" : ""} active${sessions > 1 ? "s" : ""} sur vos appareils.`}
              </Help>
            </div>
            <Button size="s" variant="outline" tone="neutral" onClick={props.onManageSessions}>Gérer</Button>
          </div>
        </SettingToggleGroup>
      </div>
    </Panel>
  );
};
