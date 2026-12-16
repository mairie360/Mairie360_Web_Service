import { ArrowDown } from 'lucide-react';
import { Icon } from '@mairie360/lib-components/primitives';

import { newMessagesLabel } from '@/modules/messages/components/MessagesPage/components/MessagesWorkspace/components/Messaging/messaging-model';

export interface UnreadMessagesPillProps {
  /** Unread messages not seen yet. */
  count: number;
  visible: boolean;
  onClick: () => void;
}

/** Accessible name of the pill: its text, then where it leads. */
export const unreadPillLabel = (count: number) => `${newMessagesLabel(count)}, aller aux derniers messages`;

/**
 * Floating pill at the bottom of the thread (MAIR-1160): « N messages non lus » brings the agent to the last message.
 * MAIR-1381 (artifact `.unread-pop`): a white, fully rounded 36 px pill with the pop shadow, its text and arrow in
 * the active green. It sticks to the bottom of the scrolling thread; its polite live region stays mounted so each
 * new count is announced without moving the focus.
 */
export const UnreadMessagesPill = ({ count, visible, onClick }: UnreadMessagesPillProps) => (
  // The negative margin cancels the gap of the thread before this zero-height row.
  <div className="pointer-events-none sticky bottom-[14px] z-10 -mt-[14px] flex h-0 items-end justify-center" role="status" aria-live="polite">
    {visible && count > 0 && (
      <button
        type="button"
        data-unread-pill=""
        aria-label={unreadPillLabel(count)}
        className="pointer-events-auto inline-flex h-[36px] items-center gap-[8px] whitespace-nowrap rounded-full border border-[var(--mairie-border)] bg-[var(--mairie-surface)] pl-[12px] pr-[16px] text-sm font-semibold text-[var(--mairie-navigation-active-text)] shadow-[var(--mairie-shadow-pop)] transition-colors hover:bg-[var(--mairie-navigation-active-background)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--mairie-accent)]"
        onClick={onClick}
      >
        <Icon icon={ArrowDown} size="s" className="text-[var(--mairie-accent)]" />
        <span>{newMessagesLabel(count)}</span>
      </button>
    )}
  </div>
);
