"use client";
import { createContext, useContext, useLayoutEffect } from "react";
import type { FrameUser } from "@/lib/frame-user";

/** What the section on screen adds to the shared shell. Every field is optional: the shell works without it. */
export interface FrameSlot {
  /** Account known by the section, used while the shell has none of its own. */
  user?: FrameUser;
  /** Commune named by the section's data, used while the instance configures none. */
  commune?: string;
  /** Unread messages shown on « Messagerie »; `null` or absent hides the badge. */
  unreadMessages?: number | null;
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
  const first = user?.first_name, last = user?.last_name, role = user?.role;
  // A layout effect: the shell is updated in the same paint as the section, so the header never lags behind it.
  useLayoutEffect(() => {
    setSlot({ user: first ? { first_name: first, ...(last ? { last_name: last, name: `${first} ${last}` } : {}), ...(role ? { role } : {}) } : undefined, commune, unreadMessages });
    return () => setSlot(null);
  }, [setSlot, first, last, role, commune, unreadMessages]);
}
