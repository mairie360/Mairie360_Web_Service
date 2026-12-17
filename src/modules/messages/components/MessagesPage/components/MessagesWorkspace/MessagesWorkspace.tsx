'use client';

import { Messaging } from './components/Messaging';
import { ToastProvider } from "@mairie360/lib-components/primitives";
import { toMessagingUserId } from '@/modules/messages/lib/messaging-state';
import { MessagingShell, totalUnread } from './components/MessagingShell';
import { prepareMessagingScrollRegions } from './messaging-scroll-regions';
import { MobileConversationSwitch } from './components/MobileConversationSwitch';
import { MessagesBootstrapState } from './components/MessagesBootstrapState';
import { MessagesNotices } from './components/MessagesNotices';
import { MessagesReceptionDelayed } from './components/MessagesReceptionDelayed';
import { FeedbackToast } from './components/FeedbackToast';
import type { useMessagingController } from '../../use-messaging-controller';
import { useHydrated } from './use-hydrated';
import { useNarrowScreen } from './use-narrow-screen';

type MessagesWorkspaceProps = ReturnType<typeof useMessagingController>;

export function MessagesWorkspace({
  loading,
  currentUser,
  retryBootstrap,
  deletingConversation,
  error,
  dismissError,
  feedback,
  dismissFeedback,
  syncError,
  streamState,
  retryReception,
  selectionPending,
  threadPlaceholder,
  activeConversationId,
  showConversationList,
  displayedConversations,
  contacts,
  displayedMessages,
  mentionOptions,
  businessReferences,
  contextReference,
  removeContext,
  newMessageRequest,
  hasConfirmedThread,
  revealMessageId,
  messageRevealed,
  loadConversationMessages,
  mentionNotifications,
  markConversationRead,
  loadContacts,
  handleSendMessage,
  hasConfirmedMessages,
  handleReadVisibleMessages,
  handleAttach,
  handleAttachmentDownload,
  handleNewMessageSend,
  handleCreateGroup,
  handleConversationDelete,
  handleSearch,
  handleSuggestMentions,
  handleSuggestLinks,
  handleEditMessage,
  handleDeleteMessage,
  handleToggleReaction,
  handleLoadMembers,
  handleAddMembers,
  handleRemoveMember,
  handleLeaveConversation,
  toggleConversationList,
}: MessagesWorkspaceProps) {
  const hydrated = useHydrated();
  const threadHidden = useNarrowScreen() && showConversationList;
  return (
    <ToastProvider regionLabel="Notifications de la messagerie" placement="bottom-end">
    <MessagingShell
      currentUser={currentUser}
      unreadCount={currentUser ? totalUnread(displayedConversations) : 0}
      notifications={currentUser ? mentionNotifications : undefined}
      onOpenConversation={(conversationId) => {
        markConversationRead(conversationId);
        void loadConversationMessages(conversationId);
      }}
    >
      {/* The page is server-rendered: its controls only answer once React has hydrated it, which
          `data-hydrated` marks for the automated journeys (RGAA states, e2e) that click right away. */}
      <div className="messages-module-stack" data-hydrated={hydrated ? "true" : undefined}>
        {loading || !currentUser ? (
          <MessagesBootstrapState loading={loading} onRetry={retryBootstrap} />
        ) : (
          <>
            <MessagesReceptionDelayed state={streamState} onRetry={retryReception} />
            <MessagesNotices
              deletingConversation={deletingConversation}
              error={error}
              onDismissError={dismissError}
              syncError={syncError}
              pendingText={selectionPending ? threadPlaceholder : null}
            />

            {activeConversationId && (
              <MobileConversationSwitch
                showConversationList={showConversationList}
                onToggle={toggleConversationList}
              />
            )}
            <div
              className={`messages-module-frame${showConversationList ? " messages-list-open" : ""}`}
              ref={prepareMessagingScrollRegions}
            >
              <Messaging
                key={String(currentUser.id)}
                conversations={displayedConversations}
                contacts={contacts}
                messages={displayedMessages}
                mentionOptions={mentionOptions}
                businessReferences={businessReferences}
                contextReference={contextReference ?? undefined}
                onContextRemove={removeContext}
                newMessageRequest={newMessageRequest}
                activeConversationId={hasConfirmedThread ? activeConversationId : ""}
                currentUserId={toMessagingUserId(currentUser?.id)}
                // MAIR-1171: the thread picks its own empty state (no conversation / no selection); only the
                // loading text of a thread being opened is passed.
                emptyStateLabel={activeConversationId === "" || hasConfirmedThread ? undefined : threadPlaceholder}
                aria-busy={selectionPending}
                threadHidden={threadHidden}
                onConversationSelect={(conversation) => {
                  markConversationRead(conversation.id);
                  void loadConversationMessages(conversation.id);
                }}
                onNewMessageClick={() => void loadContacts()}
                onCreateGroupClick={() => void loadContacts()}
                onSendMessage={hasConfirmedThread ? handleSendMessage : undefined}
                onReadVisibleMessages={hasConfirmedThread && hasConfirmedMessages && !selectionPending ? handleReadVisibleMessages : undefined}
                onAttachmentDownload={handleAttachmentDownload}
                onAttach={handleAttach}
                onNewMessageSend={handleNewMessageSend}
                onCreateGroup={handleCreateGroup}
                onConversationDelete={deletingConversation || !hasConfirmedThread ? undefined : handleConversationDelete}
                onSearch={hasConfirmedThread ? handleSearch : undefined}
                revealMessageId={revealMessageId}
                onMessageRevealed={messageRevealed}
                onSuggestMentions={handleSuggestMentions}
                onSuggestLinks={handleSuggestLinks}
                onEditMessage={hasConfirmedThread ? handleEditMessage : undefined}
                onDeleteMessage={hasConfirmedThread ? handleDeleteMessage : undefined}
                onToggleReaction={hasConfirmedThread ? handleToggleReaction : undefined}
                onLoadMembers={hasConfirmedThread ? handleLoadMembers : undefined}
                onAddMembers={handleAddMembers}
                onRemoveMember={handleRemoveMember}
                onLeaveConversation={handleLeaveConversation}
                className="messages-module"
              />
            </div>
          </>
        )}
      </div>
    </MessagingShell>
    <FeedbackToast feedback={feedback} dismissFeedback={dismissFeedback} />
    </ToastProvider>
  );
}
