"use client";
import { DataState } from "@mairie360/lib-components/primitives";

import type { AdministrationGroup, AdministrationGroupMember } from '@/modules/administration/lib/administration-api';
import { GroupCard } from './components/GroupCard';

/** The groups grid (cards of at least 280 px, four on a wide page, like the artifact) or its loading / unavailable / empty state. */
export const GroupsList = ({ groups, members = {}, loading, selectedId, onOpen }: {
  groups: AdministrationGroup[] | null;
  /** Members of each group, by id (see `useGroupMembers`). */
  members?: Record<number, AdministrationGroupMember[] | null>;
  loading: boolean;
  selectedId: number | null;
  onOpen: (groupId: number) => void;
}) => {
  if (groups === null) return loading
    ? <DataState state="loading" size="s" title="Chargement des groupes…" />
    : <DataState state="unavailable" size="s" role="status" title="Les groupes n’ont pas pu être chargés. Utilisez Actualiser pour réessayer." description={null} />;
  if (groups.length === 0) return <DataState state="empty" size="s" title="Aucun groupe pour le moment." description={null} />;
  return (
    <div className="grid gap-4 [grid-template-columns:repeat(auto-fill,minmax(280px,1fr))]">
      {groups.map((group) => <GroupCard key={group.id} group={group} members={members[group.id]} selected={selectedId === group.id} onOpen={onOpen} />)}
    </div>
  );
};
