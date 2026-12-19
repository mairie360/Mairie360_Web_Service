"use client";
import { StatusPill, UserIdentity } from "@mairie360/lib-components/primitives";

import type { AdministrationUser } from '@/modules/administration/lib/administration-api';
import { accountStatuses, fullName } from '@/modules/administration/components/AdministrationPage/components/AdministrationConsole/components/UsersPanel';

/** MAIR-1262 (F15.x): one holder of a role: initials, name and e-mail, then the service and the state of the account. */
export function RoleMemberRow({ user }: { user: AdministrationUser }) {
  const status = accountStatuses[user.account_status];
  return (
    <li className="role-member flex items-center justify-between gap-3 rounded-lg border border-[var(--mairie-border)] px-3 py-2.5" data-user-id={user.id}>
      <UserIdentity name={fullName(user)} email={user.email} size="s" className="role-member-identity min-w-0" />
      <span className="flex shrink-0 flex-col items-end gap-1 text-right">
        <span className="role-member-service text-xs text-[var(--mairie-muted)]">{user.service?.name ?? "Aucun service"}</span>
        <StatusPill data-status={user.account_status} label={status.label} tone={status.tone} dot size="s" />
      </span>
    </li>
  );
}
