"use client";
import { KeyRound } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Body, ConfirmModal, CreatePasskeyButton, DataState, DataTable, DateTime, DeleteButton, IconChip, Panel, Text } from "@mairie360/lib-components/primitives";

import { deletePasskey, loadPasskeys } from '@/modules/settings/lib/settings-api';
import type { SettingsPasskey } from '@/modules/settings/lib/settings-api';
import { BffRequestError } from '@/modules/settings/lib/bff-client';
import { isWebAuthnSupported } from '@/modules/settings/lib/webauthn';
import { AddPasskeyDialog } from './components/AddPasskeyDialog';

export interface PasskeysSectionProps {
  onNotify: (message: string) => void;
  onFailure: (message: string) => void;
  /** The account has a second factor: its code can prove the account is the agent's before a passkey is added. */
  twoFactorEnabled?: boolean | null;
}

/**
 * « Passkeys » of the Security tab (MAIR-811, parcours S4): the agent's passkeys (name, manager, dates), « Créer une passkey »
 * (name, then the browser ceremony) and deletion after confirmation. When the mairie does not accept passkeys (403), the section
 * says so; a browser without WebAuthn cannot add one.
 */
export const PasskeysSection = ({ onNotify, onFailure, twoFactorEnabled }: PasskeysSectionProps) => {
  const [passkeys, setPasskeys] = useState<SettingsPasskey[] | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "unavailable">("loading");
  const [adding, setAdding] = useState(false);
  const [refused, setRefused] = useState(false);
  const [removing, setRemoving] = useState<SettingsPasskey | null>(null);
  const [busy, setBusy] = useState(false);
  const [supported, setSupported] = useState(false);
  useEffect(() => { setSupported(isWebAuthnSupported()); }, []);

  const read = useCallback(async () => {
    setState("loading");
    try { setPasskeys(await loadPasskeys()); setState("ready"); }
    catch { setState("unavailable"); }
  }, []);
  useEffect(() => { void read(); }, [read]);

  async function confirmRemoval() {
    if (!removing) return;
    setBusy(true);
    try {
      await deletePasskey(removing.id);
      onNotify(`Passkey « ${removing.label} » supprimée.`);
      setRemoving(null);
      void read();
    } catch (reason) {
      onFailure(reason instanceof BffRequestError && reason.status === 404 ? "Cette passkey n’existe plus." : "La passkey n’a pas pu être supprimée.");
      setRemoving(null);
      void read();
    } finally { setBusy(false); }
  }

  const rows = passkeys ?? [];
  // The dialogs stay outside the Panel: it replaces its children by its loading / empty / unavailable state.
  return (<>
    <Panel icon={KeyRound} title="Passkeys" className="settings-passkeys"
      description={<>
        Une passkey vous connecte sans mot de passe, avec l’empreinte, le visage ou le code de votre appareil.
        {/* In the description, not the content: the Panel replaces its content by the empty / unavailable state. */}
        {refused ? <Text tone="muted"> Votre mairie n’autorise pas les passkeys.</Text> : null}
        {!supported ? <Text tone="muted"> Ce navigateur ne permet pas de créer une passkey.</Text> : null}
      </>}
      state={state === "ready" ? "default" : state}
      stateProps={{ onRetry: () => void read(), title: state === "unavailable" ? "Passkeys indisponibles" : undefined }}>
      {/* MAIR-1258 (29/11 pass): « Créer une passkey » above the table, on the right, also over the empty state. */}
      {supported && !refused ? <div className="mb-4 flex justify-end" data-passkey-bar><CreatePasskeyButton onClick={() => setAdding(true)} /></div> : null}
      {rows.length ? (
        <DataTable<SettingsPasskey> label="Vos passkeys" rows={rows} rowKey={(passkey) => String(passkey.id)}
          columns={[
            { key: "label", header: "Nom", cell: (passkey) => (
              <span className="flex min-w-0 items-center gap-2.5"><IconChip icon={KeyRound} /><Body as="span" weight="semibold" className="truncate">{passkey.label}</Body></span>
            ) },
            { key: "provider", header: "Gestionnaire", cell: (passkey) => passkey.provider ?? "Inconnu" },
            { key: "created", header: "Ajoutée le", cell: (passkey) => <DateTime value={passkey.created_at} /> },
            { key: "used", header: "Dernière utilisation", cell: (passkey) => passkey.last_used_at ? <DateTime value={passkey.last_used_at} /> : "Jamais" },
            { key: "actions", header: "Actions", hideHeader: true, align: "end",
              cell: (passkey) => <DeleteButton size="s" variant="outline" label="Supprimer" aria-label={`Supprimer la passkey ${passkey.label}`} onClick={() => setRemoving(passkey)} /> },
          ]} />
      ) : <DataState size="s" state="empty" title="Aucune passkey" description="Ajoutez une passkey pour vous connecter sans mot de passe." />}
    </Panel>
      <AddPasskeyDialog open={adding} onClose={() => setAdding(false)} twoFactorEnabled={twoFactorEnabled}
        onAdded={(passkey) => { setAdding(false); onNotify(`Passkey « ${passkey.label} » ajoutée.`); void read(); }}
        onRefused={() => { setAdding(false); setRefused(true); }} />
      <ConfirmModal open={Boolean(removing)} destructive busy={busy} title="Supprimer cette passkey ?"
        message={removing ? `Vous ne pourrez plus vous connecter avec « ${removing.label} ».` : ""}
        confirmLabel="Supprimer" onCancel={() => setRemoving(null)} onConfirm={() => void confirmRemoval()} />
  </>);
};
