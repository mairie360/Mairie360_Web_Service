"use client";
import { DataTable, DeleteIconButton, EditIconButton, Tag, type DataTableColumn } from "@mairie360/lib-components/primitives";

import type { AdministrationRole } from '@/modules/administration/lib/administration-api';
import { normalizeAppRole } from '@/modules/administration/lib/auth-session-model';

export interface RolesTableProps {
  roles: AdministrationRole[] | null;
  /** Holders of each role (MAIR-1383); missing or `null` until read: « — ». */
  members?: Record<number, number | null>;
  loading: boolean;
  locked: boolean;
  /** The role whose modal is open stays selected (F15). */
  selectedId: number | null;
  onOpen: (role: AdministrationRole) => void;
  onDelete: (role: AdministrationRole) => void;
  onRetry: () => void;
}

/** The administrator role stands out (purple tag), like in the users list. */
const isAdministratorRole = (role: AdministrationRole) => normalizeAppRole(role.name) === "Admin";

/**
 * F15 / MAIR-1383: the roles on the lib DataTable, with the artifact's columns (name as a tag, description, members,
 * actions); the row or its pencil opens the role modal (its modules live there), « Supprimer » keeps its own click.
 */
export function RolesTable({ roles, members = {}, loading, locked, selectedId, onOpen, onDelete, onRetry }: RolesTableProps) {
  const columns: DataTableColumn<AdministrationRole>[] = [
    {
      key: "name", header: "Nom", kind: "content",
      cell: (role) => isAdministratorRole(role)
        ? <Tag label={role.name} size="s" shape="pill" tone="purple" data-role="admin" />
        : <Tag label={role.name} size="s" shape="pill" />,
    },
    { key: "description", header: "Description", cell: (role) => role.description || "Sans description" },
    { key: "members", header: "Membres", cell: (role) => String(members[role.id] ?? "—") },
    {
      key: "actions", header: "Actions", kind: "actions",
      cell: (role) => (
        <span className="inline-flex gap-1">
          <EditIconButton size="s" label={`Modifier le rôle ${role.name}`} disabled={locked} onClick={() => onOpen(role)} />
          <DeleteIconButton size="s" label={`Supprimer ${role.name}`} disabled={locked} onClick={() => onDelete(role)} />
        </span>
      ),
    },
  ];
  const state = roles === null ? (loading ? "loading" : "error") : roles.length === 0 ? "empty" : "default";
  return (
    <DataTable<AdministrationRole> label="Rôles" columns={columns} rows={roles ?? []} rowKey={(role) => String(role.id)} state={state} skeletonRows={4}
      onRowClick={locked ? undefined : onOpen} rowLabel={(role) => `Modifier le rôle ${role.name}`}
      rowProps={(role) => ({ "aria-selected": role.id === selectedId, "data-role-id": role.id } as React.HTMLAttributes<HTMLTableRowElement>)}
      // Same level as the users tab: no titled panel between the page h1 and the state title (RGAA 9.1).
      stateProps={state === "error" ? { title: "Les rôles n’ont pas pu être chargés.", onRetry, titleAs: "h2" } : { title: "Aucun rôle disponible.", titleAs: "h2" }} />
  );
}
