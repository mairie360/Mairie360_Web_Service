import type { NotificationRealtimeEvent } from '@mairie360/bff-mairie360-openapi/model';
import { bffMairie360 } from '../bff-client';
import { parseNotificationFrame } from './notification-items';

/**
 * The stream of the bell (MAIR-1399): `GET /notifications/ws` of the published contract on this origin, relayed by
 * `server/ws-relay.cjs` to the single BFF. It carries no history: every `open` makes the caller read the badge (and
 * the list when it is shown) again, so what happened while the socket was closed is caught up by that read.
 * Same close codes as the messaging socket: `4001` asks for a REST read (which renews or ends the session), `4008`
 * (evicted by a sixth socket) stops, anything else reconnects with backoff, and five failures without an `open` stop.
 */

export const NOTIFICATION_SOCKET_CLOSE = { SESSION_ENDED: 4001, EVICTED: 4008, ABNORMAL: 1006, NORMAL: 1000 } as const;
export const NOTIFICATION_SOCKET_MAX_FAILURES = 5;

/** Why the stream stopped: the caller then reads the badge on a timer. */
export type NotificationStreamOutcome = 'aborted' | 'evicted' | 'unavailable';

/** The part of a browser `WebSocket` the client uses, so tests can drive it. */
export type NotificationSocket = Pick<WebSocket, 'onopen' | 'onmessage' | 'onclose' | 'onerror' | 'close'>;

/** The `/notifications/ws` route of the published contract on the page's own origin. */
export function notificationSocketUrl(location: { protocol: string; host: string }) {
  const path = bffMairie360.getGetNotificationsWsUrl();
  if (!/^\/(?!\/)/.test(path) || path.includes('\\')) throw new Error('La réception doit utiliser une route locale.');
  return `${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}${path}`;
}

/** `min(30 s, 1 s × 2^attempt)` ± 20 %, so the tabs do not reconnect at once. */
export function notificationReconnectDelay(attempt: number, random: () => number = Math.random) {
  const base = Math.min(30_000, 1_000 * 2 ** Math.max(0, attempt));
  return Math.round(base * (0.8 + 0.4 * Math.min(1, Math.max(0, random()))));
}

function sleep(milliseconds: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const abort = () => { clearTimeout(timer); reject(signal.reason); };
    const timer = setTimeout(() => { signal.removeEventListener('abort', abort); resolve(); }, milliseconds);
    signal.addEventListener('abort', abort, { once: true });
    if (signal.aborted) abort();
  });
}

function connectOnce(url: string, signal: AbortSignal, open: (url: string) => NotificationSocket, handlers: {
  onOpen: () => void; onEvent: (event: NotificationRealtimeEvent) => void;
}) {
  return new Promise<{ opened: boolean; code: number }>((resolve) => {
    let socket: NotificationSocket;
    try { socket = open(url); } catch { resolve({ opened: false, code: NOTIFICATION_SOCKET_CLOSE.ABNORMAL }); return; }
    let opened = false;
    const abort = () => socket.close(NOTIFICATION_SOCKET_CLOSE.NORMAL);
    signal.addEventListener('abort', abort, { once: true });
    socket.onopen = () => { opened = true; if (!signal.aborted) handlers.onOpen(); };
    socket.onmessage = ({ data }) => {
      if (signal.aborted) return;
      const event = parseNotificationFrame(data);
      if (event) handlers.onEvent(event);
    };
    socket.onerror = () => undefined; // A `close` always follows.
    socket.onclose = ({ code }) => { signal.removeEventListener('abort', abort); resolve({ opened, code }); };
    if (signal.aborted) abort();
  });
}

const defaultOpen = (url: string): NotificationSocket => new WebSocket(url);

/** Keeps the stream open until `signal` aborts (see the file comment). */
export async function receiveNotifications({
  signal, onEvent, onConnected, checkSession,
  location = window.location, open = defaultOpen, wait = sleep, random = Math.random,
}: {
  signal: AbortSignal;
  onEvent: (event: NotificationRealtimeEvent) => void;
  /** Every `open`: the caller reads the badge (and the open list) again. */
  onConnected: () => void;
  /** One authenticated REST read through the proxy, which renews the session or sends the agent to Login. */
  checkSession: (signal: AbortSignal) => Promise<unknown>;
  location?: { protocol: string; host: string };
  open?: (url: string) => NotificationSocket;
  wait?: (milliseconds: number, signal: AbortSignal) => Promise<void>;
  random?: () => number;
}): Promise<NotificationStreamOutcome> {
  // No socket API (server render, an old browser): the caller reads the badge on a timer.
  if (typeof WebSocket !== 'function' && open === defaultOpen) return 'unavailable';
  const url = notificationSocketUrl(location);
  let failures = 0;
  let sessionChecked = false;
  // Sequential on purpose: one socket at a time, each attempt waits for the previous one to close and for its delay.
  /* eslint-disable no-await-in-loop */
  while (!signal.aborted) {
    const { opened, code } = await connectOnce(url, signal, open, { onOpen: onConnected, onEvent });
    if (signal.aborted) return 'aborted';
    if (opened) { failures = 0; sessionChecked = false; }
    failures += 1;
    if (code === NOTIFICATION_SOCKET_CLOSE.EVICTED) return 'evicted';
    if ((code === NOTIFICATION_SOCKET_CLOSE.SESSION_ENDED || (code === NOTIFICATION_SOCKET_CLOSE.ABNORMAL && !opened)) && !sessionChecked) {
      sessionChecked = true;
      // A refused session ends in Login (the shared client navigates there); any other failure counts as one.
      await checkSession(signal).catch(() => undefined);
      if (signal.aborted) return 'aborted';
    }
    if (failures >= NOTIFICATION_SOCKET_MAX_FAILURES) return 'unavailable';
    try { await wait(notificationReconnectDelay(failures - 1, random), signal); } catch { return 'aborted'; }
  }
  /* eslint-enable no-await-in-loop */
  return 'aborted';
}
