import { useCallback, useEffect, useState } from "react";

import { administrationApi, type AdministrationUser } from '@/modules/administration/lib/administration-api';

/** The BFF pages the users by 20 at most: the window shows the first page, the users tab holds the whole list. */
export const ROLE_MEMBERS_PAGE_SIZE = 20;

export type RoleMemberList =
  | { state: "idle" }
  | { state: "loading" }
  | { state: "error" }
  | { state: "ready"; users: AdministrationUser[]; total: number };

/**
 * MAIR-1262: the holders of one role (the users list filtered by the role), read when the window opens on it. The answer
 * is kept with the read it belongs to, so another role (or a retry) shows « loading » until its own answer arrives.
 */
export function useRoleMemberList(roleId: number | null): { list: RoleMemberList; retry: () => void } {
  const [attempt, setAttempt] = useState(0);
  const [answer, setAnswer] = useState<{ key: string; list: RoleMemberList } | null>(null);
  const key = `${roleId}:${attempt}`;
  useEffect(() => {
    if (roleId === null) return;
    const controller = new AbortController();
    void (async () => {
      let list: RoleMemberList;
      try {
        const page = await administrationApi.listUsers({ roleId, pageSize: ROLE_MEMBERS_PAGE_SIZE }, controller.signal);
        list = { state: "ready", users: page.users, total: page.total };
      } catch {
        list = { state: "error" };
      }
      if (!controller.signal.aborted) setAnswer({ key, list });
    })();
    return () => controller.abort();
  }, [roleId, key]);
  const retry = useCallback(() => setAttempt((value) => value + 1), []);
  const list: RoleMemberList = roleId === null ? { state: "idle" } : answer?.key === key ? answer.list : { state: "loading" };
  return { list, retry };
}
