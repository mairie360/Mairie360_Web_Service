import type { Notification, NotificationRealtimeEvent } from '@mairie360/bff-mairie360-openapi/model';
import type { NotificationItem } from '@mairie360/lib-components/shell';

/**
 * The notifications of the single BFF (MAIR-1398) as the lib bell lists them (MAIR-1399). The BFF already wrote the
 * sentence (`label`) and the page of this front that opens the exact object (`href`); this file only maps them onto
 * the lib `NotificationItem`. A notification is unread until it is consumed: consuming deletes it.
 */

/** Filter of the lib list each type belongs to. */
export const notificationCategory: Record<Notification['type'], NotificationItem['category']> = {
  mention: 'messages',
  task_assigned: 'projects',
  event_invited: 'calendar',
  training_reminder: 'other',
  login_alert: 'other',
};

/** A page of this front (`/projets?…`), never another origin nor a protocol-relative URL. */
export function localHref(href: string | null | undefined): string | undefined {
  if (typeof href !== 'string' || !/^\/(?![/\\])/.test(href) || /[\s\\]/.test(href)) return undefined;
  return href;
}

/** One notification of the BFF as a row of the lib list. */
export function notificationItem(notification: Notification): NotificationItem {
  const href = localHref(notification.href);
  return {
    id: String(notification.id),
    title: notification.label,
    category: notificationCategory[notification.type] ?? 'other',
    read: false,
    ...(href ? { href, clickable: true } : {}),
    date: notification.createdAt,
  };
}

/** `items` with `item` first, once: a frame of the stream may repeat a notification the list already holds. */
export function withNewest(items: readonly NotificationItem[], item: NotificationItem): NotificationItem[] {
  return [item, ...items.filter((existing) => existing.id !== item.id)];
}

/** `items` without the consumed ids. */
export function without(items: readonly NotificationItem[], ids: readonly string[]): NotificationItem[] {
  const consumed = new Set(ids);
  return items.filter((item) => !consumed.has(item.id));
}

const MAX_FRAME_LENGTH = 4096;

/** A frame of `GET /notifications/ws` the bell acts on; an unknown type or a malformed frame is ignored. */
export function parseNotificationFrame(data: unknown): NotificationRealtimeEvent | null {
  if (typeof data !== 'string' || data.length > MAX_FRAME_LENGTH) return null;
  let value: unknown;
  try { value = JSON.parse(data); } catch { return null; }
  if (!value || typeof value !== 'object') return null;
  const frame = value as Partial<NotificationRealtimeEvent>;
  if (typeof frame.unreadCount !== 'number' || !Number.isSafeInteger(frame.unreadCount) || frame.unreadCount < 0) return null;
  if (frame.type === 'UNREAD_COUNT') return { type: 'UNREAD_COUNT', unreadCount: frame.unreadCount };
  if (frame.type !== 'NOTIFICATION') return null;
  const notification = frame.notification as Partial<Notification> | undefined;
  if (!notification || typeof notification.id !== 'number' || typeof notification.label !== 'string'
    || typeof notification.createdAt !== 'string' || typeof notification.type !== 'string' || !Object.hasOwn(notificationCategory, notification.type)) return null;
  return { type: 'NOTIFICATION', unreadCount: frame.unreadCount, notification: notification as Notification };
}
