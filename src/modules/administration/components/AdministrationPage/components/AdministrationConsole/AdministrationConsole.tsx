"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { administrationApi } from '@/modules/administration/lib/administration-api';
import { usePageUrlState } from '@/lib/use-page-url-state';
import { consoleUrlSchema, usersQueryOf, usersUrlSchema } from '@/modules/administration/lib/administration-query';
import { readPageUrlState } from '@/lib/page-url-state';
import type { InitialConsole } from '@/modules/administration/lib/administration-response';
import { UsersPanel } from './components/UsersPanel';
import { RolesPanel } from './components/RolesPanel';
import { GroupsPanel } from './components/GroupsPanel';
import { SecurityPanel } from './components/SecurityPanel';
import { ConsoleHeader } from './components/ConsoleHeader';
import { ConsoleNotices } from './components/ConsoleNotices';
import { ConsoleMetrics } from './components/ConsoleMetrics';
import { ConsoleTabs } from './components/ConsoleTabs';
import { consoleMetrics, type AdministrationTabId } from './components/ConsoleTabs';
import { useAdministrationData } from './use-administration-data';
import type { RunAction } from './types';

/** Users actions that change the number of active accounts (« N actifs »). */
const ACTIVE_COUNT_ACTIONS = /^(create|update|delete|suspend|reactivate)-user/;

/** The administration console V2: header, notices, three counters, four tabs (with their counts) and the active panel. */
export function AdministrationConsole({ initialState, initialSearch, currentUserId = null }: { initialState?: InitialConsole; initialSearch?: string; currentUserId?: number | null }) {
  const [initial] = useState(initialState);
  const pageUrl = usePageUrlState(consoleUrlSchema, initialSearch);
  // Only a users panel present in the initial render may consume this receipt.
  const [usersSeed, setUsersSeed] = useState(() => initial && pageUrl.state.tab === "users" ? { page: initial.users, error: initial.usersError } : undefined);
  const consumeUsersSeed = useCallback(() => setUsersSeed(undefined), []);
  const data = useAdministrationData(initial, consumeUsersSeed);
  const { busyAction, loading, runAction } = data;
  const activeTab = pageUrl.state.tab as AdministrationTabId;
  const setActiveTab = (tab: AdministrationTabId) => pageUrl.update({ tab });
  // MAIR-1262: « Voir dans l'onglet Utilisateurs » of the role window: the users tab, its other filters cleared, on the role.
  const showRoleUsers = (roleId: number) => pageUrl.update({ tab: "users", role: String(roleId), usersSearch: "", status: "", usersPage: "1" });
  // MAIR-1421: the « Utilisateurs » counter and its « N actifs » caption both count the accounts of the list's search
  // (state and role filters aside): `search` is the search the total was read with, the active read uses the same one.
  const [initialCounted] = useState(() => {
    const query = usersQueryOf(readPageUrlState(initialSearch ?? "", usersUrlSchema));
    return { total: query.status || query.roleId ? null : initial?.users?.total ?? null, search: query.search ?? "" };
  });
  const [counted, setCounted] = useState(initialCounted);
  // MAIR-1515: the number of a former search is never shown. The list gives the total of the new one, except under a
  // state or role filter: the search is then counted by a read of its own (below).
  const listQuery = usersQueryOf(pageUrl.state);
  const listSearch = listQuery.search ?? "";
  const outdated = counted.search !== listSearch;
  const uncounted = outdated && Boolean(listQuery.status || listQuery.roleId);
  const usersTotal = outdated ? null : counted.total;
  // Bumped by a confirmed write (`null`): a count read before it is dropped and read again.
  const [countRevision, setCountRevision] = useState(0);
  const setUsersTotal = useCallback((total: number | null, search = "") => {
    if (total === null) setCountRevision((value) => value + 1);
    setCounted((current) => {
      const next = total === null ? { total: null, search: current.search } : { total, search };
      // The same count read again keeps its object: no second « N actifs » read for an unchanged total.
      return next.total === current.total && next.search === current.search ? current : next;
    });
  }, []);
  const [usersRefresh, setUsersRefresh] = useState(0);
  // Bumped after a users action that may change the active accounts: the « N actifs » read is done again.
  const [activeRevision, setActiveRevision] = useState(0);
  // « N actifs » under the users counter: the total of the active accounts of the same search, read with the same list
  // operation (one row) each time the counted total is known again; « — » until then. The server render's read is kept.
  // Kept with its search: it is never shown beside the total of another one.
  const [activeCount, setActiveCount] = useState({ total: initialCounted.total === null ? null : initial?.activeUsers ?? null, search: initialCounted.search });
  const activeUsers = activeCount.search === listSearch ? activeCount.total : null;
  // The server render's read covers the first (total, search, refresh) key: keyed rather than a one-shot flag, so the
  // StrictMode effect replay of that same key does not read again from the browser.
  const seededActiveKey = useRef<string | null>(typeof initial?.activeUsers === "number" && initialCounted.total !== null
    ? JSON.stringify([initialCounted.total, initialCounted.search, 0, 0]) : null);
  useEffect(() => {
    const key = JSON.stringify([counted.total, counted.search, usersRefresh, activeRevision]);
    if (seededActiveKey.current === key) return;
    seededActiveKey.current = null;
    setActiveCount({ total: null, search: counted.search });
    if (counted.total === null) return;
    let current = true;
    administrationApi.listUsers({ search: counted.search, status: "active", pageSize: 1 }).then((page) => { if (current) setActiveCount({ total: page.total, search: counted.search }); }, () => undefined);
    return () => { current = false; };
  }, [counted.total, counted.search, usersRefresh, activeRevision]);
  useEffect(() => {
    if (!uncounted) return;
    let current = true;
    administrationApi.listUsers({ search: listSearch, pageSize: 1 }).then((page) => { if (current) setUsersTotal(page.total, listSearch); }, () => undefined);
    return () => { current = false; };
  }, [uncounted, listSearch, setUsersTotal, usersRefresh, countRevision]);
  const locked = busyAction !== null;
  const runUsersAction: RunAction = async (key, successMessage, action, refresh) => {
    const done = await runAction(key, successMessage, action, refresh);
    if (done && ACTIVE_COUNT_ACTIONS.test(key)) setActiveRevision((value) => value + 1);
    return done;
  };

  return (
    <section className="administration-console min-w-0 space-y-6 text-[var(--mairie-text)]">
      <ConsoleHeader loading={loading} locked={locked} onRefresh={() => { setUsersRefresh((value) => value + 1); void data.loadAll(); }} />
      <ConsoleNotices authRequired={data.authRequired} loadError={data.loadError} notice={data.notice} actionError={data.actionError} refreshFailure={data.refreshFailure} busyAction={busyAction}
        onCloseNotice={data.clearNotice} onCloseError={data.clearActionError}
        onRetryRefresh={() => { if (data.refreshFailure) void runAction("retry-refresh", "Données actualisées.", data.refreshFailure.retry); }}
        onReconnect={() => void data.reconnect()} reconnecting={data.reconnecting} />
      <ConsoleMetrics metrics={consoleMetrics({ users: usersTotal, activeUsers: outdated ? null : activeUsers, roles: data.roles?.length, groups: data.groups?.length })} locked={locked} onOpen={setActiveTab} />
      <ConsoleTabs value={activeTab} locked={locked} counts={{ users: usersTotal, roles: data.roles?.length, groups: data.groups?.length }} onChange={setActiveTab} />
      {activeTab === "users" && (
        <UsersPanel initialPage={usersSeed?.page} initialError={usersSeed?.error} initialSearch={usersSeed ? initialSearch : undefined} onInitialReadConsumed={consumeUsersSeed}
          roles={data.roles ?? []} busyAction={busyAction} runAction={runUsersAction} onTotalChange={setUsersTotal} currentUserId={currentUserId} refreshSignal={usersRefresh} />
      )}
      {activeTab === "roles" && <RolesPanel roles={data.roles} loading={loading || busyAction === "refresh-roles"} busyAction={busyAction} runAction={runAction} refreshRoles={data.refreshRoles} onRoleDeleted={data.confirmRoleDeletion} onShowRoleUsers={showRoleUsers} />}
      {activeTab === "groups" && <GroupsPanel groups={data.groups} loading={loading || busyAction === "refresh-groups"} busyAction={busyAction} runAction={runAction} refreshGroups={data.refreshGroups} onGroupDeleted={data.applyGroupDeletion} />}
      {activeTab === "security" && <SecurityPanel busyAction={busyAction} runAction={runAction} currentUserId={currentUserId} />}
    </section>
  );
}
