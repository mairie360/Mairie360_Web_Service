'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { NotificationRealtimeEvent } from '@mairie360/bff-mairie360-openapi/model';
import type { NotificationItem } from '@mairie360/lib-components/shell';
import { bffMairie360 } from '../bff-client';
import { notificationItem, without, withNewest } from './notification-items';
import { receiveNotifications } from './notification-socket';

/** Notifications read when the bell opens: the newest page, as many as the lib list shows before « Afficher plus ». */
export const NOTIFICATION_PAGE_SIZE = 50;
/** Badge read again this often once the stream gave up (eviction, five failures), in ms. */
export const NOTIFICATION_POLL_MS = 60_000;

export type NotificationListState = 'ready' | 'loading' | 'error';

/** What the bell needs from the single BFF; the shared client by default, a fake in the tests. */
export interface NotificationPort {
  list: (signal: AbortSignal) => Promise<NotificationItem[]>;
  unreadCount: (signal: AbortSignal) => Promise<number>;
  consume: (id: string) => Promise<void>;
  consumeAll: () => Promise<void>;
  /** Keeps the stream open until `signal` aborts; resolves when it gave up. */
  stream: (handlers: { signal: AbortSignal; onEvent: (event: NotificationRealtimeEvent) => void; onConnected: () => void }) => Promise<unknown>;
}

const readCount = async (signal: AbortSignal) => {
  const { data } = await bffMairie360.getNotificationsUnreadCount({ signal });
  return data.unreadCount;
};

export const bffNotificationPort: NotificationPort = {
  list: async (signal) => {
    const { data } = await bffMairie360.getNotifications({ limit: NOTIFICATION_PAGE_SIZE }, { signal });
    return data.items.map(notificationItem);
  },
  unreadCount: readCount,
  consume: async (id) => { await bffMairie360.deleteNotificationsNotificationId(Number(id)); },
  consumeAll: async () => { await bffMairie360.deleteNotifications(); },
  stream: ({ signal, onEvent, onConnected }) => receiveNotifications({ signal, onEvent, onConnected, checkSession: readCount }),
};

/**
 * The bell of every screen (MAIR-1399): the badge read at once and kept by the stream, the list read when the panel
 * opens, and consuming (deleting) a notification when the agent opens it or marks it read. A failed read keeps what
 * is shown; a failed consumption reads the list again.
 */
export function useNotifications(port: NotificationPort = bffNotificationPort, { enabled = true }: { enabled?: boolean } = {}) {
  const [count, setCount] = useState(0);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [state, setState] = useState<NotificationListState>('loading');
  const [open, setOpen] = useState(false);
  const openRef = useRef(open);
  useEffect(() => { openRef.current = open; }, [open]);
  const listRead = useRef<AbortController | null>(null);

  // Bumped by every stream event: a read that started before an event cannot overwrite what the event said.
  const eventSeq = useRef(0);

  const refreshCount = useCallback(() => {
    const controller = new AbortController();
    const started = eventSeq.current;
    port.unreadCount(controller.signal).then((next) => {
      if (!controller.signal.aborted && eventSeq.current === started) setCount(next);
    }, () => undefined);
    return controller;
  }, [port]);

  const refreshList = useCallback(() => {
    listRead.current?.abort();
    const controller = new AbortController();
    listRead.current = controller;
    setState('loading');
    // An event that arrives while the list is read may be missing from the answer: read again until none did.
    const read = () => {
      const started = eventSeq.current;
      port.list(controller.signal).then((next) => {
        if (controller.signal.aborted) return;
        if (eventSeq.current !== started) { read(); return; }
        setItems(next);
        setState('ready');
      }, () => { if (!controller.signal.aborted) setState('error'); });
    };
    read();
  }, [port]);

  // The badge at once, then the stream; once the stream gave up, the badge on a timer.
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    const first = refreshCount();
    let timer: ReturnType<typeof setInterval> | undefined;
    const onEvent = (event: NotificationRealtimeEvent) => {
      eventSeq.current += 1;
      setCount(event.unreadCount);
      if (event.type === 'NOTIFICATION' && event.notification) {
        const item = notificationItem(event.notification);
        setItems((current) => withNewest(current, item));
      } else if (openRef.current) {
        refreshList();
      }
    };
    const onConnected = () => {
      refreshCount();
      if (openRef.current) refreshList();
    };
    void port.stream({ signal: controller.signal, onEvent, onConnected }).then(() => {
      if (controller.signal.aborted) return;
      timer = setInterval(() => refreshCount(), NOTIFICATION_POLL_MS);
    }, () => undefined);
    return () => {
      controller.abort();
      first.abort();
      listRead.current?.abort();
      if (timer) clearInterval(timer);
    };
  }, [enabled, port, refreshCount, refreshList]);

  const openPanel = useCallback(() => { setOpen(true); refreshList(); }, [refreshList]);
  const closePanel = useCallback(() => setOpen(false), []);

  /** Consumes `ids` (deletes them): gone from the list and the badge at once, read again when the BFF refuses. */
  const consume = useCallback(async (ids: string[]) => {
    if (!ids.length) return;
    setItems((current) => without(current, ids));
    setCount((current) => Math.max(0, current - ids.length));
    const results = await Promise.allSettled(ids.map((id) => port.consume(id)));
    if (results.some((result) => result.status === 'rejected')) refreshCount();
    // A list read that started before the deletion may answer after it: read again, which drops that answer.
    if (openRef.current) refreshList();
  }, [port, refreshCount, refreshList]);

  const consumeAll = useCallback(async () => {
    setItems([]);
    setCount(0);
    try {
      await port.consumeAll();
      if (openRef.current) refreshList();
    } catch {
      // Read again what is really left, which also holds what arrived meanwhile.
      refreshCount();
      if (openRef.current) refreshList();
    }
  }, [port, refreshCount, refreshList]);

  return { count, items, state, open, openPanel, closePanel, consume, consumeAll, retry: refreshList };
}
