"use client";
import { useEffect, useRef, useState } from "react";

import { messageClient } from "@/modules/messages/clients/messageClient";
import { receiveMessageSocket, socketSupported } from "@/modules/messages/lib/message-socket";

/** The messaging page keeps its own socket while it is visible, and a minute longer once the tab is hidden. */
const MESSAGING_PATH = "/messagerie";
/** Longer than the grace period of the messaging page, so that one tab never holds two sockets. */
export const HIDDEN_TAKEOVER_MS = 61_000;

/**
 * Keeps the messaging socket open wherever the agent is in the application, so that their contacts see them online
 * (the Message API reads presence from the open sockets). Signals are ignored: only the messaging page reads them.
 * The messaging page has its own socket while visible, so this one opens there only once the tab has stayed hidden
 * and that socket is closed, a hidden tab still being an open application. A closed session is renewed by one read
 * before reconnecting; a server that keeps refusing is left alone until the next focus or return of the network,
 * and a socket evicted by a 6th connection stays closed: presence never signs the agent out nor fights another tab.
 */
export function usePresenceSocket(signedIn: boolean, pathname: string) {
  const [hidden, setHidden] = useState(false);
  // A socket evicted by a 6th connection stays closed for the rest of the session, across effect restarts.
  const evicted = useRef(false);
  useEffect(() => {
    let timer: number | undefined;
    const read = () => {
      window.clearTimeout(timer);
      if (document.visibilityState !== "hidden") setHidden(false);
      else timer = window.setTimeout(() => setHidden(true), HIDDEN_TAKEOVER_MS);
    };
    read();
    document.addEventListener("visibilitychange", read);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", read);
    };
  }, []);
  useEffect(() => { if (!signedIn) evicted.current = false; }, [signedIn]);
  const onMessaging = pathname === MESSAGING_PATH || pathname.startsWith(`${MESSAGING_PATH}/`);
  const wanted = signedIn && (!onMessaging || hidden);
  useEffect(() => {
    if (!wanted || evicted.current || !socketSupported(window)) return undefined;
    const controller = new AbortController();
    let gaveUp = false;
    const connect = () => {
      gaveUp = false;
      void receiveMessageSocket({
        signal: controller.signal,
        onEvent: () => undefined,
        onState: () => undefined,
        onAuthenticationError: () => undefined,
        checkSession: () => messageClient.getCurrentUser(),
      }).then((outcome) => {
        if (outcome === "evicted") evicted.current = true;
        gaveUp = outcome === "unavailable" || outcome === "authentication";
      });
    };
    const retry = () => { if (gaveUp) connect(); };
    window.addEventListener("focus", retry);
    window.addEventListener("online", retry);
    connect();
    return () => {
      window.removeEventListener("focus", retry);
      window.removeEventListener("online", retry);
      controller.abort();
    };
  }, [wanted]);
}
