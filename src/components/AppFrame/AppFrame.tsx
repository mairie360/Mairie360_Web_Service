"use client";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { AccessibleShell, createBffSearchSource, defaultSidebarItems } from "@mairie360/lib-components/shell";

import type { FrameUser } from "@/lib/frame-user";
import { logoutAndRedirect } from "@/lib/logout";
import { forgetLegacyStoredJwt } from "@/lib/legacy-jwt-storage";
import { getActiveFrontHrefs } from "@/lib/navigation";
import { sectionLinkRoute } from "@/lib/section-navigation";
import { isFocusPath, sectionForPath } from "@/lib/sections";
import { bffNotificationPort, useNotifications, type NotificationPort } from "@/lib/notifications/use-notifications";
import { NotificationPanel } from "./components/NotificationPanel";
import { usePresenceSocket } from "@/lib/use-presence-socket";
import { FrameContext, type FrameSlot } from "./frame-context";

/**
 * Global search of the shared header: the lib source calls the same-origin `GET /search`, which the
 * contract proxy forwards to the BFF with the session. One instance, so the field keeps a stable source.
 */
export const frameSearchSource = createBffSearchSource();

export const LOGOUT_FAILED = "La déconnexion est temporairement indisponible.";

/** The unread count shown on « Messagerie »: a positive integer, nothing at 0 or when the count is unknown. */
export function unreadCount(unreadMessages: number | null | undefined): number | undefined {
  return typeof unreadMessages === "number" && Number.isSafeInteger(unreadMessages) && unreadMessages > 0 ? unreadMessages : undefined;
}

/**
 * Entries of the navigation: the lib defaults, « Formation » labelled « E-learning », and the unread count
 * on « Messagerie », drawn by the lib `Counter` (« 9+ » above nine) and named « Messagerie N à traiter ».
 * Administration stays admin-only (filtered by the shell from the trusted role).
 */
export function frameSidebarItems(unreadMessages?: number | null) {
  const count = unreadCount(unreadMessages);
  return defaultSidebarItems.map((item) => {
    if (item.id === "training") return { ...item, label: "E-learning" };
    if (item.id === "messages" && count) return { ...item, count };
    return item;
  });
}

/** The destinations of the shell, limited to the modules a role opens; the profile stays reachable whatever the role. */
export function hrefsForModules<T extends Record<string, string | undefined>>(hrefs: T, modules: readonly string[] | undefined): T {
  if (!modules) return hrefs;
  const opened = new Set(modules);
  return Object.fromEntries(Object.entries(hrefs).map(([entry, href]) => [entry, entry === "profile" || opened.has(entry) ? href : undefined])) as T;
}

export interface AppFrameProps {
  /** Account read by the root layout (`GET /me`); a section may complete it through its slot. */
  user?: FrameUser;
  /** Commune of the instance; a section may complete it through its slot. */
  commune?: string;
  /**
   * Modules the role of the session opens (MAIR-916), read by the root layout with the account (`GET /me`): the
   * navigation of every section only offers those. Unknown (no list in the session), every entry is offered.
   */
  modules?: readonly string[];
  /** The notifications of the bell (MAIR-1399): the single BFF by default, a fake in the tests. */
  notifications?: NotificationPort;
  children: ReactNode;
}

/**
 * The one shell of the single front, rendered by the root layout around every section: shared header,
 * navigation, global search and sign-out. The active entry and the shell class follow the route, and a
 * destination inside this front goes through the client router, so the shell stays in place between sections.
 */
export function AppFrame({ user, commune, modules, notifications, children }: AppFrameProps) {
  const pathname = usePathname();
  const router = useRouter();
  const section = sectionForPath(pathname);
  const [slot, setSlotState] = useState<FrameSlot | null>(null);
  const [logoutError, setLogoutError] = useState("");
  const setSlot = useCallback((next: FrameSlot | null) => setSlotState(next), []);
  const context = useMemo(() => ({ logoutError, setSlot }), [logoutError, setSlot]);
  // The bell of every screen (MAIR-1399), kept by the stream of the single BFF; not on a focused task.
  const focused = isFocusPath(pathname);
  const bell = useNotifications(notifications ?? bffNotificationPort, { enabled: !focused });
  const { closePanel } = bell;
  // Opening a notification opens its exact object through the client router; the lib list has already marked it
  // read (`onMarkRead`), which consumes it.
  const openNotification = useCallback((href: string) => {
    closePanel();
    router.push(href);
  }, [closePanel, router]);
  // The former fronts kept a copy of the session JWT in localStorage: wipe it once, whatever section opens first.
  useEffect(() => forgetLegacyStoredJwt(), []);
  // The account is confirmed once the root read or a section knows it: a later section that has no account yet
  // (its own read failed) does not end the session, so the presence socket stays open.
  const [accountConfirmed, setAccountConfirmed] = useState(false);
  if (!accountConfirmed && Boolean(user ?? slot?.user)) setAccountConfirmed(true);
  usePresenceSocket(accountConfirmed, pathname);
  // A link of a section to another one (a project of the dashboard, a course of the calendar…) is opened by the
  // client router like the navigation entries, so the shell stays in place instead of reloading the document.
  useEffect(() => {
    const openSectionLink = (event: MouseEvent) => {
      const route = sectionLinkRoute(event, window.location.href);
      if (!route) return;
      event.preventDefault();
      router.push(route);
    };
    document.addEventListener("click", openSectionLink);
    return () => document.removeEventListener("click", openSectionLink);
  }, [router]);
  // A focused task (the course screen of the e-learning) is its own page: no header, no navigation, its own main area.
  if (focused) return <FrameContext.Provider value={context}>{children}</FrameContext.Provider>;
  return (
    <AccessibleShell
      className={section.shellClassName}
      activeItem={section.id}
      hrefs={hrefsForModules(getActiveFrontHrefs(), modules)}
      user={user ?? slot?.user}
      // The shared header and navigation name the commune of the instance; without one, neither shows a commune.
      commune={commune ?? slot?.commune}
      sidebarProps={{ items: frameSidebarItems(slot?.unreadMessages) }}
      // Results open in their section, built by the lib from `hrefs`.
      searchSource={frameSearchSource}
      // A section with a search of its own drives it from the header field; the bell is the same on every screen.
      headerProps={{
        ...(slot?.search ? { searchScopeLabel: slot.search.scopeLabel, ...(slot.search.label ? { searchLabel: slot.search.label } : {}), ...(slot.search.placeholder ? { searchPlaceholder: slot.search.placeholder } : {}), searchValue: slot.search.value, onSearchChange: slot.search.onChange, onSearch: slot.search.onSearch } : {}),
        notificationCount: bell.count,
        onNotificationsClick: bell.openPanel,
      }}
      // A full-height section (the messaging) fills the main area and scrolls its own panels.
      mainLayout={section.mainLayout}
      onNavigate={(href) => router.push(href)}
      // The lib Header confirms first; the returned promise keeps « Se déconnecter » loading.
      onLogout={slot?.onLogout ?? (() => logoutAndRedirect().catch(() => setLogoutError(LOGOUT_FAILED)))}
    >
      <FrameContext.Provider value={context}>{children}</FrameContext.Provider>
      <NotificationPanel open={bell.open} items={bell.items} state={bell.state} onClose={bell.closePanel}
        onOpenItem={openNotification} onConsume={(ids) => void bell.consume(ids)} onConsumeAll={() => void bell.consumeAll()} onRetry={bell.retry} />
    </AccessibleShell>
  );
}
