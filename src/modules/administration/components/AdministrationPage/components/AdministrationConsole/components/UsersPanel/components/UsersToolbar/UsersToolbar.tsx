"use client";
import { type FormEvent } from "react";
import { CreateButton, FilterSelect, SearchField } from "@mairie360/lib-components/primitives";

import AdministrationMutationForm from '@/modules/administration/components/AdministrationPage/components/AdministrationConsole/components/AdministrationMutationForm';
import type { AccountStatus, AdministrationRole } from '@/modules/administration/lib/administration-api';
import { accountStatusOptions } from '../../users-model';

// The lib FilterSelect shows its bare name while nothing is chosen; the mockup reads « Rôle : tous ».
const filterLabel = (name: string, chosen: boolean) => chosen ? name : `${name} : tous`;

export interface UsersToolbarProps {
  searchInput: string;
  status: AccountStatus | "";
  roleId: number | null;
  roles: AdministrationRole[];
  locked: boolean;
  onType: (value: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  /** The cross of the search field (shown while it holds a value). */
  onClear?: () => void;
  onStatus: (status: AccountStatus | "") => void;
  onRole: (roleId: number | null) => void;
  onCreate: () => void;
}

/**
 * F01–F03: search on the name, the e-mail or the service (with its clearing cross, MAIR-1383), then the role and state filters (single-choice
 * menus, with the lib funnel icon like the artifact, MAIR-1259), « Nouvel utilisateur ». A filter without a choice reads
 * « Rôle : tous » / « Statut : tous ».
 */
export const UsersToolbar = ({ searchInput, status, roleId, roles, locked, onType, onSubmit, onClear, onStatus, onRole, onCreate }: UsersToolbarProps) => (
  <div className="flex flex-wrap items-end gap-3">
    {/* Like the mutation forms, the search has no HTML endpoint: read-only until the page is hydrated. */}
    <AdministrationMutationForm role="search" aria-label="Rechercher un utilisateur" onSubmit={onSubmit} className="min-w-0 flex-[1_1_280px]">
      <SearchField id="users-search" label="Rechercher" placeholder="Nom, e-mail ou service" maxLength={100} value={searchInput}
        onChange={(event) => onType(event.target.value)} onClear={onClear} />
    </AdministrationMutationForm>
    <FilterSelect<string> mode="menu" label={filterLabel("Rôle", roleId !== null)} allLabel="Tous les rôles" options={roles.map((role) => ({ value: String(role.id), label: role.name }))}
      value={roleId ? String(roleId) : ""} disabled={locked} onChange={(value) => onRole(value ? Number(value) : null)} />
    <FilterSelect<AccountStatus> mode="menu" label={filterLabel("Statut", status !== "")} allLabel="Tous les statuts" options={accountStatusOptions} value={status}
      disabled={locked} onChange={onStatus} />
    <CreateButton label="Nouvel utilisateur" className="sm:ml-auto" disabled={locked} onClick={onCreate} />
  </div>
);
