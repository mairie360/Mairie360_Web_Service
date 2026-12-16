"use client";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { CancelButton, Checkbox, ConfirmModal, DataState, ErrorText, Help, Panel, SaveButton, StatusPill, formatDateTime } from "@mairie360/lib-components/primitives";

import AdministrationMutationForm from '@/modules/administration/components/AdministrationPage/components/AdministrationConsole/components/AdministrationMutationForm';
import { administrationApi, type TwoFactorPolicy, type TwoFactorPolicyRecord } from '@/modules/administration/lib/administration-api';
import type { RunAction } from '../../../../types';

const POLICY_KEYS = ["required", "passkey_allowed", "totp_allowed", "backup_codes_allowed"] as const;

/** The draft differs from the saved policy (« Modifications non enregistrées. »). */
export const policyChanged = (draft: TwoFactorPolicy, saved: TwoFactorPolicy) => POLICY_KEYS.some((key) => draft[key] !== saved[key]);

/** The database refuses a policy without a real method (passkey or application): checked before the call. */
export const METHOD_REQUIRED = "Choisissez au moins une méthode.";

/** « Dernière modification : 10 nov. 2026, 14:05. », or nothing when the BFF gives no date. */
export const lastChangeLabel = (updatedAt: string | null) => {
  const date = updatedAt ? formatDateTime(updatedAt, "medium") : null;
  return date ? `Dernière modification : ${date}.` : "";
};

/**
 * MAIR-1383 (« Sécurité » tab, A1 of MAIR-808): the second-factor policy of the instance, read with
 * `GET /admin/two-factor-policy` and saved with `PUT`. Making the second factor mandatory is confirmed first;
 * at least one method (passkey or application) stays allowed.
 */
export function TwoFactorPolicyPanel({ busyAction, runAction }: { busyAction: string | null; runAction: RunAction }) {
  const [saved, setSaved] = useState<TwoFactorPolicyRecord | null>(null);
  const [draft, setDraft] = useState<TwoFactorPolicy | null>(null);
  const [state, setState] = useState<"loading" | "default" | "error">("loading");
  const [methodError, setMethodError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const revision = useRef(0);
  const locked = busyAction !== null;

  const load = useCallback(async () => {
    const current = ++revision.current;
    setState("loading");
    try {
      const record = await administrationApi.readTwoFactorPolicy();
      if (current !== revision.current) return;
      setSaved(record);
      setDraft(record.policy);
      setMethodError(null);
      setState("default");
    } catch {
      if (current === revision.current) setState("error");
    }
  }, []);
  useEffect(() => { void load(); return () => { revision.current += 1; }; }, [load]);

  const set = (key: (typeof POLICY_KEYS)[number], value: boolean) => setDraft((current) => {
    if (!current) return current;
    const next = { ...current, [key]: value };
    if (next.passkey_allowed || next.totp_allowed) setMethodError(null);
    return next;
  });

  const save = () => {
    if (!draft) return;
    const policy = draft;
    void runAction("save-two-factor-policy", "Politique de double authentification enregistrée.", async () => {
      const record = await administrationApi.saveTwoFactorPolicy(policy);
      revision.current += 1;
      setSaved(record);
      setDraft(record.policy);
    }).then(() => setConfirming(false));
  };
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!draft || !saved) return;
    if (!draft.passkey_allowed && !draft.totp_allowed) { setMethodError(METHOD_REQUIRED); return; }
    if (draft.required && !saved.policy.required) { setConfirming(true); return; }
    save();
  };

  const dirty = Boolean(draft && saved && policyChanged(draft, saved.policy));
  return (
    <Panel className="administration-panel" title="Double authentification" description="Règle appliquée à tous les comptes de la mairie, à leur prochaine connexion.">
      {state === "loading" ? <DataState state="loading" size="s" title="Chargement de la politique…" />
        : state === "error" || !draft || !saved ? <DataState state="error" size="s" title="Politique indisponible" description="Le service de sécurité ne répond pas. Réessayez dans un instant." onRetry={() => void load()} />
        : (
          <AdministrationMutationForm onSubmit={submit} aria-label="Politique de double authentification" className="flex flex-col gap-4">
            <Checkbox label={<strong>Rendre la double authentification obligatoire</strong>} checked={draft.required} disabled={locked}
              hint="Chaque agent sans méthode devra en configurer une à sa prochaine connexion, avant d’accéder aux modules."
              onChange={(event) => set("required", event.target.checked)} />
            <fieldset className="m-0 grid gap-2.5 border-0 p-0">
              <legend className="mb-2 p-0 text-sm font-medium">Méthodes autorisées</legend>
              <Checkbox label={<span className="inline-flex flex-wrap items-center gap-2">Passkey <StatusPill label="Très fiable" tone="success" size="xs" /></span>}
                checked={draft.passkey_allowed} disabled={locked} onChange={(event) => set("passkey_allowed", event.target.checked)} />
              <Checkbox label={<span className="inline-flex flex-wrap items-center gap-2">Application d’authentification <StatusPill label="Fiable" tone="info" size="xs" /></span>}
                checked={draft.totp_allowed} disabled={locked} onChange={(event) => set("totp_allowed", event.target.checked)} />
              {methodError && <ErrorText role="alert">{methodError}</ErrorText>}
              <Help>SMS et e-mail ne sont pas proposés : ils peuvent être interceptés.</Help>
            </fieldset>
            <Checkbox label={<strong>Autoriser les codes de secours</strong>} checked={draft.backup_codes_allowed} disabled={locked}
              hint="En cas de perte du téléphone. Chaque code ne sert qu’une fois."
              onChange={(event) => set("backup_codes_allowed", event.target.checked)} />
            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--mairie-border)] pt-3.5">
              <Help className="mr-auto">{dirty ? "Modifications non enregistrées." : lastChangeLabel(saved.updatedAt)}</Help>
              <CancelButton disabled={!dirty || locked} onClick={() => { setDraft(saved.policy); setMethodError(null); }} />
              <SaveButton type="submit" label="Enregistrer" disabled={!dirty || locked} loading={busyAction === "save-two-factor-policy"} />
            </div>
          </AdministrationMutationForm>
        )}
      <ConfirmModal role="alertdialog" open={confirming} destructive={false} title="Rendre la double authentification obligatoire ?"
        message="Chaque agent sans méthode devra en configurer une à sa prochaine connexion, avant d’accéder aux modules. Les sessions en cours ne sont pas fermées."
        confirmLabel="Rendre obligatoire" busy={busyAction === "save-two-factor-policy"} onCancel={() => setConfirming(false)} onConfirm={save} />
    </Panel>
  );
}
