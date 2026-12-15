"use client";
import { useState } from "react";
import { KeyRound } from "lucide-react";
import { FormActions, Panel, PasswordField } from "@mairie360/lib-components/primitives";

import { MIN_PASSWORD_LENGTH, validatePassword } from '@/modules/settings/lib/settings-features';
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
const placeholders: Partial<Record<PasswordKey, string>> = { next: "Saisir le nouveau mot de passe", confirmation: "Saisir à nouveau" };
const EMPTY = { current: "", next: "", confirmation: "" };
/** The artifact's help under the new password; the length is the API's rule (`MIN_PASSWORD_LENGTH`, MAIR-1384). */
export const NEW_PASSWORD_HINT = `${MIN_PASSWORD_LENGTH} caractères minimum. Évitez les mots de passe courants, votre e-mail, votre prénom et votre nom.`;

const changedStatus = (count: number) => count === 0
  ? "Aucune modification à enregistrer."
  : `${count} champ${count > 1 ? "s" : ""} modifié${count > 1 ? "s" : ""}.`;

/**
 * « Mot de passe » of the Security tab (MAIR-1384, artifact): the current password on its own row, the new one and its
 * confirmation side by side, then the Annuler / Enregistrer bar with the count of the fields filled in.
 */
export const PasswordForm = ({ busy, epoch, onInvalid, onSubmit, children }: PasswordFormProps) => {
  const [passwords, setPasswords] = useState(EMPTY);
  const [cleared, setCleared] = useState(epoch);
  if (cleared !== epoch) { setCleared(epoch); setPasswords(EMPTY); }
  const changed = (Object.keys(passwords) as PasswordKey[]).filter(key => passwords[key] !== "").length;
  const field = (key: PasswordKey, hint?: string) => (
    <PasswordField key={key} name={key} id={`settings-password-${key}`} label={labels[key]} hint={hint} placeholder={placeholders[key]} required
      autoComplete={key === "current" ? "current-password" : "new-password"} disabled={busy} value={passwords[key]}
      onChange={event => setPasswords(current => ({ ...current, [key]: event.target.value }))} />
  );
  return (
    <SettingsMutationForm className="settings-password-form" data-form="password" noValidate onSubmit={event => {
      event.preventDefault();
      const error = validatePassword(passwords.current, passwords.next, passwords.confirmation);
      if (error) { onInvalid(error); return; }
      onSubmit(passwords.current, passwords.next, () => setPasswords(EMPTY));
    }}>
      <Panel icon={KeyRound} title="Mot de passe" description={`Utilisez au moins ${MIN_PASSWORD_LENGTH} caractères.`} className="settings-password" fill divider>
        <div className="settings-password-fields">
          {field("current")}
          <div className="settings-field-grid" data-password-pair>
            {field("next", NEW_PASSWORD_HINT)}
            {field("confirmation")}
          </div>
        </div>
        <FormActions sticky dirty={changed > 0} status={changedStatus(changed)} busy={busy} saveLabel="Enregistrer" cancelLabel="Annuler"
          onCancel={() => setPasswords(EMPTY)} className="settings-password-actions" />
      </Panel>
      {children}
    </SettingsMutationForm>
  );
};
