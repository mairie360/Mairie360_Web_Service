import { useCallback, useEffect, useState } from "react";

import { administrationApi, type AdministrationGroup, type AdministrationGroupMember } from '@/modules/administration/lib/administration-api';

/** Members of each listed group; missing while unread, `null` when the read failed. */
export type GroupMembersById = Record<number, AdministrationGroupMember[] | null>;

/**
 * MAIR-1383 (artifact group cards: « N membres » and the avatars): the BFF lists the groups without their members, so
 * the members of each listed group are read in parallel (`GET /admin/groups/{id}/users`) once the groups are known.
 * `setMembers` keeps a group's entry in step with the members its drawer confirmed.
 */
export function useGroupMembers(groups: AdministrationGroup[] | null) {
  const [members, setAll] = useState<GroupMembersById>({});
  const key = groups?.map((group) => group.id).join(",") ?? "";
  useEffect(() => {
    if (!key) return;
    let current = true;
    const ids = key.split(",").map(Number);
    void Promise.all(ids.map(async (id) => {
      try { return [id, await administrationApi.listGroupUsers(id)] as const; } catch { return [id, null] as const; }
    })).then((entries) => { if (current) setAll(Object.fromEntries(entries)); });
    return () => { current = false; };
  }, [key]);
  const setMembers = useCallback((groupId: number, list: AdministrationGroupMember[]) => setAll((all) => ({ ...all, [groupId]: list })), []);
  return { members, setMembers };
}
