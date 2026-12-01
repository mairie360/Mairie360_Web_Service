import { describe, it, expect, vi, beforeEach } from 'vitest';
import React, { type ComponentProps } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';

import { InstanceProvider } from '@mairie360/lib-components/react';
import { AppFrame } from '@/components/AppFrame';
import { navigation, resetNavigation } from '@tests/component/next-navigation';
import Section from './AdministrationPage';

/** The administration as the root layout mounts it: inside the one shared shell, on `/administration`. */
function AdministrationPage(props: ComponentProps<typeof Section>) {
  return <AppFrame><Section {...props} /></AppFrame>;
}
beforeEach(() => resetNavigation('/administration'));

const session = vi.hoisted(() => ({ current: { user: { name: 'Admin' }, isAdmin: false, loading: true, error: null as string | null, retry: vi.fn() } }));
vi.mock('@/modules/administration/lib/auth-session', () => ({ useAuthSession: () => session.current, logoutAndReload: vi.fn() }));
vi.mock('./components/AdministrationConsole', () => ({ AdministrationConsole: () => <p>Console</p> }));

describe('AdministrationPage', () => {
  it('checks the profile first, then sends a non-administrator back to the dashboard', async () => {
    const { rerender } = render(<AdministrationPage />);
    expect(screen.getByText('Vérification du profil…')).toBeTruthy();
    session.current = { ...session.current, loading: false, error: 'Profil injoignable' };
    rerender(<AdministrationPage />);
    expect(screen.getByRole('alert').textContent).toContain('Profil injoignable');
    session.current = { ...session.current, error: null, isAdmin: false };
    rerender(<AdministrationPage />);
    expect(screen.getByText('Accès réservé aux administrateurs')).toBeTruthy();
    await waitFor(() => expect(navigation.replaces).toEqual(['/']));
  });

  it('MAIR-1221 uses the shared header with the commune of the deployment and the mockup padding', () => {
    session.current = { ...session.current, loading: true, error: null };
    const { container, rerender } = render(<AdministrationPage commune="Saint-Martin" />);
    expect(screen.getByRole('banner').textContent).toContain('Saint-Martin');
    expect(container.querySelector('aside')?.textContent).toContain('Saint-Martin');
    expect(container.querySelector('main div.administration-page.p-6')).toBeTruthy();
    expect(container.querySelectorAll('[data-m360-component="AccessibleShell"]')).toHaveLength(1);
    rerender(<AdministrationPage />);
    // Without a configured commune, neither the previous one nor the library sample is shown.
    for (const region of [screen.getByRole('banner'), container.querySelector('aside')]) {
      expect(region?.textContent).not.toContain('Saint-Martin');
      expect(region?.textContent).not.toContain('Saint-André');
    }
  });

  it('MAIR-1259 the header search finds agents: typing opens the users tab on that search, page 1', async () => {
    vi.useFakeTimers();
    try {
      window.history.replaceState(null, '', '/administration?tab=roles&usersPage=3');
      session.current = { ...session.current, loading: false, error: null, isAdmin: true };
      render(<AdministrationPage />);
      const field = screen.getByPlaceholderText('Rechercher un agent…');
      expect(field.closest('header')).toBeTruthy();
      fireEvent.change(field, { target: { value: ' Urbanisme ' } });
      await act(async () => { vi.advanceTimersByTime(250); });
      const params = new URLSearchParams(window.location.search);
      expect(params.get('tab')).toBeNull(); // « users » is the default tab
      expect(params.get('usersSearch')).toBe('Urbanisme');
      expect(params.get('usersPage')).toBeNull();
    } finally {
      vi.useRealTimers();
      window.history.replaceState(null, '', '/');
    }
  });

  it('MAIR-1259 no header search before the administrator profile is confirmed', () => {
    session.current = { ...session.current, loading: false, error: null, isAdmin: false };
    render(<AdministrationPage />);
    expect(screen.queryByPlaceholderText('Rechercher un agent…')).toBeNull();
  });

  it('MAIR-916 the navigation only offers the modules the role of the session opens, the profile whatever the role', () => {
    session.current = { ...session.current, loading: false, error: null, isAdmin: true, modules: ['dashboard', 'admin'] } as typeof session.current;
    // « Administration » is admin-only: the shell offers it to the trusted role of the session token.
    const { container } = render(<InstanceProvider role="Admin" timeZone="UTC"><AdministrationPage /></InstanceProvider>);
    const entries = [...container.querySelectorAll('aside[aria-label="Navigation principale"] nav button')].map((button) => button.textContent);
    expect(new Set(entries)).toEqual(new Set(['Tableau de bord', 'Administration']));
    expect(navigation.replaces).toEqual([]);
  });
});
