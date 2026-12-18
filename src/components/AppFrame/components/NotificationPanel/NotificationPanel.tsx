"use client";
import { NotificationList } from "@mairie360/lib-components/primitives";
import type { NotificationItem } from "@mairie360/lib-components/shell";
import type { NotificationListState } from "@/lib/notifications/use-notifications";

export interface NotificationPanelProps {
  open: boolean;
  items: readonly NotificationItem[];
  state: NotificationListState;
  onClose: () => void;
  /** The agent opens a notification: its page opens (the lib marks it read first, through `onConsume`). */
  onOpenItem: (href: string, item: NotificationItem) => void;
  /** « Marquer comme lu » on some rows: they are consumed. */
  onConsume: (ids: string[]) => void;
  /** « Tout marquer comme lu »: every notification is consumed. */
  onConsumeAll: () => void;
  onRetry: () => void;
}

/**
 * The panel of the header bell, on every screen (MAIR-1399): the lib `NotificationList` in its drawer, the newest
 * first, grouped by day. A row opens the exact object of the notification; a read notification is consumed, so the
 * list only ever holds unread ones.
 */
export function NotificationPanel({ open, items, state, onClose, onOpenItem, onConsume, onConsumeAll, onRetry }: NotificationPanelProps) {
  return (
    <NotificationList
      variant="drawer"
      open={open}
      title="Notifications"
      items={items}
      state={state}
      onClose={onClose}
      onNavigate={onOpenItem}
      onMarkRead={onConsume}
      onMarkAllRead={onConsumeAll}
      onRetry={onRetry}
    />
  );
}
