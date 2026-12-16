"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import { Button, ConfirmModal, DataTable, Pagination, Panel, StatusPill, UserIdentity, type DataTableColumn } from "@mairie360/lib-components/primitives";

import { administrationApi, USERS_PAGE_SIZE, type AdministrationUser, type AdministrationUsersPage } from '@/modules/administration/lib/administration-api';
import { administrationErrorMessage } from '@/modules/administration/lib/administration-error';
import { fullName, roleName } from '../../../UsersPanel';
import type { RunAction } from '../../../../types';
import { canResetTwoFactor, lastVerificationLabel, twoFactorBadge } from './agents-two-factor';

const emptyPage: AdministrationUsersPage = { users: [], page: 1, page_size: USERS_PAGE_SIZE, total: 0, total_pages: 0 };

/**
 * MAIR-1383 (« Sécurité » tab, A2 of MAIR-805): the method each active account configured, read with the users
 * list (`two_factor` of each row), and « Réinitialiser » for an agent who lost their phone. Inactive and suspended
 * accounts are left out, like in the artifact; an administrator never resets their own factor here.
 */
export function AgentsTwoFactorPanel({ busyAction, runAction, currentUserId }: { busyAction: string | null; runAction: RunAction; currentUserId: number | null }) {
  const [page, setPage] = useState(1);
  const [users, setUsers] = useState<AdministrationUsersPage>(emptyPage);
  const [state, setState] = useState<"loading" | "default" | "error">("loading");
  const [error, setError] = useState<string | null>(null);
  const [target, setTarget] = useState<AdministrationUser | null>(null);
  const revision = useRef(0);
  const locked = busyAction !== null;

  const load = useCallback(async (requested: number) => {
    const current = ++revision.current;
    setState("loading");
    try {
      const received = await administrationApi.listUsers({ status: "active", page: requested });
      if (current !== revision.current) return;
      setUsers(received);
      setState("default");
    } catch (reason) {
      if (current !== revision.current) return;
      setError(administrationErrorMessage(reason));
      setState("error");
    }
  }, []);
  useEffect(() => { void load(page); return () => { revision.current += 1; }; }, [load, page]);

  const reset = () => {
    if (!target) return;
    const user = target;
    void runAction(`reset-two-factor-${user.id}`, `Double authentification de ${fullName(user)} réinitialisée.`,
      () => administrationApi.resetUserTwoFactor(user.id), () => load(page))
      .then((success) => { if (success) setTarget(null); });
  };

  const columns: DataTableColumn<AdministrationUser>[] = [
    { key: "agent", header: "Agent", kind: "content", cell: (user) => <UserIdentity name={fullName(user)} email={user.email} size="l" /> },
    { key: "role", header: "Rôle", cell: (user) => roleName(user) },
    {
      key: "two_factor", header: "Double authentification", kind: "content",
      cell: (user) => { const badge = twoFactorBadge(user.two_factor); return <StatusPill label={badge.label} tone={badge.tone} dot size="s" />; },
    },
    { key: "verified", header: "Dernière vérification", cell: (user) => lastVerificationLabel(user.two_factor) },
    {
      key: "actions", header: "Actions", kind: "actions",
      cell: (user) => canResetTwoFactor(user.two_factor) && user.id !== currentUserId
        ? <Button variant="outline" tone="neutral" size="s" icon={RefreshCw} aria-label={`Réinitialiser la double authentification de ${fullName(user)}`} disabled={locked} onClick={() => setTarget(user)}>Réinitialiser</Button>
        : null,
    },
  ];
  const tableState = state === "loading" && users.users.length === 0 ? "loading" : state === "error" ? "error" : users.users.length === 0 ? "empty" : "default";
  return (
    <Panel className="administration-panel" title="Double authentification des agents" flush
      description="Méthode configurée par chaque compte. Réinitialiser supprime l’application et les codes de secours d’un agent qui a perdu son téléphone.">
      <DataTable<AdministrationUser> label="Double authentification des agents" columns={columns} rows={users.users} rowKey={(user) => String(user.id)} state={tableState} skeletonRows={4}
        stateProps={tableState === "error"
          ? { title: error ?? "Les comptes n’ont pas pu être chargés.", onRetry: () => void load(page) }
          : { title: "Aucun compte actif.", description: null }} />
      {users.total > users.users.length && (
        <Pagination variant="numbers" className="border-t border-[var(--mairie-border)] px-4 py-2.5" page={page} pageSize={users.page_size || USERS_PAGE_SIZE}
          total={users.total} loading={state === "loading" || locked} itemsLabel="agents" label="Pagination des agents" onChange={(next) => setPage(Math.max(1, next))} />
      )}
      <ConfirmModal role="alertdialog" open={target !== null} destructive={false}
        title={target ? `Réinitialiser la double authentification de ${fullName(target)} ?` : ""}
        message={target ? `Son application d’authentification et ses codes de secours sont supprimés et toutes ses sessions sont fermées. Ses passkeys sont conservées. Si la double authentification est obligatoire, ${target.first_name} devra en configurer une à sa prochaine connexion.` : ""}
        confirmLabel="Réinitialiser" busy={target !== null && busyAction === `reset-two-factor-${target.id}`}
        onCancel={() => setTarget(null)} onConfirm={reset} />
    </Panel>
  );
}
