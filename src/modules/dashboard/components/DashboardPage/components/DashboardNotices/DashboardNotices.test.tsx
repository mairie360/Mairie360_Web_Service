import { describe, it, expect, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ToastProvider } from '@mairie360/lib-components/primitives';

import { DashboardNotices, LOGOUT_RETRY_HINT, NOTICE_TEXTS, reloadLabel, unavailableSourcesText } from '.';
import { reloadToast } from '../../reload-toast';

const ready = { userFirstName: 'Alice', projects: [], tasks: [], events: [], metrics: { totalProjects: 0 }, sources: { projects: 'available', tasks: 'available', calendar: 'available' } } as never;
const withSources = (sources: Record<string, string>) => ({ ...(ready as object), sources }) as never;
const inPage = (node: React.ReactNode) => <ToastProvider regionLabel="Notifications">{node}</ToastProvider>;
const outsideToasts = (role: string) => screen.queryAllByRole(role).filter((node) => !node.closest('[data-m360-component~="ToastProvider"]'));

describe('DashboardNotices (MAIR-915)', () => {
  it('shows the lib alerts with fixed texts, one line each, and keeps a page action only for retained cards and unreadable dates', async () => {
    const user = userEvent.setup(); const onReload = vi.fn(async () => null);
    expect(reloadLabel({ error: 'x', unusableEventCount: 2 })).toBe('Réessayer le chargement');
    expect(reloadLabel({ error: 'x', unusableEventCount: 0, hasData: false })).toBeUndefined();
    expect(reloadLabel({ error: '', unusableEventCount: 2 })).toBe('Actualiser les dates illisibles');
    expect(reloadLabel({ error: '', unusableEventCount: 0 })).toBeUndefined();
    const { container, rerender } = render(inPage(<DashboardNotices error="" logoutError="" loading={false} hasUnavailableSource={false} unusableEventCount={0} hasData onReload={onReload} />));
    expect(screen.queryByRole('button')).toBeNull();
    expect(container.querySelector('.dashboard-notices')).toBeEmptyDOMElement();
    // MAIR-1378 (artifact): an unavailable source is a one-line banner without a page button; its tile retries.
    rerender(inPage(<DashboardNotices error="" logoutError="" loading={false} hasUnavailableSource unavailableSources={['calendar']} unusableEventCount={0} hasData onReload={onReload} />));
    const banner = outsideToasts('status')[0];
    expect(outsideToasts('status').map((node) => node.textContent)).toEqual([`${NOTICE_TEXTS.unavailableSource}Les événements à venir ne peuvent pas être affichés pour le moment.`]);
    expect(banner).toHaveAttribute('data-size', 's');
    expect(banner).toHaveClass('dashboard-notice');
    // MAIR-1307: the 8 × 12 px padding is a class, never a style attribute.
    expect(banner).toHaveClass('!px-3', '!py-2');
    expect(banner).not.toHaveAttribute('style');
    expect(screen.queryByRole('button')).toBeNull();
    rerender(inPage(<DashboardNotices error="" logoutError="" loading={false} hasUnavailableSource={false} unusableEventCount={2} hasData onReload={onReload} />));
    await user.click(screen.getByRole('button', { name: 'Actualiser les dates illisibles' })); expect(onReload).toHaveBeenCalledTimes(1);
    rerender(inPage(<DashboardNotices error={NOTICE_TEXTS.readFailed} logoutError="La déconnexion est temporairement indisponible." loading hasUnavailableSource={false} unusableEventCount={0} hasData onReload={onReload} />));
    expect(outsideToasts('alert').map((node) => node.textContent)).toEqual([`${NOTICE_TEXTS.logoutFailed}${LOGOUT_RETRY_HINT}`, NOTICE_TEXTS.readFailed]);
    expect(screen.getByRole('button', { name: 'Réessayer le chargement' })).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByText('Les dernières données reçues restent affichées.')).toBeInTheDocument();
    // A first read that failed is the page card's (DashboardFailure): no banner, no page button.
    rerender(inPage(<DashboardNotices error={NOTICE_TEXTS.readFailed} logoutError="" loading={false} hasUnavailableSource={false} unusableEventCount={0} hasData={false} onReload={onReload} />));
    expect(outsideToasts('alert')).toEqual([]);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('announces the result of a recovery in a toast', async () => {
    const user = userEvent.setup();
    const onReload = vi.fn().mockResolvedValueOnce({ ok: false }).mockResolvedValueOnce({ ok: true, data: ready });
    render(inPage(<DashboardNotices error={NOTICE_TEXTS.readFailed} logoutError="" loading={false} hasUnavailableSource={false} unusableEventCount={0} hasData onReload={onReload} />));
    await user.click(screen.getByRole('button', { name: 'Réessayer le chargement' }));
    await waitFor(() => expect(screen.getAllByText('Le tableau de bord est toujours indisponible').length).toBeGreaterThan(0));
    await user.click(screen.getByRole('button', { name: 'Réessayer le chargement' }));
    await waitFor(() => expect(screen.getAllByText('Tableau de bord à jour').length).toBeGreaterThan(0));
  });

  it('maps every outcome of a recovery to its toast (F2, F3)', () => {
    expect(reloadToast(null, true)).toBeNull();
    expect(reloadToast({ ok: true, data: ready }, true)).toEqual({ tone: 'success', title: 'Tableau de bord à jour', message: 'Toutes les données ont été récupérées.' });
    expect(reloadToast({ ok: true, data: ready }, false)).toEqual({ tone: 'success', title: 'Tableau de bord chargé', message: 'Toutes les données ont été récupérées.' });
    expect(reloadToast({ ok: true, data: withSources({ projects: 'available', tasks: 'available', calendar: 'unavailable' }) }, true))
      .toEqual({ tone: 'error', title: 'Le calendrier est toujours indisponible', message: 'Les autres données restent affichées.' });
    expect(reloadToast({ ok: true, data: withSources({ projects: 'unavailable', tasks: 'available', calendar: 'available' }) }, true)?.title).toBe('Les projets sont toujours indisponibles');
    expect(reloadToast({ ok: true, data: withSources({ projects: 'available', tasks: 'unavailable', calendar: 'available' }) }, true)?.title).toBe('Les tâches sont toujours indisponibles');
    expect(reloadToast({ ok: true, data: withSources({ projects: 'unavailable', tasks: 'unavailable', calendar: 'available' }) }, true)?.title).toBe('Certaines données sont toujours indisponibles');
    expect(reloadToast({ ok: false }, false)).toEqual({ tone: 'error', title: 'Le service ne répond toujours pas', message: 'Réessayez dans quelques instants.' });
    expect(reloadToast({ ok: false }, true)?.title).toBe('Le tableau de bord est toujours indisponible');
    // Trainings have their own tile state: their unavailability alone is still a full recovery.
    expect(reloadToast({ ok: true, data: withSources({ projects: 'available', tasks: 'available', calendar: 'available', trainings: 'unavailable' }) }, true)?.tone).toBe('success');
    // Event dates the page cannot display keep the recovery incomplete.
    const unreadable = { ...(ready as object), events: [{ id: 1, title: 'Date illisible', date: 'bientôt' }] } as never;
    expect(reloadToast({ ok: true, data: unreadable }, true)).toEqual({ tone: 'error', title: 'Certaines dates restent illisibles', message: 'Les autres données restent affichées.' });
    // A source still unavailable and unreadable dates: the toast says both.
    const both = { ...(unreadable as object), sources: { projects: 'available', tasks: 'available', calendar: 'unavailable', trainings: 'available' } } as never;
    expect(reloadToast({ ok: true, data: both }, true)).toEqual({ tone: 'error', title: 'Le calendrier est toujours indisponible', message: 'Certaines dates restent illisibles ; les autres données restent affichées.' });
  });
  // MAIR-1255 (design-match, artifact banner): the warning names the data that cannot be shown.
  it('MAIR-1255 names the unavailable sources in the banner', () => {
    expect(unavailableSourcesText(['calendar'])).toBe('Les événements à venir ne peuvent pas être affichés pour le moment.');
    // « tâches » alone takes the feminine agreement.
    expect(unavailableSourcesText(['tasks'])).toBe('Les tâches en attente ne peuvent pas être affichées pour le moment.');
    expect(unavailableSourcesText(['tasks', 'calendar'])).toBe('Les tâches en attente et les événements à venir ne peuvent pas être affichés pour le moment.');
    expect(unavailableSourcesText(['projects', 'tasks', 'calendar'])).toBe('Les projets récents, les tâches en attente et les événements à venir ne peuvent pas être affichés pour le moment.');
    expect(unavailableSourcesText([])).toBeUndefined();
  });
});
