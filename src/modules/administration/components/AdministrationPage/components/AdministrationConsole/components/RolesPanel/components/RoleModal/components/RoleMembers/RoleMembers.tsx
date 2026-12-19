"use client";
import { Users } from "lucide-react";
import { Button, DataState, PanelTitle } from "@mairie360/lib-components/primitives";

import { RoleMemberRow } from './components/RoleMemberRow';
import { useRoleMemberList } from './use-role-member-list';

export interface RoleMembersProps {
  /** The role whose holders are listed; `null` for a role not created yet. */
  roleId: number | null;
  /** « Voir dans l'onglet Utilisateurs »: closes the window and opens the users list filtered on the role. */
  onShowUsers?: (roleId: number) => void;
}

const accounts = (count: number) => `${count} compte${count > 1 ? "s" : ""}`;

/**
 * MAIR-1262 (Figma « Administration — Rôles », F15.1 to F16.4): right column of the role window, « Membres », the number
 * of accounts holding the role and, for each one, initials, name, service, e-mail and state. A new role or a role nobody
 * holds shows a message instead of the list.
 */
export function RoleMembers({ roleId, onShowUsers }: RoleMembersProps) {
  const { list, retry } = useRoleMemberList(roleId);
  const count = list.state === "ready" ? list.total : null;
  return (
    <section className="role-members flex min-w-0 flex-col gap-3" aria-labelledby="role-members-title">
      <div className="flex items-baseline justify-between gap-3">
        <PanelTitle id="role-members-title">Membres</PanelTitle>
        {count !== null && <span className="role-members-count text-sm text-[var(--mairie-muted)]">{accounts(count)}</span>}
      </div>
      {roleId === null ? (
        <DataState state="empty" size="s" title="Ce rôle n’a pas encore de membre." description="Créez-le, puis attribuez-le depuis l’onglet Utilisateurs." />
      ) : list.state === "loading" || list.state === "idle" ? (
        <DataState state="loading" size="s" title="Chargement des membres…" />
      ) : list.state === "error" ? (
        <DataState state="unavailable" size="s" role="status" title="Les membres de ce rôle n’ont pas pu être chargés." description={null} onRetry={retry} />
      ) : list.users.length === 0 ? (
        <DataState state="empty" size="s" title="Aucun compte n’a ce rôle." description={null} />
      ) : (
        <>
          <ul className="max-h-96 space-y-2 overflow-y-auto pr-1" aria-label="Membres du rôle">
            {list.users.map((user) => <RoleMemberRow key={user.id} user={user} />)}
          </ul>
          {list.total > list.users.length && (
            <p className="text-xs text-[var(--mairie-muted)]">{`Les ${list.users.length} premiers comptes sur ${list.total} sont affichés.`}</p>
          )}
        </>
      )}
      {roleId !== null && onShowUsers && (
        <Button type="button" variant="outline" tone="neutral" size="s" icon={Users} className="self-start" onClick={() => onShowUsers(roleId)}>
          Voir dans l’onglet Utilisateurs
        </Button>
      )}
    </section>
  );
}
