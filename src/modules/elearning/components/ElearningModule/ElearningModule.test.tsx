import { describe, it, expect, vi, beforeEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import React, { type ComponentProps } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

vi.mock('@/modules/elearning/features/elearning/catalogActions', () => ({ createCatalogActions: () => ({ loadCatalog: vi.fn(), completeContent: vi.fn(), startCourse: vi.fn(), rateCourse: vi.fn(), createCourse: vi.fn(), updateCourse: vi.fn(), deleteCourse: vi.fn() }) }));
vi.mock('@/modules/elearning/lib/auth-session', () => ({ logout: vi.fn(), navigateToLogin: vi.fn() }));

import { AppFrame } from '@/components/AppFrame';
import { navigation, resetNavigation } from '@tests/component/next-navigation';
import { catalogResponse, course } from '@tests/support/elearning/elearning-fixtures';
import type { InitialCatalog } from '@/modules/elearning/lib/catalog-response';
import { ElearningModule as Section } from './ElearningModule';

/** The section as the root layout mounts it: inside the one shell on `/e-learning`, bare on the course route. */
function ElearningModule(props: ComponentProps<typeof Section>) {
  return <AppFrame><Section {...props} /></AppFrame>;
}

const confirmed = (): InitialCatalog => ({ data: catalogResponse([course('4')]) as InitialCatalog['data'], error: null, status: 200 });
/** The address the browser shows: the page state follows it. */
const at = (url: string) => { window.history.replaceState(null, '', url); resetNavigation(new URL(url, window.location.href).pathname); };
const shells = () => document.querySelectorAll('[data-m360-component="AccessibleShell"]');

beforeEach(() => { resetNavigation('/e-learning'); window.sessionStorage.clear(); });

describe('ElearningModule', () => {
  it('renders the loading state inside the one shared shell until the catalogue is read', () => {
    render(<ElearningModule />);
    expect(screen.getByRole('status', { name: 'Chargement des formations…' })).toBeVisible();
    expect(shells()).toHaveLength(1);
    expect(document.querySelector('.training-app-shell')).toBeInTheDocument();
    expect(document.querySelector('aside[aria-label="Navigation principale"] [aria-current="page"]')).toHaveTextContent('E-learning');
  });

  it('MAIR-1230 the global search of the shared header asks the same-origin GET /search and links a course to this section', async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => Response.json({
      groups: [{ module: 'elearning', items: [{ kind: 'course', id: 4, title: 'Sécurité incendie', excerpt: null, parent_id: null, updated_at: '2026-11-20T10:00:00Z' }] }],
      unavailable: [],
    }));
    vi.stubGlobal('fetch', fetchMock);
    try {
      render(<ElearningModule />);
      fireEvent.change(screen.getByRole('combobox'), { target: { value: 'sécu' } });
      expect(await screen.findByRole('option', { name: /Sécurité incendie/ })).toHaveAttribute('data-href', '/e-learning?course=4');
      await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
      expect(fetchMock.mock.calls[0][0]).toBe('/search?q=s%C3%A9cu');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('MAIR-1235 a `?play=` link to the catalogue opens the course screen, which has its own route', async () => {
    at('/e-learning?play=4');
    render(<ElearningModule initialState={confirmed()} initialSearch="play=4" />);
    await waitFor(() => expect(new Set(navigation.replaces)).toEqual(new Set(['/e-learning/lecture?play=4'])));
    // The catalogue page never shows the course screen itself.
    expect(screen.queryByRole('button', { name: 'Quitter la formation' })).toBeNull();
    expect(shells()).toHaveLength(1);
  });

  it('MAIR-1235 the course route shows the course screen without the shell, with one main area', async () => {
    at('/e-learning/lecture?play=4');
    render(<ElearningModule focus initialState={confirmed()} initialSearch="play=4" />);
    expect(await screen.findByRole('button', { name: 'Quitter la formation' })).toBeVisible();
    expect(shells()).toHaveLength(0);
    expect(document.querySelector('aside[aria-label="Navigation principale"]')).toBeNull();
    expect(document.querySelectorAll('main')).toHaveLength(1);
    expect(navigation.replaces).toEqual([]);
  });

  it('MAIR-1405 F54: leaving the course screen without any confirmed progress shows no « Progression enregistrée »', async () => {
    window.sessionStorage.clear();
    at('/e-learning/lecture?play=4');
    const player = render(<ElearningModule focus initialState={confirmed()} initialSearch="play=4" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Quitter la formation' }));
    player.unmount();
    at('/e-learning');
    render(<ElearningModule initialState={confirmed()} initialSearch="" />);
    await waitFor(() => expect(screen.queryByText('Progression enregistrée')).toBeNull());
    expect(window.sessionStorage.getItem('mairie360.elearning.left-course')).toBeNull();
  });

  it('MAIR-1235 leaving the course screen goes back to the catalogue, which confirms the saved progress once', async () => {
    // MAIR-1405: only a progress the service confirmed (`handleContentComplete`) arms the confirmation.
    window.sessionStorage.setItem('mairie360.elearning.progress-saved', '1');
    at('/e-learning/lecture?play=4');
    const player = render(<ElearningModule focus initialState={confirmed()} initialSearch="play=4" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Quitter la formation' }));
    expect(navigation.pushes).toEqual(['/e-learning']);
    player.unmount();

    at('/e-learning');
    const catalogue = render(<ElearningModule initialState={confirmed()} initialSearch="" />);
    expect(await screen.findByText('Progression enregistrée')).toBeInTheDocument();
    catalogue.unmount();
    render(<ElearningModule initialState={confirmed()} initialSearch="" />);
    await waitFor(() => expect(screen.queryByText('Progression enregistrée')).toBeNull());
  });

  it('MAIR-1235 a course screen naming no known course goes back to the catalogue', async () => {
    at('/e-learning/lecture?play=999');
    render(<ElearningModule focus initialState={confirmed()} initialSearch="play=999" />);
    await waitFor(() => expect(new Set(navigation.replaces)).toEqual(new Set(['/e-learning'])));
    expect(screen.queryByRole('button', { name: 'Quitter la formation' })).toBeNull();
    expect(document.querySelectorAll('main')).toHaveLength(1);
  });
});
