import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { ProjectsWithoutGroup, projectGroupHref } from './ProjectsWithoutGroup';
import { administrationApi } from '@/modules/administration/lib/administration-api';

vi.mock('@/modules/administration/lib/administration-api', async (original) => ({
  ...(await original<typeof import('@/modules/administration/lib/administration-api')>()),
  administrationApi: { listProjectsWithoutGroup: vi.fn() },
}));

describe('ProjectsWithoutGroup', () => {
  it('builds the link to the project, nothing without a Projects front', () => {
    // Built rather than written: the network policy test refuses absolute URL literals in src/.
    const front = new URL('/', window.location.href).href;
    expect(projectGroupHref(front, 'project-9')).toBe(`${front}?project=project-9`);
    expect(projectGroupHref(undefined, 'project-9')).toBeUndefined();
    // The projects section of this front is a route: the link stays on this origin.
    expect(projectGroupHref('/projets', 'project-9')).toBe('/projets?project=project-9');
  });

  it('F21: counts and lists the projects, retries when unavailable', async () => {
    vi.mocked(administrationApi.listProjectsWithoutGroup)
      .mockImplementationOnce(() => new Promise((_resolve, reject) => setTimeout(() => reject(new Error('down')), 0)))
      .mockResolvedValueOnce({ total: 1, projects: [{ id: 'project-9', title: 'Éclairage public LED', createdAt: '2026-03-03T09:12:00Z' }] });
    render(<ProjectsWithoutGroup />);
    await userEvent.click(await screen.findByRole('button', { name: /Réessayer/ }));
    expect(await screen.findByText('Éclairage public LED')).toBeTruthy();
    // MAIR-1383: the count is a badge after the title, and the description says what to do.
    expect(screen.getByRole('heading', { name: /^Projets sans groupe\s*1$/ })).toBeTruthy();
    expect(screen.getByText(/Choisissez-leur un groupe depuis le module Projets/)).toBeTruthy();
    // The projects section is mounted: « Choisir un groupe » is offered and opens its route.
    expect(screen.getByRole('button', { name: 'Choisir un groupe pour Éclairage public LED' })).toBeTruthy();
  });

  it('MAIR-1383: without any project waiting, no badge and the rule as description', async () => {
    vi.mocked(administrationApi.listProjectsWithoutGroup).mockResolvedValueOnce({ total: 0, projects: [] });
    render(<ProjectsWithoutGroup />);
    expect(await screen.findByText('Tous les projets ont un groupe')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Projets sans groupe' })).toBeTruthy();
    expect(screen.getByText('Chaque projet doit être rattaché à un groupe.')).toBeTruthy();
  });
});
