"use client";
import { useState } from "react";
import { PasswordField, SaveButton, SectionTitle } from "@mairie360/lib-components/primitives";

import { validatePassword } from '@/modules/settings/lib/settings-features';
import SettingsMutationForm from '@/modules/settings/components/SettingsPage/components/SettingsMutationForm';

export interface PasswordFormProps {
  busy: boolean;
  /** Clears the fields when leaving the Security tab (passwords live only in memory). */
  epoch: number;
  onInvalid: (message: string) => void;
  onSubmit: (current: string, next: string, done: () => void) => void;
  children?: React.ReactNode;
}

type PasswordKey = "current" | "next" | "confirmation";
const labels: Record<PasswordKey, string> = { current: "Mot de passe actuel", next: "Nouveau mot de passe", confirmation: "Confirmer le mot de passe" };
/** MAIR-1258 (29/11 pass): the artifact's help under the new password; the length is Core's rule (`validatePassword`). */
export const NEW_PASSWORD_HINT = "8 caractères minimum. Évitez les mots de passe courants, votre e-mail, votre prénom et votre nom.";

/** The password change card of the Security tab. */
export const PasswordForm = ({ busy, epoch, onInvalid, onSubmit, children }: PasswordFormProps) => {
  const [passwords, setPasswords] = useState({ current: "", next: "", confirmation: "" });
  const [cleared, setCleared] = useState(epoch);
  if (cleared !== epoch) { setCleared(epoch); setPasswords({ current: "", next: "", confirmation: "" }); }
  const field = (key: PasswordKey, hint?: string) => (
    <PasswordField key={key} name={key} id={`settings-password-${key}`} label={labels[key]} hint={hint} required autoComplete={key === "current" ? "current-password" : "new-password"} disabled={busy} value={passwords[key]} onChange={event => setPasswords(current => ({ ...current, [key]: event.target.value }))} />
  );
  return (
    <SettingsMutationForm className="settings-feature-card" data-form="password" onSubmit={event => {
      event.preventDefault();
      const error = validatePassword(passwords.current, passwords.next, passwords.confirmation);
      if (error) { onInvalid(error); return; }
      onSubmit(passwords.current, passwords.next, () => setPasswords({ current: "", next: "", confirmation: "" }));
    }}>
      <SectionTitle>Mot de passe</SectionTitle>
      {/* The current password on its own row, then the new one and its confirmation side by side, the help under the
          first column (artifact). */}
      <div className="mt-4 space-y-3">
        {field("current")}
        <div className="settings-password-pair grid gap-3 sm:grid-cols-2" data-password-pair>
          {field("next", NEW_PASSWORD_HINT)}
          {field("confirmation")}
        </div>
      </div>
      <SaveButton type="submit" label="Changer le mot de passe" variant="outline" tone="neutral" className="mt-4" disabled={busy} />
      {children}
    </SettingsMutationForm>
  );
};
