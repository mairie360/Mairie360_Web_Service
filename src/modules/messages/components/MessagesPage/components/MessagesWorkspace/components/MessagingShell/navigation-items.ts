/** Sum of the conversations' unread counts; invalid or negative values count as zero. */
export function totalUnread(conversations: ReadonlyArray<{ unreadCount?: number }>): number {
  return conversations.reduce((sum, item) =>
    sum + (Number.isSafeInteger(item.unreadCount) && (item.unreadCount ?? 0) > 0 ? item.unreadCount! : 0), 0);
}
