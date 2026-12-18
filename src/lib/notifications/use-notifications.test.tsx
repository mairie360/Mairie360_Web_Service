import { describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { NotificationRealtimeEvent } from '@mairie360/bff-mairie360-openapi/model';
import type { NotificationItem } from '@mairie360/lib-components/shell';
import { useNotifications, NOTIFICATION_POLL_MS, type NotificationPort } from './use-notifications';

const bff = vi.hoisted(() => ({
  getNotifications: vi.fn(),
  getNotificationsUnreadCount: vi.fn(),
  deleteNotificationsNotificationId: vi.fn(),
  deleteNotifications: vi.fn(),
  getGetNotificationsWsUrl: vi.fn(() => '/notifications/ws'),
}));
vi.mock('../bff-client', () => ({ bffMairie360: bff }));

const item = (id: string, title = `Notification ${id}`): NotificationItem => ({ id, title, category: 'projects', read: false, href: `/projets?task=${id}`, clickable: true, date: '2026-12-07T09:00:00Z' });

/** A port whose stream stays open until the test ends it (`end`) or the hook aborts it. */
function fakePort(overrides: Partial<NotificationPort> = {}) {
  let send: (event: NotificationRealtimeEvent) => void = () => undefined;
  let connect: () => void = () => undefined;
  let end: (outcome: string) => void = () => undefined;
  const port: NotificationPort = {
    list: vi.fn(async () => [item('1'), item('2')]),
    unreadCount: vi.fn(async () => 2),
    consume: vi.fn(async () => undefined),
    consumeAll: vi.fn(async () => undefined),
    stream: vi.fn(({ signal, onEvent, onConnected }) => new Promise((resolve) => {
      send = onEvent; connect = onConnected; end = resolve;
      signal.addEventListener('abort', () => resolve('aborted'));
    })),
    ...overrides,
  };
  return { port, send: (event: NotificationRealtimeEvent) => act(() => send(event)), connect: () => act(() => connect()), end: (outcome = 'unavailable') => act(() => end(outcome)) };
}

describe('MAIR-1399 useNotifications', () => {
  it('reads the badge at once, keeps it from the stream and lists the notifications when the panel opens', async () => {
    const { port, send } = fakePort();
    const { result } = renderHook(() => useNotifications(port));
    await waitFor(() => expect(result.current.count).toBe(2));
    expect(port.list).not.toHaveBeenCalled();
    act(() => result.current.openPanel());
    expect(result.current.open).toBe(true);
    await waitFor(() => expect(result.current.state).toBe('ready'));
    expect(result.current.items.map(({ id }) => id)).toEqual(['1', '2']);
    send({ type: 'NOTIFICATION', unreadCount: 3, notification: { id: 9, type: 'mention', label: 'Nina vous a mentionné', href: '/messagerie?conversation=4&message=9', actor: null, createdAt: '2026-12-07T10:00:00Z' } });
    expect(result.current.count).toBe(3);
    expect(result.current.items.map(({ id }) => id)).toEqual(['9', '1', '2']);
    send({ type: 'UNREAD_COUNT', unreadCount: 1 });
    expect(result.current.count).toBe(1);
    await waitFor(() => expect(port.list).toHaveBeenCalledTimes(2));
    act(() => result.current.closePanel());
    expect(result.current.open).toBe(false);
  });

  it('reads the badge and the open list again when the stream reconnects', async () => {
    const { port, connect } = fakePort();
    const { result } = renderHook(() => useNotifications(port));
    await waitFor(() => expect(port.unreadCount).toHaveBeenCalledTimes(1));
    connect();
    await waitFor(() => expect(port.unreadCount).toHaveBeenCalledTimes(2));
    expect(port.list).not.toHaveBeenCalled();
    act(() => result.current.openPanel());
    connect();
    await waitFor(() => expect(port.list).toHaveBeenCalledTimes(2));
  });

  it('consumes the rows the agent opens or marks read, and reads again when the BFF refuses', async () => {
    const refusing = vi.fn(async (id: string) => { if (id === '2') throw new Error('refused'); });
    const { port } = fakePort({ consume: refusing });
    const { result } = renderHook(() => useNotifications(port));
    act(() => result.current.openPanel());
    await waitFor(() => expect(result.current.items).toHaveLength(2));
    await act(() => result.current.consume([]));
    expect(refusing).not.toHaveBeenCalled();
    // A read that started before a deletion may answer after it: the open list is read again after every consumption.
    vi.mocked(port.list).mockResolvedValueOnce([item('2')]);
    await act(() => result.current.consume(['1']));
    await waitFor(() => expect(port.list).toHaveBeenCalledTimes(2));
    expect(result.current.items.map(({ id }) => id)).toEqual(['2']);
    expect(result.current.count).toBe(1);
    vi.mocked(port.list).mockResolvedValueOnce([item('2')]);
    await act(() => result.current.consume(['2']));
    await waitFor(() => expect(port.list).toHaveBeenCalledTimes(3));
    expect(port.unreadCount).toHaveBeenCalledTimes(2);
  });

  it('consumes everything at once, and reads the list again when the BFF refuses', async () => {
    const { port } = fakePort();
    const { result } = renderHook(() => useNotifications(port));
    act(() => result.current.openPanel());
    await waitFor(() => expect(result.current.items).toHaveLength(2));
    vi.mocked(port.list).mockResolvedValueOnce([]);
    await act(() => result.current.consumeAll());
    await waitFor(() => expect(port.list).toHaveBeenCalledTimes(2));
    expect(result.current.items).toEqual([]);
    expect(result.current.count).toBe(0);
    vi.mocked(port.list).mockResolvedValueOnce([item('3')]);
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.items).toHaveLength(1));
    vi.mocked(port.consumeAll).mockRejectedValueOnce(new Error('refused'));
    // What the BFF really holds now, including what arrived while the request was pending.
    vi.mocked(port.list).mockResolvedValueOnce([item('3'), item('4')]);
    await act(() => result.current.consumeAll());
    await waitFor(() => expect(result.current.items.map(({ id }) => id)).toEqual(['3', '4']));
  });

  it('reads the list again when a notification arrives while it is being read', async () => {
    const { port, send } = fakePort();
    let release: (value: ReturnType<typeof item>[]) => void = () => undefined;
    vi.mocked(port.list).mockImplementationOnce(() => new Promise((resolve) => { release = resolve; }));
    const { result } = renderHook(() => useNotifications(port));
    act(() => result.current.openPanel());
    vi.mocked(port.list).mockResolvedValueOnce([item('9'), item('1')]);
    send({ type: 'NOTIFICATION', unreadCount: 2, notification: { id: 9, type: 'mention', label: 'Nina vous a mentionné', href: '/messagerie?conversation=4&message=9', actor: null, createdAt: '2026-12-07T10:00:00Z' } });
    await act(async () => release([item('1')]));
    await waitFor(() => expect(result.current.items.map(({ id }) => id)).toEqual(['9', '1']));
  });

  it('shows the error state of the list when it cannot be read, and keeps the badge when it cannot', async () => {
    const { port } = fakePort({ list: vi.fn(async () => { throw new Error('down'); }), unreadCount: vi.fn(async () => { throw new Error('down'); }) });
    const { result } = renderHook(() => useNotifications(port));
    act(() => result.current.openPanel());
    await waitFor(() => expect(result.current.state).toBe('error'));
    expect(result.current.count).toBe(0);
  });

  it('polls the badge once the stream gave up, and stops on unmount', async () => {
    vi.useFakeTimers();
    try {
      const { port, end } = fakePort();
      const { unmount } = renderHook(() => useNotifications(port));
      await act(async () => { await Promise.resolve(); });
      end('unavailable');
      await act(async () => { await Promise.resolve(); });
      expect(port.unreadCount).toHaveBeenCalledTimes(1);
      await act(async () => { vi.advanceTimersByTime(NOTIFICATION_POLL_MS); });
      expect(port.unreadCount).toHaveBeenCalledTimes(2);
      unmount();
      await act(async () => { vi.advanceTimersByTime(NOTIFICATION_POLL_MS * 2); });
      expect(port.unreadCount).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('reads nothing and opens no stream while disabled', () => {
    const { port } = fakePort();
    renderHook(() => useNotifications(port, { enabled: false }));
    expect(port.unreadCount).not.toHaveBeenCalled();
    expect(port.stream).not.toHaveBeenCalled();
  });

  it('the shared port goes through the generated operations of the single BFF', async () => {
    const { bffNotificationPort } = await vi.importActual<typeof import('./use-notifications')>('./use-notifications');
    bff.getNotifications.mockResolvedValue({ data: { items: [{ id: 5, type: 'training_reminder', label: 'Formation à suivre', href: '/e-learning?course=2', actor: null, createdAt: '2026-12-07T09:00:00Z' }], nextBefore: null } });
    bff.getNotificationsUnreadCount.mockResolvedValue({ data: { unreadCount: 4 } });
    bff.deleteNotificationsNotificationId.mockResolvedValue({ status: 204 });
    bff.deleteNotifications.mockResolvedValue({ status: 204 });
    const signal = new AbortController().signal;
    expect(await bffNotificationPort.list(signal)).toEqual([{ id: '5', title: 'Formation à suivre', category: 'other', read: false, href: '/e-learning?course=2', clickable: true, date: '2026-12-07T09:00:00Z' }]);
    expect(bff.getNotifications).toHaveBeenCalledWith({ limit: 50 }, { signal });
    expect(await bffNotificationPort.unreadCount(signal)).toBe(4);
    await bffNotificationPort.consume('5');
    expect(bff.deleteNotificationsNotificationId).toHaveBeenCalledWith(5);
    await bffNotificationPort.consumeAll();
    expect(bff.deleteNotifications).toHaveBeenCalled();
    const controller = new AbortController();
    const opened: string[] = [];
    vi.stubGlobal('WebSocket', class { constructor(url: string) { opened.push(url); queueMicrotask(() => (this as unknown as { onclose: (e: { code: number }) => void }).onclose?.({ code: 4008 })); } close() {} });
    try {
      expect(await bffNotificationPort.stream({ signal: controller.signal, onEvent: () => undefined, onConnected: () => undefined })).toBe('evicted');
      expect(opened).toEqual([`ws://${window.location.host}/notifications/ws`]);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
