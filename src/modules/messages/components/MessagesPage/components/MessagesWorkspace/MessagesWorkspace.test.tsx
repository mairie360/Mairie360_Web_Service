import { describe, it, expect, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
vi.mock('@/modules/messages/lib/auth-session', async (importOriginal) => ({
  normalizeAppRole: (await importOriginal<typeof import('@/modules/messages/lib/auth-session')>()).normalizeAppRole,
  useAuthSession: () => ({ user: { name: 'Agent' }, isAdmin: false }), logoutAndReload: vi.fn(),
}));
const controller = { streamState: 'idle', retryReception: vi.fn(), loading: true, currentUser: null, bootstrapError: null, retryBootstrap: vi.fn(), deletingConversation: null, error: null, feedback: null, dismissFeedback: vi.fn(), syncError: null, selectionPending: false, threadPlaceholder: '', activeConversationId: undefined, showConversationList: true, displayedConversations: [], contacts: [], displayedMessages: [], mentionOptions: [], businessReferences: [], hasConfirmedThread: false, loadConversationMessages: vi.fn(), loadContacts: vi.fn(), handleSendMessage: vi.fn(), hasConfirmedMessages: false, handleReadVisibleMessages: vi.fn(), handleNewMessageSend: vi.fn(), handleCreateGroup: vi.fn(), handleConversationDelete: vi.fn(), toggleConversationList: vi.fn() } as never;

import { MessagesWorkspace } from './MessagesWorkspace';
import { AppFrame } from '@/components/AppFrame';
import { resetNavigation } from '@tests/component/next-navigation';
import { defaultMessagingConversations, defaultMessagingMessages } from '@tests/component/messaging/messaging-fixtures';

type Props = React.ComponentProps<typeof MessagesWorkspace>;
/** The workspace once the messaging is read: an agent, their conversations and the open thread. */
const loaded = (overrides: Record<string, unknown> = {}) => ({
  ...(controller as unknown as Props),
  loading: false,
  currentUser: { id: 'user-1', name: 'Claire Martin', role: 'Responsable' },
  displayedConversations: defaultMessagingConversations,
  displayedMessages: defaultMessagingMessages,
  activeConversationId: defaultMessagingConversations[0].id,
  hasConfirmedThread: true,
  hasConfirmedMessages: true,
  markConversationRead: vi.fn(),
  loadConversationMessages: vi.fn(),
  toggleConversationList: vi.fn(),
  ...overrides,
}) as unknown as Props;

describe('MessagesWorkspace', () => {
  it('shows the bootstrap state while loading, then the unavailable wording with the error', () => {
    const { rerender } = render(<MessagesWorkspace {...(controller as unknown as React.ComponentProps<typeof MessagesWorkspace>)} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Chargement de la messagerie' })).toBeInTheDocument();
    rerender(<MessagesWorkspace {...(controller as unknown as React.ComponentProps<typeof MessagesWorkspace>)} loading={false} bootstrapError="BFF injoignable" />);
    expect(screen.getByRole('heading', { level: 1, name: 'Messagerie indisponible' })).toBeInTheDocument();
    // MAIR-865: the lib ToastProvider also mounts an empty hidden role="alert" region.
    expect(screen.getAllByRole('alert').filter((node) => !node.closest('[data-m360-component~="ToastProvider"]')).map((node) => node.textContent)).toEqual([expect.stringContaining('BFF injoignable')]);
  });

  // The prod RGAA gate clicked « + », the emoji and mention buttons of the server-rendered page before
  // React had hydrated it, so the clicks did nothing; the states now wait for this marker first.
  it('MAIR-1204: marks the module stack as hydrated only once React runs in the browser', () => {
    const ready = { ...(controller as unknown as React.ComponentProps<typeof MessagesWorkspace>), loading: false, bootstrapError: null };
    expect(renderToString(<MessagesWorkspace {...ready} />)).not.toContain('data-hydrated');
    const { container } = render(<MessagesWorkspace {...ready} />);
    expect(container.ownerDocument.querySelector('.messages-module-stack')).toHaveAttribute('data-hydrated', 'true');
  });

  it('shows the conversations of the agent and opens the one that is chosen, marking it read', () => {
    const props = loaded();
    render(<MessagesWorkspace {...props} />);
    const list = document.querySelector('[data-messaging-sidebar]') as HTMLElement;
    expect(within(list).getByText('Marie Dubois')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 1, name: 'Chargement de la messagerie' })).toBeNull();
    fireEvent.click(within(list).getByText('Pierre Martin'));
    expect(props.markConversationRead).toHaveBeenCalledWith('pierre-martin');
    expect(props.loadConversationMessages).toHaveBeenCalledWith('pierre-martin');
  });

  it('offers the conversation switch of small screens only while a conversation is open', () => {
    const props = loaded();
    const { rerender, container } = render(<MessagesWorkspace {...props} />);
    expect(container.querySelector('.messages-module-frame')).toHaveClass('messages-list-open');
    fireEvent.click(container.querySelector('.messages-pane-switch') as HTMLElement);
    expect(props.toggleConversationList).toHaveBeenCalledTimes(1);
    rerender(<MessagesWorkspace {...loaded({ activeConversationId: '', showConversationList: false })} />);
    expect(container.querySelector('.messages-pane-switch')).toBeNull();
    expect(container.querySelector('.messages-module-frame')).not.toHaveClass('messages-list-open');
  });

  it('reports a read error and a thread being opened above the module, which stays displayed', () => {
    render(<MessagesWorkspace {...loaded({ error: 'Lecture refusée', selectionPending: true, threadPlaceholder: 'Ouverture de la conversation…' })} />);
    expect(screen.getByText('Lecture refusée')).toBeInTheDocument();
    expect(screen.getAllByText('Ouverture de la conversation…').length).toBeGreaterThan(0);
    expect(document.querySelector('.messages-module')).toHaveAttribute('aria-busy', 'true');
  });

  it('hands the unread total and the agent to the shared shell, and no count before the agent is known', () => {
    resetNavigation('/messagerie');
    const { rerender } = render(<AppFrame><MessagesWorkspace {...loaded()} /></AppFrame>);
    const navigation = document.querySelector('aside[aria-label="Navigation principale"]') as HTMLElement;
    // Marie Dubois (2) and Sophie Leroy (1), plus the other fixtures' unread counts.
    const total = defaultMessagingConversations.reduce((sum, item) => sum + (item.unreadCount ?? 0), 0);
    expect(within(navigation).getByRole('button', { name: `Messagerie ${total > 9 ? '9+' : total} à traiter`, hidden: true })).toBeInTheDocument();
    expect(document.querySelector('header')).toHaveTextContent('Claire Martin');
    rerender(<AppFrame><MessagesWorkspace {...(controller as unknown as Props)} /></AppFrame>);
    expect(within(navigation).getByRole('button', { name: 'Messagerie', hidden: true })).toBeInTheDocument();
  });

  it('opens the conversation a mention alert of the header bell links to', async () => {
    resetNavigation('/messagerie');
    const item = { id: 'message-9', title: 'Mention dans « Urbanisme »', message: 'Un message vous mentionne.', category: 'messages' as const, read: false, href: '/messagerie?conversation=pierre-martin', clickable: true, date: '2026-11-24T10:00:00.000Z' };
    const props = loaded({ mentionNotifications: { count: 1, source: { list: async () => [item], markRead: async (ids: string[]) => ids }, conversationOf: (href: string) => (href === item.href ? 'pierre-martin' : null) } });
    render(<AppFrame><MessagesWorkspace {...props} /></AppFrame>);
    fireEvent.click(screen.getByRole('button', { name: 'Notifications, 1 non lues' }));
    const dialog = await screen.findByRole('dialog', { name: 'Notifications' });
    fireEvent.click(await within(dialog).findByRole('link', { name: 'Ouvrir' }));
    expect(props.markConversationRead).toHaveBeenCalledWith('pierre-martin');
    expect(props.loadConversationMessages).toHaveBeenCalledWith('pierre-martin');
  });
});
