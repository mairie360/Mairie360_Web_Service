"use client";
import { Pencil, Users } from "lucide-react";
import { AvatarStack, Button, Caption, Help, StatusPill } from "@mairie360/lib-components/primitives";

import type { AdministrationGroup, AdministrationGroupMember } from '@/modules/administration/lib/administration-api';
import { groupColorToken, memberCountLabel, projectCountLabel } from '@/modules/administration/lib/group-colors';

export interface GroupCardProps {
  group: AdministrationGroup;
  /** The members of the group; `undefined` while unread, `null` when the read failed (no count nor avatars then). */
  members?: AdministrationGroupMember[] | null;
  selected: boolean;
  onOpen: (groupId: number) => void;
}

/**
 * MAIR-1383 (artifact group card): the name with the colour of the group (MAIR-923), its member count, its
 * description, its projects (F20), the avatars of its first members, then « Gérer les membres » and « Modifier »,
 * both opening the group's drawer (details and members live together there).
 */
export const GroupCard = ({ group, members, selected, onOpen }: GroupCardProps) => (
  <article data-group-id={group.id} data-group-color={group.color ?? "default"} data-selected={selected || undefined}
    className={"flex min-w-0 flex-col gap-1.5 rounded-[var(--mairie-radius-l)] border bg-[var(--mairie-surface)] p-4 shadow-[var(--mairie-shadow)] "
      + (selected ? "border-[var(--mairie-accent)]" : "border-[var(--mairie-border)]")}>
    <div className="flex items-start justify-between gap-2">
      <span className="flex min-w-0 items-start gap-2">
        <span aria-hidden="true" className="mt-[7px] size-2.5 shrink-0 rounded-[3px]" style={{ background: groupColorToken(group.color) }} />
        <h3 className="m-0 font-semibold text-[var(--mairie-text)]" style={{ fontSize: "var(--mairie-text-l)" }}>{group.name}</h3>
      </span>
      {members && <StatusPill label={memberCountLabel(members.length)} tone="neutral" size="s" />}
    </div>
    <Help className="line-clamp-2">{group.description || "Aucune description"}</Help>
    <Caption>{projectCountLabel(group.project_count)}</Caption>
    {members && (members.length
      ? <AvatarStack label={`Membres de ${group.name}`} people={members.map((member) => ({ name: `${member.first_name} ${member.last_name}`.trim() }))} max={4} size="s" />
      : <Caption>Aucun membre</Caption>)}
    <div className="mt-1.5 flex flex-wrap gap-2">
      <Button variant="outline" tone="neutral" size="s" icon={Users} aria-label={`Gérer les membres de ${group.name}`} onClick={() => onOpen(group.id)}>Gérer les membres</Button>
      <Button variant="ghost" tone="neutral" size="s" icon={Pencil} aria-label={`Modifier le groupe ${group.name}`} onClick={() => onOpen(group.id)}>Modifier</Button>
    </div>
  </article>
);
