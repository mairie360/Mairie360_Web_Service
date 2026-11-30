"use client";
import { createContext, useContext, useLayoutEffect, useRef } from "react";
import type { FrameUser } from "@/lib/frame-user";

/** What the section on screen adds to the shared shell. Every field is optional: the shell works without it. */
export interface FrameSlot {
  /** Account known by the section (a first name or a display name), used while the shell has none of its own. */
  user?: Partial<FrameUser>;
  /** Commune named by the section's data, used while the instance configures none. */
  commune?: string;
  /** Unread messages shown on « Messagerie »; `null` or absent hides the badge. */
  unreadMessages?: number | null;
  /** Sign-out of the section, when it owns one; otherwise the shell hands off to the Login front. */
  onLogout?: () => void | Promise<unknown>;
  /**
   * The section's own search, driven from the shared header: the header lists the global results and keeps
   * « Rechercher « q » dans <scopeLabel> » as its first option, while the section filters on every keystroke.
   */
  search?: {
    scopeLabel: string; value: string; onChange: (query: string) => void; onSearch?: (query: string) => void;
    /** Name and placeholder of the field when the section's search has its own wording (« Rechercher un agent… »). */
    label?: string; placeholder?: string;
  };
  /** The section's own alerts: their count on the header bell, and the panel the section opens when it is clicked. */
  notifications?: { count: number; onOpen: () => void };
  /**
   * Modules the role of the session opens (MAIR-916), once the section knows them: the navigation only offers those
   * entries; the profile stays reachable whatever the role. Absent: every entry stays.
   */
  modules?: readonly string[];
}

export interface FrameContextValue {
  /** Message of a failed sign-out, empty otherwise: the section shows it with its own notices. */
  logoutError: string;
  setSlot: (slot: FrameSlot | null) => void;
}

const standalone: FrameContextValue = { logoutError: "", setSlot: () => undefined };

export const FrameContext = createContext<FrameContextValue>(standalone);

/** The shared shell as seen by a section; a section rendered outside the shell gets inert values. */
export const useAppFrame = () => useContext(FrameContext);

/** Hands the section's additions to the shell while the section is mounted, and takes them back afterwards. */
export function useFrameSlot(slot: FrameSlot) {
  const { setSlot } = useAppFrame();
  const { user, commune, unreadMessages } = slot;
  const first = user?.first_name, last = user?.last_name, name = user?.name, role = user?.role;
  // The latest sign-out of the section, without re-publishing the slot each time its identity changes.
  const logout = useRef(slot.onLogout);
  useLayoutEffect(() => { logout.current = slot.onLogout; });
  const ownsLogout = Boolean(slot.onLogout);
  const search = useRef(slot.search);
  useLayoutEffect(() => { search.current = slot.search; });
  const searchScope = slot.search?.scopeLabel, searchValue = slot.search?.value;
  const searchLabel = slot.search?.label, searchPlaceholder = slot.search?.placeholder;
  const openNotifications = useRef(slot.notifications?.onOpen);
  useLayoutEffect(() => { openNotifications.current = slot.notifications?.onOpen; });
  const notificationCount = slot.notifications?.count;
  const modules = slot.modules?.join(',');
  // A layout effect: the shell is updated in the same paint as the section, so the header never lags behind it.
  useLayoutEffect(() => {
    const full = name ?? (first && last ? `${first} ${last}` : undefined);
    setSlot({
      user: first || full ? { ...(first ? { first_name: first } : {}), ...(last ? { last_name: last } : {}), ...(full ? { name: full } : {}), ...(role ? { role } : {}) } : undefined,
      commune,
      unreadMessages,
      onLogout: ownsLogout ? () => logout.current?.() : undefined,
      search: searchScope === undefined ? undefined : {
        scopeLabel: searchScope,
        ...(searchLabel ? { label: searchLabel } : {}),
        ...(searchPlaceholder ? { placeholder: searchPlaceholder } : {}),
        value: searchValue ?? "",
        onChange: (query) => search.current?.onChange(query),
        onSearch: (query) => (search.current?.onSearch ?? search.current?.onChange)?.(query),
      },
      notifications: notificationCount === undefined ? undefined : { count: notificationCount, onOpen: () => openNotifications.current?.() },
      modules: modules === undefined ? undefined : modules.split(',').filter(Boolean),
    });
    return () => setSlot(null);
  }, [setSlot, first, last, name, role, commune, unreadMessages, ownsLogout, searchScope, searchValue, searchLabel, searchPlaceholder, notificationCount, modules]);
}
