import React from 'react';

/** Distance under which the thread counts as scrolled to its end. */
const BOTTOM_TOLERANCE = 4;
/** MAIR-1515: delay before asking again for a read that was not sent (nothing reaches the server until it is). */
const READ_RETRY_MS = 500;

const reducedMotion = (view: Window | null) =>
  !!view?.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** Scrolls the thread region (the DOM node, not React state). */
function scrollRegion(element: HTMLElement, top: number, behavior: ScrollBehavior) {
  if (typeof element.scrollTo === 'function') element.scrollTo({ top, behavior });
  else element.scrollTop = top;
}

/** `'dropped'`: no request was sent, the read is still to do. */
export type ThreadReadResult = void | 'dropped' | Promise<void | 'dropped'>;

export interface UnreadTracking {
  /** First unread message when the conversation was opened: the « Nouveaux messages » separator goes before it. */
  separatorBeforeId: string | null;
  /** Unread messages not seen yet (their bottom is under the visible part of the thread). */
  remaining: number;
  /** The pill is shown: unread messages are left and the end of the thread is not reached. */
  pillVisible: boolean;
  /** Pill click: smooth scroll to the last message (instant under prefers-reduced-motion), as an agent action. */
  scrollToEnd: () => void;
}

/**
 * MAIR-1160: reading of the open thread without the « Marquer comme lus » banner.
 * - At opening, the thread is placed on the first unread message (or at its end) by a programmatic scroll that never
 *   marks anything read.
 * - The count of the pill decreases as unread messages come into view.
 * - The conversation is marked read (`onRead`) when the agent reaches the end of the thread (wheel, touch, keyboard,
 *   pointer or the pill), or at once when the thread does not scroll.
 * - A read that was not sent (`onRead` missing or answering `'dropped'`) is asked again while the thread stays open at
 *   its end (MAIR-1515). A read that was sent is done, even refused: it is not repeated.
 * - A new message is followed only when the thread was already at its end; otherwise the position is kept and the
 *   pill counts it. My own send (a new pending bubble) always goes to the end.
 */
export function useUnreadTracking(
  region: React.RefObject<HTMLDivElement | null>,
  conversationKey: string | null,
  messageIds: string[],
  unreadIds: string[],
  onRead?: () => ThreadReadResult,
  incomingIds: ReadonlySet<string> = new Set(),
  pendingCount = 0,
): UnreadTracking {
  const [separatorBeforeId, setSeparatorBeforeId] = React.useState<string | null>(null);
  const [seen, setSeen] = React.useState<ReadonlySet<string>>(() => new Set());
  const [atBottom, setAtBottom] = React.useState(false);
  const openedKey = React.useRef<string | null>(null);
  const agentScroll = React.useRef(false);
  // The read asked by the rules below, and the one that was sent: `<conversation>:<unread ids>`.
  const wantedRead = React.useRef<string | null>(null);
  const readFor = React.useRef<string | null>(null);
  const readAttempt = React.useRef<symbol | null>(null);
  const readRetry = React.useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const sendReadRef = React.useRef<() => void>(() => {});
  // Where the thread was before the last render: a new message has already grown it when the effect runs.
  const atBottomRef = React.useRef(false);
  const followed = React.useRef(false);
  const knownIds = React.useRef<ReadonlySet<string>>(new Set());
  const knownPending = React.useRef(pendingCount);
  const [arrived, setArrived] = React.useState<string[]>([]);
  const idsKey = messageIds.join(',');
  const onReadRef = React.useRef(onRead);
  React.useLayoutEffect(() => { onReadRef.current = onRead; });
  const unreadKey = unreadIds.join(',');

  const measure = React.useCallback(() => {
    const element = region.current;
    if (!element) return { bottom: false, visible: [] as string[] };
    const bottom = element.scrollHeight - element.scrollTop - element.clientHeight <= BOTTOM_TOLERANCE;
    const limit = element.getBoundingClientRect().bottom;
    const visible = [...element.querySelectorAll<HTMLElement>('[data-messaging-message-id]')]
      .filter((node) => node.getBoundingClientRect().bottom <= limit + BOTTOM_TOLERANCE)
      .map((node) => node.dataset.messagingMessageId ?? '');
    return { bottom, visible };
  }, [region]);

  const readKey = conversationKey && unreadKey !== '' ? `${conversationKey}:${unreadKey}` : null;
  const sendRead = React.useCallback(() => {
    // The unread messages changed before the read asked for this thread was sent: it is still to do.
    if (readKey && wantedRead.current?.startsWith(`${conversationKey}:`) && readFor.current !== wantedRead.current) wantedRead.current = readKey;
    if (!readKey || wantedRead.current !== readKey || readFor.current === readKey || !onReadRef.current) return;
    // Scrolled away since the read was asked: reaching the end again asks for it.
    if (!measure().bottom) { wantedRead.current = null; return; }
    const attempt = Symbol('thread-read');
    readAttempt.current = attempt;
    readFor.current = readKey;
    void Promise.resolve(onReadRef.current()).then((result) => {
      if (result !== 'dropped' || readAttempt.current !== attempt) return;
      readFor.current = null;
      // The latest one: it sends nothing once another thread is open.
      clearTimeout(readRetry.current);
      readRetry.current = setTimeout(() => sendReadRef.current(), READ_RETRY_MS);
    });
  }, [conversationKey, readKey, measure]);
  React.useLayoutEffect(() => { sendReadRef.current = sendRead; }, [sendRead]);
  const markRead = React.useCallback(() => {
    wantedRead.current = readKey;
    sendRead();
  }, [readKey, sendRead]);

  const update = React.useCallback(() => {
    const { bottom, visible } = measure();
    setAtBottom(bottom);
    atBottomRef.current = bottom;
    if (visible.length) setSeen((current) => {
      const missing = visible.filter((id) => !current.has(id));
      return missing.length ? new Set([...current, ...missing]) : current;
    });
    if (bottom && (agentScroll.current || followed.current)) markRead();
  }, [measure, markRead]);

  // Opening a conversation: separator on the first unread message, programmatic placement (never a read).
  React.useLayoutEffect(() => {
    const element = region.current;
    if (!element || !conversationKey || messageIds.length === 0 || openedKey.current === conversationKey) return;
    openedKey.current = conversationKey;
    agentScroll.current = false;
    readFor.current = null;
    wantedRead.current = null;
    followed.current = false;
    knownIds.current = new Set(messageIds);
    knownPending.current = pendingCount;
    setArrived([]);
    setSeen(new Set());
    const first = unreadIds[0] ?? null;
    setSeparatorBeforeId(first);
    const target = first
      ? [...element.querySelectorAll<HTMLElement>('[data-messaging-message-id]')].find((node) => node.dataset.messagingMessageId === first) ?? null
      : null;
    scrollRegion(element, target
      ? Math.max(0, target.getBoundingClientRect().top - element.getBoundingClientRect().top + element.scrollTop - 48)
      : element.scrollHeight, 'auto');
    // A thread that does not scroll is read as soon as it is opened.
    // A thread that does not scroll is read as soon as it is opened (a thread without layout, hidden on a narrow
    // screen behind the list, is not).
    if (element.clientHeight > 0 && element.scrollHeight <= element.clientHeight + BOTTOM_TOLERANCE && first) markRead();
    update();
  // eslint-disable-next-line react-hooks/exhaustive-deps -- only the opening reads the ids and the pending count
  }, [region, conversationKey, messageIds.length, unreadIds, markRead, update]);

  React.useEffect(() => {
    if (!conversationKey) openedKey.current = null;
  }, [conversationKey]);

  // A read wanted before the thread could be read (its messages were not confirmed yet) is sent once it can.
  const readable = Boolean(onRead);
  React.useEffect(() => {
    if (readable) sendRead();
    return () => clearTimeout(readRetry.current);
  }, [readable, sendRead]);

  // New messages or a new unread set: follow the end of the thread if it was there, then measure again.
  React.useLayoutEffect(() => {
    const element = region.current;
    if (element && conversationKey && openedKey.current === conversationKey) {
      const last = messageIds.reduce((found, id, index) => (knownIds.current.has(id) ? index : found), -1);
      const added = messageIds.slice(last + 1);
      const sent = pendingCount > knownPending.current;
      knownIds.current = new Set([...knownIds.current, ...messageIds]);
      knownPending.current = pendingCount;
      if (sent || (added.length > 0 && atBottomRef.current)) {
        // Followed in front of the agent: it counts as read, unlike the placement at opening.
        if (element.clientHeight > 0 && element.ownerDocument.visibilityState === 'visible') followed.current = true;
        scrollRegion(element, element.scrollHeight, 'auto');
      } else {
        followed.current = false;
        const missed = added.filter((id) => incomingIds.has(id));
        if (missed.length) setArrived((current) => [...current, ...missed]);
      }
    }
    update();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `idsKey` and `pendingCount` are the events
  }, [idsKey, pendingCount, unreadKey, update]);

  React.useEffect(() => {
    const element = region.current;
    if (!element) return;
    const intent = () => { agentScroll.current = true; };
    const kinds = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;
    kinds.forEach((kind) => element.addEventListener(kind, intent, { passive: true }));
    element.addEventListener('scroll', update, { passive: true });
    return () => {
      kinds.forEach((kind) => element.removeEventListener(kind, intent));
      element.removeEventListener('scroll', update);
    };
  }, [region, update]);

  const scrollToEnd = () => {
    const element = region.current;
    if (!element) return;
    agentScroll.current = true;
    const behavior = reducedMotion(element.ownerDocument.defaultView) ? 'auto' : 'smooth';
    scrollRegion(element, element.scrollHeight, behavior);
    update();
  };

  const remaining = [...new Set([...unreadIds, ...arrived])].filter((id) => !seen.has(id) && messageIds.includes(id)).length;
  return { separatorBeforeId, remaining, pillVisible: remaining > 0 && !atBottom, scrollToEnd };
}
