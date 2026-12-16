import { describe, it, expect, vi, beforeEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import React, { type ComponentProps } from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { mairie360LogoSrc } from '@mairie360/lib-components/shell';
vi.mock('@/modules/messages/lib/auth-session', async (importOriginal) => ({
  normalizeAppRole: (await importOriginal<typeof import('@/modules/messages/lib/auth-session')>()).normalizeAppRole,
  useAuthSession: () => ({ user: { name: 'Agent', role: 'Guest' }, isAdmin: false, loading: true }),
  logoutAndReload: vi.fn(),
}));
vi.mock('@/lib/front-urls', () => ({ frontUrl: (key: string) => (key === 'LOGIN_FRONT_URL' ? 'https://login.example/' : undefined) }));

import { AppFrame } from '@/components/AppFrame';
import { resetNavigation } from '@tests/component/next-navigation';
import { MessagingShell, shellUser, type ShellNotifications } from './MessagingShell';

/** The messaging binding as the root layout mounts it: inside the one shared shell, on `/messagerie`. */
function AppShell({ commune, ...props }: ComponentProps<typeof MessagingShell> & { commune?: string }) {
  return <AppFrame commune={commune}><MessagingShell {...props} /></AppFrame>;
}

beforeEach(() => resetNavigation('/messagerie'));

const navigation = () => {
  const band = document.querySelector<HTMLElement>('aside.app-desktop-navigation');
  if (!band) throw new Error('desktop navigation not rendered');
  return band;
};

describe('MessagingShell', () => {
  it('MAIR-1253 shows the agent of the messaging bootstrap (name and role) in the header from the first render', () => {
    render(<AppShell currentUser={{ name: 'Claire Martin', role: 'Responsable', service: 'Urbanisme' }}><p>Contenu</p></AppShell>);
    const header = document.querySelector('header')!;
    expect(header).toHaveTextContent('Claire Martin');
    expect(header).toHaveTextContent('Responsable');
    expect(header).not.toHaveTextContent('Agent');
  });

  it('MAIR-1253 falls back to the session read from GET /me without a named bootstrap agent', () => {
    const session = { user: { name: 'Agent', role: 'User' as const }, role: 'User' as const, isAdmin: false, loading: false, error: null };
    expect(shellUser(null, session)).toBe(session.user);
    expect(shellUser({ name: '  ' }, session)).toBe(session.user);
    expect(shellUser({ name: 'Claire Martin' }, session)).toMatchObject({ name: 'Claire Martin', role: 'User' });
    expect(shellUser({ name: 'Claire Martin', role: 'admin' }, session).role).toBe('Admin');
  });

  it('binds the messaging content to the one shared shell, which fills the main area for it', () => {
    render(<AppShell><p>Contenu</p></AppShell>);
    expect(within(screen.getByRole('main')).getByText('Contenu')).toBeInTheDocument();
    expect(document.querySelectorAll('[data-m360-component="AccessibleShell"]')).toHaveLength(1);
    expect(document.querySelector('.messages-app-shell')).toBeInTheDocument();
  });

  it('MAIR-844 shows the lib logo and the commune name; MAIR-1156 hides the footer', () => {
    render(<AppShell commune="Villeneuve"><p>Contenu</p></AppShell>);
    const band = navigation();
    expect(band.querySelector('img.app-navigation-logo')).toHaveAttribute('src', mairie360LogoSrc);
    // lib-components 3 (MAIR-1377): « Commune » above the name, as on the artifact.
    expect(within(band).getByText('Commune')).toBeInTheDocument();
    expect(within(band).getByText('Villeneuve')).toBeInTheDocument();
    // MAIR-1156: the lib page base renders no footer.
    expect(document.querySelector('footer, [role="contentinfo"]')).toBeNull();
  });

  it('MAIR-1156 keeps « Messagerie » active with its lib Counter (« 9+ » above nine), and none at zero', () => {
    const { rerender } = render(<AppShell unreadCount={3}><p>Contenu</p></AppShell>);
    const active = within(navigation()).getByRole('button', { name: 'Messagerie 3 à traiter', hidden: true });
    expect(active).toHaveAttribute('aria-current', 'page');
    rerender(<AppShell unreadCount={14}><p>Contenu</p></AppShell>);
    const capped = within(navigation()).getByRole('button', { name: 'Messagerie 9+ à traiter', hidden: true });
    expect(capped).toHaveAttribute('aria-current', 'page'); expect(capped).toHaveTextContent('9+');
    rerender(<AppShell unreadCount={0}><p>Contenu</p></AppShell>);
    expect(within(navigation()).getByRole('button', { name: 'Messagerie', hidden: true })).toHaveAttribute('aria-current', 'page');
  });

  const mentionBell = (read = false): ShellNotifications => {
    const item = {
      id: 'message-9', title: 'Mention dans « Urbanisme »', message: 'Un message vous mentionne.', category: 'messages' as const,
      read, href: '/?conversation=conversation-7', clickable: true, date: '2026-11-24T10:00:00.000Z',
    };
    return {
      count: read ? 0 : 1,
      source: { list: async () => [item], markRead: async (ids: string[]) => ids },
      conversationOf: (href: string) => (href === item.href ? 'conversation-7' : null),
    };
  };

  it('MAIR-1182 the header bell counts the unread mentions', () => {
    const { rerender } = render(<AppShell notifications={mentionBell()}><p>Contenu</p></AppShell>);
    expect(screen.getByRole('button', { name: 'Notifications, 1 non lues' })).toBeInTheDocument();
    rerender(<AppShell notifications={mentionBell(true)}><p>Contenu</p></AppShell>);
    expect(screen.getByRole('button', { name: 'Notifications' })).toBeInTheDocument();
  });

  it('MAIR-1182 the bell lists the mention and its link opens the conversation without reloading the page', async () => {
    const onOpenConversation = vi.fn();
    render(<AppShell notifications={mentionBell()} onOpenConversation={onOpenConversation}><p>Contenu</p></AppShell>);
    fireEvent.click(screen.getByRole('button', { name: 'Notifications, 1 non lues' }));
    const dialog = await screen.findByRole('dialog', { name: 'Notifications' });
    expect(await within(dialog).findByText('Mention dans « Urbanisme »')).toBeInTheDocument();
    const link = within(dialog).getByRole('link', { name: 'Ouvrir' });
    expect(link).toHaveAttribute('href', '/?conversation=conversation-7');
    const followed = fireEvent.click(link);
    expect(followed).toBe(false); // default prevented: no navigation
    expect(onOpenConversation).toHaveBeenCalledWith('conversation-7');
    expect(screen.queryByRole('dialog', { name: 'Notifications' })).toBeNull();
  });

  it('MAIR-1182 a modified click on the link keeps the browser behaviour (new tab)', async () => {
    const onOpenConversation = vi.fn();
    render(<AppShell notifications={mentionBell()} onOpenConversation={onOpenConversation}><p>Contenu</p></AppShell>);
    fireEvent.click(screen.getByRole('button', { name: 'Notifications, 1 non lues' }));
    const link = await screen.findByRole('link', { name: 'Ouvrir' });
    const followed = fireEvent.click(link, { ctrlKey: true });
    expect(followed).toBe(true); // default kept: the browser opens the link (jsdom may log that it cannot navigate)
    expect(onOpenConversation).not.toHaveBeenCalled();
  });

  it('MAIR-1230 the header search asks GET /search on this origin and links a message to its conversation', async () => {
    const answer = { groups: [{ module: 'messages', items: [{ kind: 'message', id: 7, title: 'Sophie Leroy', excerpt: 'Le permis est signé', parent_id: 5, updated_at: '2026-11-20T09:30:00.000Z' }] }], unavailable: [] };
    const fetchMock = vi.fn<typeof fetch>(async () => new Response(JSON.stringify(answer), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    vi.stubGlobal('fetch', fetchMock);
    try {
      render(<AppShell><p>Contenu</p></AppShell>);
      fireEvent.change(screen.getByRole('combobox'), { target: { value: 'permis' } });
      const option = await screen.findByRole('option', { name: /Sophie Leroy/ }, { timeout: 2000 });
      expect(String(fetchMock.mock.calls[0][0])).toBe('/search?q=permis');
      expect(option).toHaveAttribute('data-href', '/messagerie?conversation=5&message=7');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('MAIR-1230 a failed search says so in the header without breaking the page', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 502 })));
    try {
      render(<AppShell><p>Contenu</p></AppShell>);
      fireEvent.change(screen.getByRole('combobox'), { target: { value: 'permis' } });
      await waitFor(() => expect(screen.getByText('La recherche est indisponible pour le moment.')).toBeInTheDocument(), { timeout: 2000 });
      expect(screen.getByText('Contenu')).toBeInTheDocument();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('MAIR-844 adds no local class to the lib frame', () => {
    const { container } = render(<AppShell><p>Contenu</p></AppShell>);
    expect(container.querySelector('.messages-app-root')).toBeNull();
  });
});
