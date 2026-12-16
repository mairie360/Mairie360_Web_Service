import React from 'react';
import { IconButton, ToolTip, icons } from '@mairie360/lib-components/primitives';

import type { MessagingReaction } from '@/modules/messages/components/MessagesPage/components/MessagesWorkspace/components/Messaging/messaging-types';

export interface MessageReactionsProps {
  reactions: MessagingReaction[];
  outgoing: boolean;
  pending?: boolean;
  /** Adds or removes my reaction with this emoji. */
  onToggle?: (reaction: MessagingReaction) => void;
  /** « Ajouter une réaction »: opens the picker. */
  onAdd?: () => void;
}

/** « 👍 3, dont vous » — the accessible name of a reaction pill. */
export const reactionLabel = (reaction: MessagingReaction) =>
  `${reaction.emoji} ${reaction.count}${reaction.reactedByMe ? ', dont vous' : ''}`;

/** The tooltip of a pill: who reacted. */
export const reactionNames = (reaction: MessagingReaction) => {
  const names = reaction.userNames.filter(Boolean);
  if (names.length === 0) return reaction.count === 1 ? '1 agent' : `${reaction.count} agents`;
  const others = reaction.count - names.length;
  return others > 0 ? `${names.join(', ')} et ${others} autre${others > 1 ? 's' : ''}` : names.join(', ');
};

/**
 * MAIR-1170 (Figma F16): one pill per emoji under the bubble, a toggle button (`aria-pressed`, « 👍 3, dont vous »)
 * with the names in its lib `ToolTip`; mine is highlighted. « Ajouter une réaction » opens the picker.
 * MAIR-1381 (artifact `.react`): white pills of 26 px, fully rounded, a light border, the emoji at 14 px and the count
 * in small muted figures; « Ajouter une réaction » only shows on the hover or focus of the message.
 */
export const MessageReactions = ({ reactions, outgoing, pending = false, onToggle, onAdd }: MessageReactionsProps) => {
  if (reactions.length === 0) return null;
  return (
    <div data-message-reactions="" className={`flex flex-wrap items-center gap-[4px] ${outgoing ? 'justify-end self-end' : ''}`}>
      {reactions.map(reaction => (
        <ToolTip key={reaction.emoji} text={reactionNames(reaction)}>
          <button
            type="button"
            data-reaction=""
            aria-pressed={reaction.reactedByMe}
            aria-label={reactionLabel(reaction)}
            disabled={pending || !onToggle}
            className={`inline-flex h-[26px] items-center gap-[4px] rounded-full border px-[8px] text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--mairie-accent)] disabled:cursor-not-allowed ${
              reaction.reactedByMe
                ? 'border-[var(--mairie-accent)] bg-[var(--mairie-navigation-active-background)]'
                : 'border-[var(--mairie-border)] bg-[var(--mairie-surface)] enabled:hover:border-[var(--mairie-control-border)]'}`}
            onClick={() => onToggle?.(reaction)}
          >
            <span aria-hidden="true">{reaction.emoji}</span>
            <span
              aria-hidden="true"
              className={`text-xs font-semibold tabular-nums ${reaction.reactedByMe ? 'text-[var(--mairie-navigation-active-text)]' : 'text-[var(--mairie-muted)]'}`}
            >
              {reaction.count}
            </span>
          </button>
        </ToolTip>
      ))}
      {onAdd && (
        <span data-reaction-add="" className="opacity-0 transition-opacity focus-within:opacity-100 group-hover/bubble:opacity-100 group-focus-within/bubble:opacity-100">
          <ToolTip text="Ajouter une réaction">
            <IconButton icon={icons['smile-plus']} label="Ajouter une réaction" title="" size="xs" disabled={pending} onClick={onAdd} />
          </ToolTip>
        </span>
      )}
    </div>
  );
};
