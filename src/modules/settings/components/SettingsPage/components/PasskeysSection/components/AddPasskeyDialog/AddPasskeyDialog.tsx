"use client";
import { useEffect, useState } from "react";
import { Button, ErrorAlert, Modal, PasswordField, TextField } from "@mairie360/lib-components/primitives";

import { passkeyOptions, registerPasskey } from '@/modules/settings/lib/settings-api';
import type { PasskeyProof, SettingsPasskey } from '@/modules/settings/lib/settings-api';
import { BffRequestError } from '@/modules/settings/lib/bff-client';
import { createPasskeyCredential, isCancellation } from '@/modules/settings/lib/webauthn';

export interface AddPasskeyDialogProps {
  open: boolean;
  onClose: () => void;
  onAdded: (passkey: SettingsPasskey) => void;
  /** The mairie does not accept passkeys (403). */
  onRefused: () => void;
  /** The account has a second factor: its code is offered as the proof instead of the password. */
  twoFactorEnabled?: boolean | null;
}

const LABEL_MAX = 100;
const PASSWORD_MAX = 255;
const CODE_MAX = 32;

/**
 * Parcours S4 « Ajouter une passkey »: the agent proves the account is theirs (current password, or a second-factor
 * code when they have one), names the passkey, then the browser creates it and the BFF registers it.
 */
export const AddPasskeyDialog = ({ open, onClose, onAdded, onRefused, twoFactorEnabled }: AddPasskeyDialogProps) => {
  const [label, setLabel] = useState("");
  const [labelError, setLabelError] = useState("");
  const [mode, setMode] = useState<"password" | "code">("password");
  const [proof, setProof] = useState("");
  const [proofError, setProofError] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (!open) { setLabel(""); setLabelError(""); setMode("password"); setProof(""); setProofError(""); setError(""); } }, [open]);
  const useCode = mode === "code" && Boolean(twoFactorEnabled);

  async function create() {
    const name = label.trim();
    const given = useCode ? proof.trim() : proof;
    let invalid = false;
    if (!given) { setProofError(useCode ? "Saisissez un code." : "Saisissez votre mot de passe actuel."); invalid = true; }
    if (!name) { setLabelError("Donnez un nom à cette passkey."); invalid = true; }
    else if (/[<>]/.test(name)) { setLabelError("Le nom ne doit pas contenir < ni >."); invalid = true; }
    if (invalid) return;
    const body: PasskeyProof = useCode ? { code: given } : { current_password: given };
    setBusy(true); setError("");
    try {
      const { options } = await passkeyOptions(body);
      const credential = await createPasskeyCredential(options);
      onAdded(await registerPasskey({ label: name, credential }));
    } catch (reason) {
      if (isCancellation(reason)) return;
      if (reason instanceof BffRequestError && reason.status === 422) {
        setProof("");
        setProofError(useCode ? "Code incorrect." : "Mot de passe incorrect.");
        return;
      }
      if (reason instanceof BffRequestError && reason.status === 403) { onRefused(); return; }
      if (reason instanceof BffRequestError && reason.status === 429) { setError("Trop de tentatives. Réessayez dans quelques minutes."); return; }
      setError(reason instanceof BffRequestError && reason.status === 409 ? "Cette passkey est déjà enregistrée sur votre compte." : "La passkey n’a pas pu être créée. Réessayez.");
    } finally { setBusy(false); }
  }

  function switchMode() {
    setMode(useCode ? "password" : "code");
    setProof(""); setProofError("");
  }

  return (
    <Modal open={open} onClose={onClose} title="Ajouter une passkey" size="s"
      description="Confirmez d’abord qu’il s’agit bien de vous : votre session seule ne suffit pas. Votre navigateur vous demandera ensuite l’empreinte, le visage ou le code de votre appareil."
      footer={<>
        <Button variant="outline" tone="neutral" onClick={onClose}>Annuler</Button>
        <Button onClick={() => void create()} loading={busy} disabled={busy}>Créer la passkey</Button>
      </>}>
      <div className="space-y-4">
        {error ? <ErrorAlert title={error} /> : null}
        {useCode
          ? <TextField label="Code de l’application ou code de secours" hint="Le code à 6 chiffres de votre application, ou un code de secours non utilisé."
              autoComplete="one-time-code" maxLength={CODE_MAX} required value={proof} error={proofError || undefined}
              onChange={(event) => { setProof(event.target.value); setProofError(""); }} />
          : <PasswordField label="Mot de passe actuel" autoComplete="current-password" maxLength={PASSWORD_MAX} required value={proof}
              error={proofError || undefined} onChange={(event) => { setProof(event.target.value); setProofError(""); }} />}
        {twoFactorEnabled
          ? <Button variant="link" size="s" onClick={switchMode}>{useCode ? "Utiliser plutôt mon mot de passe" : "Utiliser plutôt un code de double authentification"}</Button>
          : null}
        <TextField label="Nom de la passkey" hint="Pour la reconnaître dans la liste, par exemple « Ordinateur de la mairie »." maxLength={LABEL_MAX}
          required value={label} error={labelError || undefined} onChange={(event) => { setLabel(event.target.value); setLabelError(""); }} />
      </div>
    </Modal>
  );
};
