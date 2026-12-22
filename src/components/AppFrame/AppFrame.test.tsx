/* eslint-disable @next/next/no-html-link-for-pages -- the shell must catch the plain links a section renders, so these tests render them. */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { AppFrame, LOGOUT_FAILED, frameSidebarItems, hrefsForModules, unreadCount, useAppFrame, useFrameSlot, type FrameSlot } from '.';
import { frontUrl } from '@/lib/front-urls';
import { navigation, resetNavigation } from '@tests/component/next-navigation';
import { SECTIONS } from '@/lib/sections';
import type { NotificationPort } from '@/lib/notifications/use-notifications';
import type { NotificationRealtimeEvent } from '@mairie360/bff-mairie360-openapi/model';

vi.mock('@/lib/front-urls', () => ({ frontUrl: vi.fn(() => undefined) }));

const fronts: Record<string, string> = {
  LOGIN_FRONT_URL: 'https://login.test/',
  PROJECT_FRONT_URL: 'https://projects.test/',
  CALENDAR_FRONT_URL: 'https://calendar.test/',
  MESSAGE_FRONT_URL: 'https://messages.test/',
  ELEARNING_FRONT_URL: 'https://elearning.test/',
  SETTINGS_FRONT_URL: 'https://settings.test/',
  ADMINISTRATION_FRONT_URL: 'https://admin.test/',
};

function Section({ slot }: { slot?: FrameSlot }) {
  useFrameSlot(slot ?? {});
  const { logoutError } = useAppFrame();
  return <p data-testid="section">{logoutError || 'section'}</p>;
}

const desktopNavigation = (container: HTMLElement) => container.querySelector('aside[aria-label="Navigation principale"]') as HTMLElement;

beforeEach(() => { vi.mocked(frontUrl).mockImplementation((key) => fronts[key]); });

describe('AppFrame', () => {
  it('MAIR-1483 keeps the agent online once a section confirms the account the root read missed', async () => {
    const opened: string[] = [];
    let closed = 0;
    class FakeSocket { onopen = null; onmessage = null; onerror = null; onclose = null; constructor(url: string) { opened.push(url); } close() { closed += 1; } }
    vi.stubGlobal('WebSocket', FakeSocket);
    try {
      const { rerender } = render(<AppFrame><Section /></AppFrame>);
      expect(opened).toHaveLength(0);
      rerender(<AppFrame><Section slot={{ user: { name: 'Claire Martin' } }} /></AppFrame>);
      await waitFor(() => expect(opened).toHaveLength(1));
      // A section that has no account of its own (its read failed) does not close the socket.
      rerender(<AppFrame><Section slot={{}} /></AppFrame>);
      expect(opened).toHaveLength(1);
      expect(closed).toBe(0);
    } finally { vi.unstubAllGlobals(); }
  });

  it('MAIR-1294 wipes the session JWT copies the former fronts left in localStorage, and nothing else', () => {
    window.localStorage.setItem('mairie360.auth.jwt', 'stale.jwt');
    window.localStorage.setItem('mairie360.projects.jwt', 'legacy.jwt');
    window.localStorage.setItem('unrelated.preference', 'keep');
    render(<AppFrame><Section /></AppFrame>);
    expect(window.localStorage.getItem('mairie360.auth.jwt')).toBeNull();
    expect(window.localStorage.getItem('mairie360.projects.jwt')).toBeNull();
    expect(window.localStorage.getItem('unrelated.preference')).toBe('keep');
    window.localStorage.removeItem('unrelated.preference');
  });

  it('renders the section inside the one shared shell, with the header, the navigation and the main area', () => {
    const { container } = render(<AppFrame><Section /></AppFrame>);
    expect(container.querySelectorAll('[data-m360-component="AccessibleShell"]')).toHaveLength(1);
    expect(container.querySelector('header')).toBeInTheDocument();
    expect(desktopNavigation(container)).toBeInTheDocument();
    expect(within(container.querySelector('main') as HTMLElement).getByTestId('section')).toHaveTextContent('section');
  });

  it('marks the dashboard entry current and carries the dashboard shell class on the root route', () => {
    const { container } = render(<AppFrame><Section /></AppFrame>);
    expect(container.querySelector('.dashboard-app-shell')).toBeInTheDocument();
    const current = desktopNavigation(container).querySelector('[aria-current="page"]');
    expect(current).toHaveTextContent('Tableau de bord');
  });

  it('falls back to the dashboard on a route no mounted section owns', () => {
    resetNavigation('/inconnu');
    const { container } = render(<AppFrame><Section /></AppFrame>);
    expect(desktopNavigation(container).querySelector('[aria-current="page"]')).toHaveTextContent('Tableau de bord');
  });

  it('shows the account read by the layout in the user menu', () => {
    render(<AppFrame user={{ first_name: 'Claire', last_name: 'Martin', name: 'Claire Martin', role: 'Administrateur' }}><Section /></AppFrame>);
    expect(screen.getByRole('button', { name: /Claire Martin/ })).toBeInTheDocument();
  });

  // lib-components 3 (MAIR-1377): the commune is named in the navigation (« Commune » under the logo), not the header.
  it('uses the account and the commune of the section while the layout has none, and drops them when it leaves', async () => {
    const slot = { user: { first_name: 'Alice', last_name: 'Martin' }, commune: 'Saint-Pierre' };
    const { container, rerender } = render(<AppFrame><Section slot={slot} /></AppFrame>);
    expect(screen.getByRole('button', { name: /Alice Martin/ })).toBeInTheDocument();
    expect(container.querySelector('.app-navigation-commune')).toHaveTextContent('Saint-Pierre');
    rerender(<AppFrame><p>autre section</p></AppFrame>);
    await waitFor(() => expect(container.querySelector('.app-navigation-commune')).toBeNull());
    expect(screen.queryByRole('button', { name: /Alice Martin/ })).toBeNull();
  });

  it('keeps the account and the commune of the layout over those of the section', () => {
    const { container } = render(
      <AppFrame user={{ first_name: 'Claire', last_name: 'Martin', name: 'Claire Martin' }} commune="Saint-Denis">
        <Section slot={{ user: { first_name: 'Alice' }, commune: 'Saint-Pierre' }} />
      </AppFrame>,
    );
    expect(screen.getByRole('button', { name: /Claire Martin/ })).toBeInTheDocument();
    expect(container.querySelector('.app-navigation-commune')).toHaveTextContent('Saint-Denis');
    expect(container.querySelector('.app-navigation-commune')).not.toHaveTextContent('Saint-Pierre');
  });

  it('shows no commune and no sample name when neither the instance nor the section names one', () => {
    const { container } = render(<AppFrame><Section /></AppFrame>);
    expect(container.querySelector('.app-navigation-commune')).toBeNull();
    expect(container.querySelector('header')?.textContent).not.toMatch(/Mairie de|Saint-/);
  });

  it('labels the training entry « E-learning » and counts the unread messages on « Messagerie »', () => {
    expect([12, 0, null, undefined, 100, -1, 1.5].map(unreadCount)).toEqual([12, undefined, undefined, undefined, 100, undefined, undefined]);
    const items = frameSidebarItems(5);
    expect(items.find((item) => item.id === 'messages')?.count).toBe(5);
    expect(items.find((item) => item.id === 'training')?.label).toBe('E-learning');
    expect(frameSidebarItems(0).find((item) => item.id === 'messages')).not.toHaveProperty('count');
    expect(frameSidebarItems().map((item) => item.id)).toEqual(frameSidebarItems(3).map((item) => item.id));
  });

  it('names the unread count on « Messagerie » with the lib counter, « 9+ » above nine', () => {
    const { container, rerender } = render(<AppFrame><Section slot={{ unreadMessages: 3 }} /></AppFrame>);
    expect(within(desktopNavigation(container)).getByRole('button', { name: 'Messagerie 3 à traiter', hidden: true })).toBeInTheDocument();
    rerender(<AppFrame><Section slot={{ unreadMessages: 120 }} /></AppFrame>);
    expect(within(desktopNavigation(container)).getByRole('button', { name: 'Messagerie 9+ à traiter', hidden: true })).toHaveTextContent('9+');
    rerender(<AppFrame><Section slot={{ unreadMessages: 0 }} /></AppFrame>);
    expect(within(desktopNavigation(container)).getByRole('button', { name: 'Messagerie', hidden: true })).toBeInTheDocument();
  });

  it('MAIR-1399 counts the unread notifications on the header bell, opens its panel and opens the object of a row', async () => {
    resetNavigation('/');
    let send: ((event: NotificationRealtimeEvent) => void) | undefined;
    const port: NotificationPort = {
      list: vi.fn(async () => [{ id: '7', title: 'Claire Martin vous a assigné la tâche « Réparer le banc »', category: 'projects' as const, read: false, href: '/projets?project=3&task=7', clickable: true, date: '2026-12-07T09:00:00Z' }]),
      unreadCount: vi.fn(async () => 2),
      consume: vi.fn(async () => undefined),
      consumeAll: vi.fn(async () => undefined),
      stream: vi.fn(({ signal, onEvent }) => { send = onEvent; return new Promise((resolve) => signal.addEventListener('abort', resolve)); }),
    };
    render(<AppFrame notifications={port}><Section /></AppFrame>);
    fireEvent.click(await screen.findByRole('button', { name: 'Notifications, 2 non lues' }));
    await screen.findByRole('link', { name: /Réparer le banc/ });
    // A count frame while the panel is open reads the list again.
    act(() => send?.({ type: 'UNREAD_COUNT', unreadCount: 3 }));
    expect(screen.getByRole('button', { name: 'Notifications, 3 non lues' })).toBeInTheDocument();
    await waitFor(() => expect(port.list).toHaveBeenCalledTimes(2));
    fireEvent.click(await screen.findByRole('link', { name: /Réparer le banc/ }));
    await waitFor(() => expect(port.consume).toHaveBeenCalledWith('7'));
    expect(navigation.pushes.at(-1)).toBe('/projets?project=3&task=7');
    expect(port.consume).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Notifications, 2 non lues' })).toBeInTheDocument();
  });

  it('MAIR-1399 opens no stream on the focused course screen', () => {
    resetNavigation('/e-learning/lecture');
    const port: NotificationPort = { list: vi.fn(), unreadCount: vi.fn(async () => 0), consume: vi.fn(), consumeAll: vi.fn(), stream: vi.fn() };
    render(<AppFrame notifications={port}><Section /></AppFrame>);
    expect(port.stream).not.toHaveBeenCalled();
    expect(port.unreadCount).not.toHaveBeenCalled();
  });

  it('fills the main area for the messaging and lets the other sections scroll with the page inset', () => {
    const { container, unmount } = render(<AppFrame><Section /></AppFrame>);
    expect(container.querySelector("main")?.className).toMatch(/\boverflow-auto\b/);
    unmount();
    resetNavigation('/messagerie');
    const messaging = render(<AppFrame><Section /></AppFrame>);
    expect(messaging.container.querySelector('.messages-app-shell')).toBeInTheDocument();
    expect(messaging.container.querySelector("main")?.className).not.toMatch(/\boverflow-auto\b/);
    expect(desktopNavigation(messaging.container).querySelector('[aria-current="page"]')).toHaveTextContent('Messagerie');
  });

  it('renders a focused task of a section (the course screen) bare: no shell, and the section still reaches the frame', () => {
    resetNavigation('/e-learning/lecture');
    const { container } = render(<AppFrame user={{ first_name: 'Claire', last_name: 'Martin', name: 'Claire Martin' }}><Section slot={{ unreadMessages: 2 }} /></AppFrame>);
    expect(container.querySelectorAll('[data-m360-component="AccessibleShell"]')).toHaveLength(0);
    expect(container.querySelector('header')).toBeNull();
    expect(container.querySelector('main')).toBeNull();
    expect(screen.getByTestId('section')).toHaveTextContent('section');
  });

  it('offers every section on its route of this origin, whatever front URL is configured', () => {
    // No former front is configured: every section is a route of this front all the same.
    vi.mocked(frontUrl).mockImplementation(() => undefined);
    const { container } = render(<AppFrame><Section /></AppFrame>);
    const entries = [...desktopNavigation(container).querySelectorAll('nav button')].map((button) => button.textContent);
    // Administration is admin-only: an account without that role is not offered it.
    const titles = SECTIONS.filter((section) => section.id !== 'admin').map((section) => section.title);
    expect(new Set(entries)).toEqual(new Set(titles));
  });

  it('MAIR-916 offers in every section only the modules the role of the session opens, the profile whatever the role', () => {
    const { container } = render(<AppFrame modules={['dashboard', 'calendar']}><Section /></AppFrame>);
    const entries = [...desktopNavigation(container).querySelectorAll('nav button')].map((button) => button.textContent);
    expect(new Set(entries)).toEqual(new Set(['Tableau de bord', 'Calendrier']));
  });

  it('MAIR-916 keeps the destination of the opened modules and of the profile only', () => {
    const hrefs = { dashboard: '/', projects: '/projets', settings: '/parametres', profile: '/parametres' };
    expect(hrefsForModules(hrefs, ['dashboard'])).toEqual({ dashboard: '/', projects: undefined, settings: undefined, profile: '/parametres' });
    expect(hrefsForModules(hrefs, undefined)).toBe(hrefs);
  });

  it('MAIR-916 offers every entry when the session names no module list', () => {
    const { container } = render(<AppFrame><Section /></AppFrame>);
    expect([...desktopNavigation(container).querySelectorAll('nav button')].map((button) => button.textContent)).toContain('Projets');
  });

  it('opens a link of a section to another section through the client router, the shell staying in place', () => {
    const { container } = render(<AppFrame><a href="/projets?project=4">Projet</a><a href={`${window.location.origin}/calendrier`}>Agenda</a></AppFrame>);
    fireEvent.click(screen.getByText('Projet'));
    fireEvent.click(screen.getByText('Agenda'));
    expect(navigation.pushes).toEqual(['/projets?project=4', '/calendrier']);
    expect(container.querySelectorAll('[data-m360-component="AccessibleShell"]')).toHaveLength(1);
  });

  it('leaves to the browser a link it must open itself: new tab, download, other origin, BFF path, anchor, modified click', () => {
    render(<AppFrame>
      <a href="/projets" target="_blank">Onglet</a>
      <a href="/projets" download>Fichier</a>
      <a href="https://login.test/">Connexion</a>
      <a href="/messages/attachments/3">Pièce jointe</a>
      <a href="#contenu">Contenu</a>
      <a href="/calendrier">Agenda</a>
    </AppFrame>);
    for (const text of ['Onglet', 'Fichier', 'Connexion', 'Pièce jointe', 'Contenu']) {
      const event = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
      screen.getByText(text).dispatchEvent(event);
    }
    fireEvent.click(screen.getByText('Agenda'), { ctrlKey: true });
    fireEvent.click(screen.getByText('Agenda'), { button: 1 });
    expect(navigation.pushes).toEqual([]);
  });

  it('stops opening section links once the shell is gone', () => {
    const { unmount } = render(<AppFrame><a href="/projets">Projet</a></AppFrame>);
    const link = screen.getByText('Projet');
    unmount();
    document.body.appendChild(link);
    link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
    link.remove();
    expect(navigation.pushes).toEqual([]);
  });

  it('sends a destination inside this front through the client router, so the shell stays mounted', () => {
    const { container } = render(<AppFrame><Section /></AppFrame>);
    fireEvent.click([...desktopNavigation(container).querySelectorAll('nav button')].find((button) => button.textContent === 'Tableau de bord') as HTMLElement);
    expect(navigation.pushes).toEqual(['/']);
    expect(container.querySelectorAll('[data-m360-component="AccessibleShell"]')).toHaveLength(1);
  });

  it('hands a failed sign-out to the section, which shows it with its own notices', async () => {
    vi.mocked(frontUrl).mockImplementation((key) => (key === 'LOGIN_FRONT_URL' ? undefined : fronts[key]));
    render(<AppFrame user={{ first_name: 'Claire', last_name: 'Martin', name: 'Claire Martin' }}><Section /></AppFrame>);
    fireEvent.click(screen.getByRole('button', { name: /Claire Martin/ }));
    fireEvent.click(await screen.findByText('Se déconnecter', { exact: true }));
    // The lib header confirms the sign-out first.
    await act(async () => { fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Se déconnecter' })); });
    await waitFor(() => expect(screen.getByTestId('section')).toHaveTextContent(LOGOUT_FAILED));
  });

  it('MAIR-1506 « Paramètres » and « Se déconnecter » are reached and activated from the keyboard', async () => {
    const onLogout = vi.fn();
    const keyboard = userEvent.setup();
    render(<AppFrame user={{ first_name: 'Claire', last_name: 'Martin', name: 'Claire Martin' }}><Section slot={{ onLogout }} /></AppFrame>);
    const account = screen.getByRole('button', { name: /Claire Martin/ });
    const reach = async (name: string) => {
      for (let step = 0; step < 6 && document.activeElement?.textContent !== name; step += 1) await keyboard.keyboard('{ArrowDown}'); // eslint-disable-line no-await-in-loop -- each key waits for the focus the previous one moved
      expect(screen.getByRole('menuitem', { name })).toHaveFocus();
    };
    account.focus();
    expect(account).toHaveAttribute('aria-expanded', 'false');
    await keyboard.keyboard('{Enter}');
    expect(account).toHaveAttribute('aria-expanded', 'true');
    await reach('Paramètres');
    await keyboard.keyboard('{Enter}');
    expect(navigation.pushes).toEqual(['/parametres']);
    expect(screen.queryByRole('menu')).toBeNull();

    account.focus();
    await keyboard.keyboard(' ');
    await reach('Se déconnecter');
    await keyboard.keyboard('{Enter}');
    const confirmation = await screen.findByRole('alertdialog');
    expect(onLogout).not.toHaveBeenCalled();
    within(confirmation).getByRole('button', { name: 'Se déconnecter' }).focus();
    await keyboard.keyboard('{Enter}');
    await waitFor(() => expect(onLogout).toHaveBeenCalledTimes(1));
  });

  it('signs out through the section when it owns a sign-out, always with its latest handler', async () => {
    const first = vi.fn(); const latest = vi.fn();
    const user = { first_name: 'Claire', last_name: 'Martin', name: 'Claire Martin' };
    const { rerender } = render(<AppFrame user={user}><Section slot={{ onLogout: first }} /></AppFrame>);
    rerender(<AppFrame user={user}><Section slot={{ onLogout: latest }} /></AppFrame>);
    fireEvent.click(screen.getByRole('button', { name: /Claire Martin/ }));
    fireEvent.click(await screen.findByText('Se déconnecter', { exact: true }));
    await act(async () => { fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Se déconnecter' })); });
    expect(latest).toHaveBeenCalledTimes(1);
    expect(first).not.toHaveBeenCalled();
    // The default hand-off to Login did not run: no failure is reported to the section.
    expect(screen.getByTestId('section')).toHaveTextContent('section');
  });

  it('shows a section account that only has a display name, with its role', () => {
    render(<AppFrame><Section slot={{ user: { name: 'Responsable', role: undefined } }} /></AppFrame>);
    expect(screen.getByRole('button', { name: /Responsable/ })).toBeInTheDocument();
  });

  it('drives the search of a section from the header field, under the name of the section', () => {
    const onChange = vi.fn();
    render(<AppFrame><Section slot={{ search: { scopeLabel: 'Calendrier', value: 'conseil', onChange } }} /></AppFrame>);
    const field = screen.getByRole('combobox');
    expect(field).toHaveValue('conseil');
    fireEvent.change(field, { target: { value: 'budget' } });
    expect(onChange).toHaveBeenCalledWith('budget');
  });

  it('leaves the header search uncontrolled when the section has no search of its own', () => {
    render(<AppFrame><Section /></AppFrame>);
    expect(screen.getByRole('combobox')).toHaveValue('');
  });

  it('exposes the global search of the shared header', () => {
    render(<AppFrame><Section /></AppFrame>);
    expect(screen.getByRole('combobox')).toBeInTheDocument();
  });

  it('gives a section rendered outside the shell inert frame values', () => {
    render(<Section slot={{ unreadMessages: 3 }} />);
    expect(screen.getByTestId('section')).toHaveTextContent('section');
  });
});
