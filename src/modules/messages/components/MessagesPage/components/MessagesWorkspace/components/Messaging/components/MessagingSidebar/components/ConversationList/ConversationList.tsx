import React from 'react';
import { Text } from '@mairie360/lib-components/primitives';

import { MessagingConversationItem } from './components/MessagingConversationItem';
import type { MessagingContactId, MessagingConversation } from '@/modules/messages/components/MessagesPage/components/MessagesWorkspace/components/Messaging/messaging-types';

export interface ConversationListProps {
  conversations: MessagingConversation[];
  activeConversationId?: MessagingContactId;
  emptyLabel: React.ReactNode;
  onSelect?: (conversation: MessagingConversation) => void;
}

export const ConversationList = ({ conversations, activeConversationId, emptyLabel, onSelect }: ConversationListProps) => (
  // MAIR-1381 (artifact `.msg-items`): 8 px around the lines, 2 px between them.
  <div className="flex min-h-0 flex-1 flex-col gap-[2px] overflow-y-auto overflow-x-hidden p-[8px]">
    {conversations.length > 0 ? (
      conversations.map((conversation) => (
        <MessagingConversationItem
          key={conversation.id}
          conversation={conversation}
          active={conversation.id === activeConversationId}
          onClick={() => onSelect?.(conversation)}
        />
      ))
    ) : (
      // MAIR-870 (Figma F9): a muted lib Text, the search stays a local filter.
      // MAIR-1381: aligned on the left like the artifact's `.t-help` (12 px padding).
      <Text as="p" size="s" tone="muted" className="p-[12px]" data-empty-state="conversations">{emptyLabel}</Text>
    )}
  </div>
);
