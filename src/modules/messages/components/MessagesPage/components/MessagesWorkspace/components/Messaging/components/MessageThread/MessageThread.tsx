import React from 'react';
import { Button, DataState, Text, icons } from '@mairie360/lib-components/primitives';

import { DaySeparator } from './components/DaySeparator';
import { MessagingMessageBubble } from './components/MessagingMessageBubble';
import { NewMessagesSeparator } from './components/NewMessagesSeparator';
import { SystemNote } from './components/SystemNote';
import { UnreadMessagesPill } from './components/UnreadMessagesPill';
import { useUnreadTracking, type ThreadReadResult } from './use-unread-tracking';
import { messageExcerpt } from '../../messaging-model';
import type { MessagingAttachment, MessagingBusinessReference, MessagingContactId, MessagingEditPayload, MessagingMention, MessagingMessage, MessagingTagSuggestionSources } from '../../messaging-types';

export interface MessageThreadProps {
  hasConversation: boolean;
  messages: MessagingMessage[];
  /** A consumer placeholder (loading text, ready-made DataState); without it the thread picks its empty state. */
  emptyStateLabel?: React.ReactNode;
  /** MAIR-1171: conversations of the list, to tell « no conversation at all » from « nothing selected ». */
  conversationCount?: number;
  mentionOptions: MessagingMention[];
  businessReferenceOptions: MessagingBusinessReference[];
  onAttachmentDownload?: (attachment: MessagingAttachment, message: MessagingMessage) => Promise<void>;
  onBusinessReferenceClick?: (reference: MessagingBusinessReference) => void;
  /** MAIR-1160: key of the open conversation (null without one). */
  conversationKey?: string | null;
  /** MAIR-1160: unread messages of the open conversation, oldest first. */
  unreadIds?: string[];
  /** MAIR-1160: mark the conversation read (end of the thread reached by the agent, or thread without scroll). */
  onRead?: () => ThreadReadResult;
  /** MAIR-1162: my sends not confirmed yet (« Envoi… », « Non envoyé »), shown after the messages. */
  pendingMessages?: MessagingMessage[];
  onRetrySend?: (message: MessagingMessage) => void;
  /** MAIR-1162: last send state, spoken by the polite live region of the thread. */
  sendAnnouncement?: string;
  /** MAIR-1165: the agent, to word the system notes (« Vous avez ajouté… »). */
  currentUserId?: MessagingContactId;
  /** MAIR-1167: actions of a message (toolbar on hover / focus / long press) and the scroll to a quoted message. */
  onReact?: (message: MessagingMessage) => void;
  onReply?: (message: MessagingMessage) => void;
  onEdit?: (message: MessagingMessage) => void;
  onDelete?: (message: MessagingMessage) => void;
  onOpenQuote?: (messageId: MessagingContactId) => void;
  /** A `@person` tag of a message was activated (`data-mention-person` button): open that person's card. */
  onMentionPersonClick?: (person: { id: string; name: string }) => void;
  /** MAIR-1168: the message being edited in place, its save and cancel, and the suggestions of its edit box. */
  editingId?: MessagingContactId | null;
  onSaveEdit?: (message: MessagingMessage, payload: MessagingEditPayload) => Promise<boolean | void> | boolean | void;
  onCancelEdit?: () => void;
  suggestionSources?: MessagingTagSuggestionSources;
  /** MAIR-1170: adds or removes my reaction to a message. */
  onToggleReaction?: (message: MessagingMessage, emoji: string, add: boolean) => Promise<unknown> | unknown;
  /** MAIR-1381: the two actions of « Commencez à échanger » (no conversation at all), shown only when given. */
  onNewMessage?: () => void;
  onCreateGroup?: () => void;
}

const noMessages: MessagingMessage[] = [];

const noIds: string[] = [];

/** Centred empty state of the thread (MAIR-870, Figma F1); a ready-made DataState is rendered as is. */
const ThreadPlaceholder = ({ children }: { children: React.ReactNode }) => (
  <div className="flex h-full items-center justify-center text-center">
    {typeof children === 'string' ? <Text as="p" size="s" tone="muted">{children}</Text> : children}
  </div>
);

/**
 * MAIR-1171 (Figma F1 / F6): one illustrated visual per screen. No conversation at all: « Commencez à échanger »
 * (the list only says it in a short text); a list without selection: « Sélectionnez une conversation »; both are lib
 * `DataState` empty at size m (illustrated). An empty conversation: « Aucun message pour l'instant », size s (icon).
 * MAIR-1381 (artifact `renderThread`): without any conversation the thread has neither header nor composer, so its
 * state is the h2 of the area and offers « Nouveau message » and « Créer un groupe ».
 */
const defaultThreadState = (conversationCount: number, onNewMessage?: () => void, onCreateGroup?: () => void) => (conversationCount === 0
  ? (
    <DataState
      state="empty"
      size="m"
      titleAs="h2"
      title="Commencez à échanger"
      description="Écrivez à un agent ou réunissez plusieurs agents dans un groupe."
      action={onNewMessage || onCreateGroup ? (
        <>
          {onNewMessage && <Button icon={icons['message-square-plus']} label="Nouveau message" onClick={onNewMessage} />}
          {onCreateGroup && <Button variant="outline" tone="neutral" icon={icons['users-round']} label="Créer un groupe" onClick={onCreateGroup} />}
        </>
      ) : undefined}
    />
  )
  : <DataState state="empty" size="m" title="Sélectionnez une conversation" description="Choisissez une conversation dans la liste pour afficher ses messages." />);

/**
 * Scrollable message region; the ref lets the read action measure what is visible. MAIR-1160: opens on the first
 * unread message after the « Nouveaux messages » separator and floats the unread pill at its bottom.
 */
export const MessageThread = React.forwardRef<HTMLDivElement, MessageThreadProps>(({
  hasConversation, messages, emptyStateLabel, mentionOptions, businessReferenceOptions,
  onAttachmentDownload, onBusinessReferenceClick, conversationKey = null, unreadIds = noIds, onRead,
  pendingMessages = noMessages, onRetrySend, sendAnnouncement = '', conversationCount = 0, currentUserId,
  onReact, onReply, onEdit, onDelete, onOpenQuote, editingId = null, onSaveEdit, onCancelEdit, suggestionSources,
  onToggleReaction, onMentionPersonClick, onNewMessage, onCreateGroup,
}, ref) => {
  // MAIR-1167: a quote of a loaded message that was deleted reads « Message supprimé ».
  const deletedIds = React.useMemo(() => new Set(messages.filter((message) => message.deleted).map((message) => String(message.id))), [messages]);
  const byId = React.useMemo(() => new Map(messages.map((message) => [String(message.id), message])), [messages]);
  // A reply the BFF sent without its quote (a reply just sent through an older BFF) quotes the loaded message it
  // answers, never « Message supprimé ».
  const withQuote = (message: MessagingMessage): MessagingMessage => {
    if (message.citation === undefined || message.quoted) return message;
    const cited = byId.get(String(message.citation));
    return cited && !cited.deleted
      ? { ...message, quoted: { id: cited.id, authorId: cited.authorId, authorName: cited.authorName, excerpt: messageExcerpt(cited) } }
      : message;
  };
  const region = React.useRef<HTMLDivElement | null>(null);
  const setRegion = React.useCallback((node: HTMLDivElement | null) => {
    region.current = node;
    if (typeof ref === 'function') ref(node);
    else if (ref) ref.current = node;
  }, [ref]);
  const messageIds = React.useMemo(() => messages.map((message) => String(message.id)), [messages]);
  const incomingIds = React.useMemo(() => new Set(messages
    .filter((message) => message.direction !== 'outgoing' && message.kind !== 'system' && !message.deleted)
    .map((message) => String(message.id))), [messages]);
  const tracking = useUnreadTracking(
    region, hasConversation ? conversationKey : null, messageIds, unreadIds, onRead, incomingIds, pendingMessages.length,
  );

  return (
    // The tags are rendered in the message content by the page; one listener here opens the card of any of them.
    <div
      ref={setRegion}
      // MAIR-1381 (artifact `.th-body`): the thread on the page background, so that the white bubbles stand out;
      // 18 × 20 px around the messages, 14 px between them.
      className="flex min-h-[340px] flex-1 flex-col gap-[14px] overflow-y-auto bg-[var(--mairie-background)] px-[20px] py-[18px]"
      onClick={onMentionPersonClick ? (event) => {
        const tag = (event.target as Element).closest?.('[data-mention-person]');
        if (!(tag instanceof HTMLElement) || !region.current?.contains(tag)) return;
        onMentionPersonClick({ id: tag.dataset.mentionPerson ?? '', name: tag.dataset.mentionName ?? tag.textContent?.replace(/^@/, '') ?? '' });
      } : undefined}
    >
      {!hasConversation
        ? <ThreadPlaceholder>{emptyStateLabel ?? defaultThreadState(conversationCount, onNewMessage, onCreateGroup)}</ThreadPlaceholder>
        : messages.length === 0 && pendingMessages.length === 0
          ? <ThreadPlaceholder><DataState state="empty" size="s" title="Aucun message pour l’instant" /></ThreadPlaceholder>
          : [
            // MAIR-1253 (29/11 pass): a short thread sits at the bottom, next to the composer, like the artifact.
            // The negative margin cancels the gap after this empty element.
            <div key="thread-bottom-spacer" aria-hidden="true" data-thread-spacer className="-mb-[14px] mt-auto" />,
            ...messages.map((message, index) => (
            <React.Fragment key={message.id}>
              {message.dayLabel && message.dayLabel !== messages[index - 1]?.dayLabel && <DaySeparator label={message.dayLabel} />}
              {tracking.separatorBeforeId === String(message.id) && <NewMessagesSeparator />}
              {message.kind === 'system' ? (
                <SystemNote message={message} currentUserId={currentUserId} data-messaging-message-id={String(message.id)} />
              ) : <MessagingMessageBubble
                onAttachmentDownload={onAttachmentDownload}
                // « Nouveaux messages » opens a new block.
                message={{ ...withQuote(message), grouped: message.grouped && tracking.separatorBeforeId !== String(message.id) }}
                data-messaging-message-id={String(message.id)}
                mentionOptions={mentionOptions}
                businessReferenceOptions={businessReferenceOptions}
                onBusinessReferenceClick={onBusinessReferenceClick}
                onReact={onReact}
                onReply={onReply}
                onEdit={onEdit}
                onDelete={onDelete}
                onOpenQuote={onOpenQuote}
                quoteDeleted={message.citation !== undefined && deletedIds.has(String(message.citation))}
                editing={editingId !== null && String(editingId) === String(message.id)}
                onSaveEdit={onSaveEdit}
                onCancelEdit={onCancelEdit}
                suggestionSources={suggestionSources}
                onToggleReaction={onToggleReaction}
              />}
            </React.Fragment>
          ))]}
      {hasConversation && pendingMessages.map((message) => (
        <MessagingMessageBubble
          key={message.id}
          message={message}
          mentionOptions={mentionOptions}
          businessReferenceOptions={businessReferenceOptions}
          onRetrySend={onRetrySend ? () => onRetrySend(message) : undefined}
        />
      ))}
      <div className="sr-only" role="status" aria-live="polite">{sendAnnouncement}</div>
      {hasConversation && <UnreadMessagesPill count={tracking.remaining} visible={tracking.pillVisible} onClick={tracking.scrollToEnd} />}
    </div>
  );
});
MessageThread.displayName = 'MessageThread';
