import React from 'react';

import { joinClasses } from '../../messaging-style';
import { ConversationList } from './components/ConversationList';
import { ConversationSearch } from './components/ConversationSearch';
import { SidebarHeader } from './components/SidebarHeader';
import { filterConversations } from './filter-conversations';
import type { MessagingContactId, MessagingConversation } from '../../messaging-types';

export interface MessagingSidebarProps extends Omit<React.HTMLAttributes<HTMLElement>, 'title'> {
  conversations: MessagingConversation[];
  activeConversationId?: MessagingContactId;
  title?: React.ReactNode;
  searchPlaceholder?: string;
  searchValue?: string;
  newMessageLabel?: string;
  createGroupLabel?: string;
  emptyLabel?: React.ReactNode;
  /** MAIR-1171: short text of a list without any conversation (the thread shows the illustrated state). */
  noConversationsLabel?: React.ReactNode;
  onSearchValueChange?: (value: string) => void;
  onConversationSelect?: (conversation: MessagingConversation) => void;
  onNewMessageClick?: () => void;
  onCreateGroupClick?: () => void;
}

export const MessagingSidebar = ({
  conversations,
  activeConversationId,
  title = 'Messagerie',
  searchPlaceholder = 'Rechercher une conversation',
  searchValue,
  newMessageLabel = 'Nouveau message',
  createGroupLabel = 'Créer un groupe',
  emptyLabel = 'Aucune conversation trouvée.',
  noConversationsLabel = 'Aucune conversation pour l’instant.',
  onSearchValueChange,
  onConversationSelect,
  onNewMessageClick,
  onCreateGroupClick,
  className = '',
  ...props
}: MessagingSidebarProps) => {
  const [internalSearch, setInternalSearch] = React.useState('');
  const currentSearch = searchValue ?? internalSearch;

  const handleSearchChange = (nextValue: string) => {
    if (searchValue === undefined) {
      setInternalSearch(nextValue);
    }

    onSearchValueChange?.(nextValue);
  };

  // RGAA 9.2: the list is part of the page main area, not a complementary landmark nested in it.
  // MAIR-1381 (artifact `.msg-list`): the column has no background of its own (the white of the card); the title
  // and the search sit in a head ruled off from the list, whose lines take the whole width but 8 px.
  return (
    <div
      data-messaging-sidebar=""
      className={joinClasses(
        'flex min-h-0 flex-col border-b border-[var(--mairie-border)] bg-[var(--mairie-surface)] text-[var(--mairie-text)] lg:border-b-0 lg:border-r',
        className
      )}
      {...props}
    >
      <div data-messaging-sidebar-head="" className="flex shrink-0 flex-col gap-[12px] border-b border-[var(--mairie-border)] px-[14px] pb-[12px] pt-[14px]">
        <SidebarHeader
          title={title}
          newMessageLabel={newMessageLabel}
          createGroupLabel={createGroupLabel}
          onNewMessageClick={onNewMessageClick}
          onCreateGroupClick={onCreateGroupClick}
        />
        <ConversationSearch placeholder={searchPlaceholder} value={currentSearch} onChange={handleSearchChange} />
      </div>
      <ConversationList
        conversations={filterConversations(conversations, currentSearch)}
        activeConversationId={activeConversationId}
        emptyLabel={conversations.length === 0 ? noConversationsLabel : emptyLabel}
        onSelect={onConversationSelect}
      />
    </div>
  );
};
